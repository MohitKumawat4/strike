/* ══════ The Checkpoint feature starts here ══════ */
/* ═══════════════════════════════════════════════════════════════════════════
 * Delivery Checkpoint — Sends notifications for important emails
 *
 * Prepares the outbound delivery payload for WhatsApp or other
 * notification channels. Checks destination configuration, delivery
 * windows, and compiles the message from AI summary or raw preview.
 * Bypassed when send_whatsapp is disabled or no destination is configured.
 * ═══════════════════════════════════════════════════════════════════════════ */

import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  IPipelineCheckpoint,
  PipelineContext,
  CheckpointExecutionResult,
} from "../pipeline.types";
import type { ExecutionLayer } from "@/common/logging/layer-logger.types";
import { afterResume } from "@/common/pipeline-controls";
import { formatEmailPreview } from "@/modules/email/email-preview";
import {
  format_mailbox_display_name,
  get_mailbox_setting,
} from "@/shared/labels";

export const DEBOUNCE_HOLD_MS = 30_000; // 30-second sliding batch hold
export const MAX_BATCH_HOLD_MS = 120_000; // Hard 2-minute ceiling so busy inboxes never stall

/**
 * Detects time-critical OTPs, verification codes, and critical emergencies
 * that must bypass the 30-second hold and deliver immediately.
 */
export function is_instant_otp_or_emergency(
  message: { subject?: string; snippet?: string; body_text?: string },
  aiImportance?: number,
): boolean {
  if ((aiImportance ?? 0) >= 0.95) return true;
  const hay = `${message.subject || ""} ${message.snippet || ""}`.slice(0, 600);
  if (
    /\b(?:otp|one[- ]time password|verification code|security code|login code|sign[- ]in code|passcode|2fa|two[- ]factor|auth(?:entication)? code|fraud alert|unauthorized login)\b/i.test(
      hay,
    )
  ) {
    return true;
  }
  return false;
}

export class DeliveryCheckpoint implements IPipelineCheckpoint {
  readonly id = "delivery" as const;
  readonly name = "Outbound Delivery System";
  readonly logLayer: ExecutionLayer = "delivery";

  /**
   * Bypassed when:
   * - WhatsApp delivery is disabled in pipeline controls
   * - User has explicitly disabled notify_on_important
   * - No WhatsApp destination phone number is configured
   */
  canExecute(context: PipelineContext): boolean {
    const { controls, settings } = context;
    const prefs = settings?.notification_preferences || {};

    // WhatsApp toggled off
    if (!controls.send_whatsapp) return false;

    // User opted out of important notifications
    if ((prefs as Record<string, unknown>).notify_on_important === false) return false;

    // No destination configured
    if (!settings?.whatsapp_destination) return false;

    return true;
  }

  /**
   * Compiles the delivery payload from AI summary or raw email preview,
   * validates the delivery window, and returns the outbound payload.
   */
  async execute(
    context: PipelineContext,
    db: SupabaseClient,
  ): Promise<CheckpointExecutionResult> {
    const { message, settings } = context;
    const prefs = settings?.notification_preferences || {};

    // Per-mailbox Mute WhatsApp guard: keep syncing to dashboard, skip WhatsApp alert
    const mailbox_setting = get_mailbox_setting(prefs, message.account_id);
    if (mailbox_setting.delivery_mode === "mute_whatsapp") {
      return {
        success: true,
        messageStatus: context.status,
        metadata: { reason: "mailbox_whatsapp_muted" },
      };
    }

    // Validate delivery time window
    const age = Date.now() - Date.parse(message.received_at);
    if (
      !Number.isFinite(age) ||
      age < 0 ||
      age > 86_400_000 ||
      !afterResume(message.received_at, (prefs as Record<string, unknown>).deliver_after)
    ) {
      return {
        success: true,
        messageStatus: message.processing_status,
        metadata: { reason: "outside_delivery_window" },
      };
    }

    // V2 Deduplication Guard: skip preparing outbox if this email was already sent to WhatsApp
    const { data: existingDelivery } = await db
      .from("delivery_outbox")
      .select("id")
      .eq("user_id", message.user_id)
      .eq("message_id", message.id)
      .in("status", ["accepted", "delivered", "sent"])
      .limit(1)
      .maybeSingle();

    if (existingDelivery) {
      return {
        success: true,
        messageStatus: "DELIVERED",
        metadata: { reason: "already_delivered" },
      };
    }

    // V2 Unified 150-Email Trial Cutoff: halt regular WhatsApp alerts once trial expires or allowance is exhausted
    const { get_user_subscription } = await import("@/modules/billing/credits.service");
    const { usage } = await get_user_subscription(db, message.user_id);
    if (usage && (usage.is_trial_expired || usage.ai_credits_remaining <= 0)) {
      return {
        success: true,
        messageStatus: message.processing_status,
        metadata: {
          reason: usage.is_trial_expired ? "trial_expired" : "trial_limit_reached",
        },
      };
    }

    // Read in-memory AI triage & summary from PipelineContext FIRST (since strike_finish_job
    // persists them AFTER runPipeline finishes!), falling back to DB only if not present in context.
    let summaryText =
      typeof context.aiSummaryResult?.summary_text === "string"
        ? context.aiSummaryResult.summary_text
        : undefined;
    let extractedItems: unknown = context.aiSummaryResult?.extracted_items;

    if (!summaryText) {
      const { data: dbSummary, error: summaryErr } = await db
        .from("summaries")
        .select("summary_text,extracted_items")
        .eq("message_id", message.id)
        .maybeSingle();
      if (summaryErr) throw summaryErr;
      summaryText = dbSummary?.summary_text || undefined;
      if (extractedItems === undefined) extractedItems = dbSummary?.extracted_items;
    }

    let aiCategory =
      typeof context.aiTriageResult?.category === "string"
        ? context.aiTriageResult.category
        : undefined;
    let aiImportance =
      typeof context.aiTriageResult?.importance === "number"
        ? context.aiTriageResult.importance
        : undefined;

    if (aiCategory === undefined || aiImportance === undefined) {
      const { data: dbAi, error: aiErr } = await db
        .from("ai_results")
        .select("category,importance")
        .eq("message_id", message.id)
        .maybeSingle();
      if (aiErr) throw aiErr;
      aiCategory = aiCategory ?? dbAi?.category ?? undefined;
      aiImportance = aiImportance ?? (dbAi?.importance !== undefined ? Number(dbAi.importance) : undefined);
    }

    // Look up the exact connected mailbox address and format with any custom emoji/number/label
    const { data: accountRow } = await db
      .from("email_accounts")
      .select("email_address")
      .eq("id", message.account_id)
      .maybeSingle();
    const rawAccountEmail = accountRow?.email_address || message.recipients?.[0]?.raw || undefined;
    const mailboxEmail = rawAccountEmail
      ? format_mailbox_display_name(rawAccountEmail, mailbox_setting, {
          include_email: true,
        })
      : undefined;

    // Determine whether to use AI summary text or raw email preview (AI summary whenever Smart Summaries is ON)
    const useRawPreview = !context.controls.use_ai || !summaryText;
    const pref_record = prefs as Record<string, unknown>;
    const quiet_hours = pref_record.quiet_hours as { timezone?: string } | undefined;
    const timezone = quiet_hours?.timezone || "Asia/Kolkata";
    // Action items on WhatsApp are OFF by default to keep alerts concise; user can opt in from Dashboard
    const include_action_items = pref_record.include_action_items === true;
    const resolved_items = Array.isArray(extractedItems)
      ? extractedItems
      : ((extractedItems as Record<string, unknown> | undefined)?.action_items as unknown[]) || [];

    const rawPreview = useRawPreview
      ? formatEmailPreview({
          ...message,
          mailbox_email: mailboxEmail,
          timezone,
        })
      : undefined;

    // 30-second sliding batch hold (max 2 minutes) across all connected mailboxes of this user.
    // OTPs and >=0.95 emergencies bypass the hold for instant delivery.
    const nowMs = Date.now();
    const bypassHold = is_instant_otp_or_emergency(message, aiImportance);
    let batchStartedIso = new Date(nowMs).toISOString();
    let deliverAfterIso = batchStartedIso;

    if (!bypassHold) {
      const { data: pendingRows } = await db
        .from("delivery_outbox")
        .select("id, payload")
        .eq("user_id", message.user_id)
        .eq("status", "pending")
        .limit(20);

      let earliestStartMs = nowMs;
      const siblingIdsToExtend: string[] = [];

      for (const row of pendingRows || []) {
        const p = (row.payload && typeof row.payload === "object" ? row.payload : {}) as Record<string, unknown>;
        if (p.bypass_hold === true) continue;
        const rowStart = typeof p.batch_started_at === "string" ? Date.parse(p.batch_started_at) : NaN;
        if (Number.isFinite(rowStart) && rowStart < earliestStartMs) {
          earliestStartMs = rowStart;
        }
        siblingIdsToExtend.push(row.id as string);
      }

      const cappedDeliverAfterMs = Math.min(nowMs + DEBOUNCE_HOLD_MS, earliestStartMs + MAX_BATCH_HOLD_MS);
      batchStartedIso = new Date(earliestStartMs).toISOString();
      deliverAfterIso = new Date(cappedDeliverAfterMs).toISOString();

      // Extend existing pending siblings up to the new sliding deadline (respecting the 2-minute ceiling)
      if (siblingIdsToExtend.length > 0) {
        for (const row of pendingRows || []) {
          if (!siblingIdsToExtend.includes(row.id as string)) continue;
          const nextSiblingPayload = {
            ...((row.payload && typeof row.payload === "object" ? row.payload : {}) as Record<string, unknown>),
            batch_started_at: batchStartedIso,
            deliver_after: deliverAfterIso,
          };
          await db
            .from("delivery_outbox")
            .update({ payload: nextSiblingPayload })
            .eq("id", row.id)
            .eq("status", "pending");
        }
      }
    }

    const fullBodyLength = (message.body_text || message.snippet || "").length;

    return {
      success: true,
      messageStatus: "DELIVERY_PENDING",
      delivery: {
        destination: settings!.whatsapp_destination!,
        payload: {
          recipientPhone: settings!.whatsapp_destination,
          sender: message.sender?.raw,
          mailboxEmail,
          receivedAt: message.received_at,
          timezone,
          providerMessageId: message.provider_message_id,
          subject: message.subject,
          summaryText: useRawPreview ? rawPreview! : summaryText!,
          rawPreviewText: rawPreview,
          category: aiCategory,
          importance: aiImportance,
          actionItems: resolved_items,
          emailMessageId: message.id,
          userId: message.user_id,
          includeActionItems: include_action_items,
          fullBodyLength,
          batch_started_at: batchStartedIso,
          deliver_after: deliverAfterIso,
          bypass_hold: bypassHold,
        },
      },
    };
  }
}
/* ══════ The Checkpoint feature ends here ══════ */
