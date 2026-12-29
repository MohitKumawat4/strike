import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getPipelineControls, afterResume } from "@/common/pipeline-controls";
import {
    get_unlimited_template_delivery_policy,
    send_strike_batched_digest,
    sendStrikeEmailAlert,
    type StrikeEmailAlertParams,
    WhatsAppHttpError,
} from "./whatsapp";
import { logLayerError } from "@/common/logging/layer-logger";
import { check_whatsapp_quota, consume_whatsapp_alert } from "@/modules/billing/credits.service";
import { is_within_quiet_hours, type QuietHoursConfig } from "@/shared/credits";
import { get_mailbox_setting } from "@/shared/labels";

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
export async function runDeliveryOutbox(
    db: SupabaseClient,
    userId?: string,
    maxItems = 15,
    options?: { waitForDebounce?: boolean }
) {
    const owner = randomUUID();
    // Optional serverless debounce wait (used inside webhook/manual sync `after()`):
    // If the user's pending batch has a 30s hold expiring within 35s, wait for it so batches dispatch promptly without waiting for cron.
    if (options?.waitForDebounce) {
        let pendingQuery = db.from("delivery_outbox").select("payload").eq("status", "pending").limit(10);
        if (userId) pendingQuery = pendingQuery.eq("user_id", userId);
        const { data: pendingPeek } = await pendingQuery;
        let soonestWaitMs = 0;
        for (const r of pendingPeek || []) {
            const p = (r.payload && typeof r.payload === "object" ? r.payload : {}) as Record<string, unknown>;
            if (p.bypass_hold === true) {
                soonestWaitMs = 0;
                break;
            }
            const da = typeof p.deliver_after === "string" ? Date.parse(p.deliver_after) - Date.now() : 0;
            if (da > 0 && da <= 35_000) {
                soonestWaitMs = Math.max(soonestWaitMs, da + 400);
            }
        }
        if (soonestWaitMs > 0) {
            await new Promise((resolve) => setTimeout(resolve, soonestWaitMs));
        }
    }

    const unlimitedTemplatesAllowed = await get_unlimited_template_delivery_policy(db);
    // Track deferred rows (quiet hours / 30s hold / trial window closed) in this pass so we never spin in a loop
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
        const { data: m, error: messageError } = await db.from("email_messages").select("received_at, account_id").eq("id", item.message_id).single();
        if (messageError)
            throw messageError;
        const prefs = s.notification_preferences || {};
            if (!getPipelineControls(prefs).send_whatsapp || prefs.notify_on_important === false || s.whatsapp_destination !== item.destination || !afterResume(m.received_at, prefs.deliver_after) || Date.now() - Date.parse(m.received_at) > 86400000) {
                await db.from("delivery_outbox").update({ status: "skipped", error_code: "DELIVERY_POLICY_CHANGED", lease_owner: null, lease_expires_at: null }).eq("id", item.id).eq("lease_owner", owner).throwOnError();
                skipped++;
                continue;
            }

            // Per-mailbox Mute WhatsApp guard (handles mailboxes muted while an alert is queued)
            if (get_mailbox_setting(prefs, (m as { account_id?: string }).account_id).delivery_mode === "mute_whatsapp") {
                await db.from("delivery_outbox").update({ status: "skipped", error_code: "MAILBOX_WHATSAPP_MUTED", lease_owner: null, lease_expires_at: null }).eq("id", item.id).eq("lease_owner", owner).throwOnError();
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
        const rawPayload = (item.payload && typeof item.payload === "object" ? item.payload : {}) as StrikeEmailAlertParams;

        // 30-second sliding hold check (OTPs have bypass_hold=true and deliver_after <= now)
        const deliverAfterMs = rawPayload.deliver_after ? Date.parse(rawPayload.deliver_after) : 0;
        if (rawPayload.bypass_hold !== true && Number.isFinite(deliverAfterMs) && Date.now() < deliverAfterMs) {
            deferred_ids.add(item.id);
            await db
                .from("delivery_outbox")
                .update({
                    status: "pending",
                    lease_owner: null,
                    lease_expires_at: null,
                })
                .eq("id", item.id)
                .eq("lease_owner", owner)
                .throwOnError();
            skipped++;
            continue;
        }

        const isWindowClosed = !prefs.window_status || prefs.window_status === 'CLOSED' || (prefs.window_expires_at && Date.now() > Date.parse(prefs.window_expires_at));

        // Cost-Protection Guard during 7-day free trial:
        // When the 24h window is closed and Super Admin's Unlimited Templates switch is OFF (default),
        // hold the alert safely without burning per-email paid Utility templates. It flushes automatically for ₹0 once the user interacts.
        if (isWindowClosed && !unlimitedTemplatesAllowed) {
            deferred_ids.add(item.id);
            await db
                .from("delivery_outbox")
                .update({
                    status: "pending",
                    error_code: "AWAITING_WINDOW_REOPEN",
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

        // Check if 1 or more sibling emails for this same user & destination also finished their 30s hold so we combine them into 1 digest
        const siblingRows: Array<{ id: string; message_id: string; payload: StrikeEmailAlertParams }> = [];
        if (rawPayload.bypass_hold !== true) {
            const { data: candidates } = await db
                .from("delivery_outbox")
                .select("id, message_id, payload")
                .eq("user_id", item.user_id)
                .eq("destination", item.destination)
                .eq("status", "pending")
                .neq("id", item.id)
                .order("updated_at", { ascending: true })
                .limit(9);

            for (const cand of candidates || []) {
                const cp = (cand.payload && typeof cand.payload === "object" ? cand.payload : {}) as StrikeEmailAlertParams;
                const cReady = !cp.deliver_after || Date.now() >= Date.parse(cp.deliver_after);
                if (!cReady) continue;
                // Atomically claim sibling row under this owner
                const { data: claimedSibling } = await db
                    .from("delivery_outbox")
                    .update({
                        status: "sending",
                        lease_owner: owner,
                        lease_expires_at: new Date(Date.now() + 2 * 60 * 1000).toISOString(),
                        updated_at: new Date().toISOString(),
                    })
                    .eq("id", cand.id)
                    .eq("status", "pending")
                    .select("id")
                    .maybeSingle();
                if (claimedSibling) {
                    siblingRows.push({ id: cand.id as string, message_id: cand.message_id as string, payload: cp });
                }
            }
        }

        const delivery_mode = isWindowClosed
            ? "utility_template"
            : siblingRows.length > 0
            ? "free_service_window_batched"
            : "free_service_window";

        attempted = true;
        const payload: StrikeEmailAlertParams = {
            ...rawPayload,
            isWindowClosed,
            delivery_mode,
        };

        let result: unknown;
        try {
            if (siblingRows.length > 0) {
                const batchPayloads: StrikeEmailAlertParams[] = [
                    payload,
                    ...siblingRows.map((sr) => ({ ...sr.payload, isWindowClosed, delivery_mode })),
                ];
                result = await send_strike_batched_digest(batchPayloads, {
                    isWindowClosed,
                    userId: item.user_id,
                });
            } else {
                result = await sendStrikeEmailAlert(payload);
            }
        } catch (sendErr) {
            // Release any claimed sibling rows back to pending if the combined send failed
            if (siblingRows.length > 0) {
                await db
                    .from("delivery_outbox")
                    .update({ status: "pending", lease_owner: null, lease_expires_at: null })
                    .in("id", siblingRows.map((s) => s.id))
                    .eq("lease_owner", owner);
            }
            throw sendErr;
        }

        provider = providerMessageId(result);
        if (!provider) {
            if (siblingRows.length > 0) {
                await db
                    .from("delivery_outbox")
                    .update({ status: "pending", lease_owner: null, lease_expires_at: null })
                    .in("id", siblingRows.map((s) => s.id))
                    .eq("lease_owner", owner);
            }
            // Include a short response preview so error_logs reveal why Meta/GCP omitted the message ID
            const preview = typeof result === "object" && result !== null ? JSON.stringify(result).slice(0, 200) : String(result);
            throw new Error(`PROVIDER_ACCEPTANCE_ID_MISSING (${preview})`);
        }
            // Persist delivery_mode into payload so Admin Expenses accurately distinguishes Free 24h alerts (₹0) from Paid Templates (₹0.136)
            await db.from("delivery_outbox").update({ payload }).eq("id", item.id).eq("lease_owner", owner);
            const { error: acceptError } = await db.rpc("strike_accept_delivery", { p_id: item.id, p_owner: owner, p_provider: provider });
            if (acceptError)
                throw acceptError;

            // Mark batched sibling rows delivered under suffixed provider IDs (unique constraint safe & 0 extra WA billing count)
            if (siblingRows.length > 0) {
                const nowIso = new Date().toISOString();
                for (const [sIdx, sr] of siblingRows.entries()) {
                    await db
                        .from("delivery_outbox")
                        .update({
                            status: "delivered",
                            provider_message_id: `${provider}#batch-${sIdx + 1}`,
                            payload: { ...sr.payload, isWindowClosed, delivery_mode },
                            accepted_at: nowIso,
                            delivered_at: nowIso,
                            lease_owner: null,
                            lease_expires_at: null,
                            updated_at: nowIso,
                        })
                        .eq("id", sr.id)
                        .eq("lease_owner", owner);
                    await db
                        .from("email_messages")
                        .update({ processing_status: "DELIVERED" })
                        .eq("id", sr.message_id);
                }
            }

            // Record 1 consumed WhatsApp alert (1 combined message = 1 alert!) and emit 80%/100% App Inbox reminders if reached
            await consume_whatsapp_alert(db, item.user_id);
            accepted += 1 + siblingRows.length;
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
