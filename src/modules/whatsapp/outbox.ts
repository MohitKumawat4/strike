import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getPipelineControls, afterResume } from "@/common/pipeline-controls";
import { sendStrikeEmailAlert, type StrikeEmailAlertParams, WhatsAppHttpError } from "./whatsapp";
import { logLayerError } from "@/common/logging/layer-logger";
import { check_whatsapp_quota, consume_whatsapp_alert } from "@/modules/billing/credits.service";
import { is_within_quiet_hours, type QuietHoursConfig } from "@/shared/credits";

export function providerMessageId(result: unknown): string | null {
    const r = result as {
        message_id?: string;
        messages?: {
            id?: string;
        }[];
        meta_response?: {
            messages?: {
                id?: string;
            }[];
        };
        data?: {
            messages?: {
                id?: string;
            }[];
        };
    } | null;
    // Support standard Meta response shapes as well as Cloud Function wrapper fields
    return (
        r?.meta_response?.messages?.[0]?.id ||
        r?.messages?.[0]?.id ||
        r?.data?.messages?.[0]?.id ||
        r?.message_id ||
        null
    );
}
/** Uncertain sends are never automatically retried. Provider receipts reconcile them. */
export async function runDeliveryOutbox(db: SupabaseClient, userId?: string, maxItems = 15) {
    const owner = randomUUID();
    // Track quiet-hours-deferred rows in this batch so we never spin on the same pending row
    const deferred_ids = new Set<string>();
    let processed = 0;
    let accepted = 0;
    let skipped = 0;
    let failed = 0;

    for (let i = 0; i < maxItems; i++) {
        const { data, error } = await db.rpc("strike_claim_delivery", { p_owner: owner, p_user: userId ?? null });
        if (error)
            throw error;
        const item = data?.[0];
        if (!item)
            break; // No more items in outbox

        if (deferred_ids.has(item.id)) {
            await db.from("delivery_outbox").update({ status: "pending", lease_owner: null, lease_expires_at: null }).eq("id", item.id).eq("lease_owner", owner);
            break;
        }

        processed++;
        let attempted = false;
        let provider: string | null = null;
        try {
        const { data: s, error: settingsError } = await db.from("user_settings").select("notification_preferences,whatsapp_destination").eq("user_id", item.user_id).single();
        if (settingsError)
            throw settingsError;
        const { data: m, error: messageError } = await db.from("email_messages").select("received_at").eq("id", item.message_id).single();
        if (messageError)
            throw messageError;
        const prefs = s.notification_preferences || {};
            if (!getPipelineControls(prefs).send_whatsapp || prefs.notify_on_important === false || s.whatsapp_destination !== item.destination || !afterResume(m.received_at, prefs.deliver_after) || Date.now() - Date.parse(m.received_at) > 86400000) {
                await db.from("delivery_outbox").update({ status: "skipped", error_code: "DELIVERY_POLICY_CHANGED", lease_owner: null, lease_expires_at: null }).eq("id", item.id).eq("lease_owner", owner).throwOnError();
                skipped++;
                continue;
            }

            // V2 Quiet Hours Guard: defer pending alerts cleanly until quiet hours end
            const quiet_hours = prefs.quiet_hours as QuietHoursConfig | undefined;
            if (is_within_quiet_hours(quiet_hours)) {
                deferred_ids.add(item.id);
                await db
                    .from("delivery_outbox")
                    .update({
                        status: "pending",
                        error_code: "QUIET_HOURS_DEFERRED",
                        lease_owner: null,
                        lease_expires_at: null,
                        updated_at: new Date().toISOString(),
                    })
                    .eq("id", item.id)
                    .eq("lease_owner", owner)
                    .throwOnError();
                skipped++;
                continue;
            }

            // V2 Deduplication Guard: never send an email that was already delivered/accepted
            const { data: priorDelivered } = await db
                .from("delivery_outbox")
                .select("id")
                .eq("user_id", item.user_id)
                .eq("message_id", item.message_id)
                .neq("id", item.id)
                .in("status", ["accepted", "delivered", "sent"])
                .limit(1)
                .maybeSingle();
            if (priorDelivered) {
                await db.from("delivery_outbox").update({ status: "skipped", error_code: "ALREADY_DELIVERED", lease_owner: null, lease_expires_at: null }).eq("id", item.id).eq("lease_owner", owner).throwOnError();
                skipped++;
                continue;
            }

            // V2 Trial / Plan Quota Guard: enforce WhatsApp alert limit
            const waQuota = await check_whatsapp_quota(db, item.user_id);
            if (!waQuota.allowed) {
                await db.from("delivery_outbox").update({ status: "skipped", error_code: "WHATSAPP_LIMIT_REACHED", lease_owner: null, lease_expires_at: null }).eq("id", item.id).eq("lease_owner", owner).throwOnError();
                skipped++;
                continue;
            }
        const isWindowClosed = !prefs.window_status || prefs.window_status === 'CLOSED' || (prefs.window_expires_at && Date.now() > Date.parse(prefs.window_expires_at));
        
        attempted = true;
        const payload = item.payload as StrikeEmailAlertParams;
        payload.isWindowClosed = isWindowClosed;
        
        const result = await sendStrikeEmailAlert(payload);
        provider = providerMessageId(result);
        if (!provider) {
            // Include a short response preview so error_logs reveal why Meta/GCP omitted the message ID
            const preview = typeof result === "object" && result !== null ? JSON.stringify(result).slice(0, 200) : String(result);
            throw new Error(`PROVIDER_ACCEPTANCE_ID_MISSING (${preview})`);
        }
            const { error: acceptError } = await db.rpc("strike_accept_delivery", { p_id: item.id, p_owner: owner, p_provider: provider });
            if (acceptError)
                throw acceptError;
            // Record 1 consumed WhatsApp alert and emit 80%/100% App Inbox reminders if reached
            await consume_whatsapp_alert(db, item.user_id);
            accepted++;
        }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const rejected = error instanceof WhatsAppHttpError && error.status >= 400 && error.status < 500;
        const paused = message === "WHATSAPP_PAUSED";
        
        let errorCodeStr = paused ? "WHATSAPP_PAUSED" : rejected ? "PROVIDER_REJECTED" : "SEND_OUTCOME_UNKNOWN";
        if (error instanceof WhatsAppHttpError && error.metaCode) {
            errorCodeStr = error.metaCode;
        }

        await db.from("delivery_outbox").update({ status: paused ? "skipped" : !attempted ? "pending" : rejected ? "failed" : "unknown", error_code: errorCodeStr, error_message: message, ...(provider ? { provider_message_id: provider } : {}), lease_owner: null, lease_expires_at: null }).eq("id", item.id).eq("lease_owner", owner).throwOnError();
        
        // Ensure failed WhatsApp deliveries are actually logged to the dedicated error logs page
        if (rejected || (!paused && attempted)) {
            await logLayerError({
                layer: "delivery",
                severity: "error",
                userId: item.user_id,
                messageId: item.message_id,
                errorCode: "WHATSAPP_DELIVERY_FAILED",
                errorMessage: message,
                supabaseClient: db
            });
        }
        
        failed++;
    }
    }

    return { processed, accepted, skipped, failed };
}
