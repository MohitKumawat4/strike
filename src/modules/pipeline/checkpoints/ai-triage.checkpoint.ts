/* ══════ The Checkpoint feature starts here ══════ */
/* ═══════════════════════════════════════════════════════════════════════════
 * AI Triage Checkpoint — Classifies emails by category, importance, and urgency
 *
 * Uses the Google Gemini or OpenAI structured JSON client to assign
 * category, importance score (0.00–1.00), confidence, and reasoning.
 * Includes inline summarization when the model provides it.
 * Bypassed when use_ai is disabled or the email is older than 24 hours.
 * ═══════════════════════════════════════════════════════════════════════════ */

import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  IPipelineCheckpoint,
  PipelineContext,
  CheckpointExecutionResult,
} from "../pipeline.types";
import type { ExecutionLayer } from "@/common/logging/layer-logger.types";
import { afterResume } from "@/common/pipeline-controls";
import {
  get_mailbox_setting,
  match_sender_priority_rules,
} from "@/shared/labels";

export class AiTriageCheckpoint implements IPipelineCheckpoint {
  readonly id = "triage" as const;
  readonly name = "AI Triage & Priority Scoring";
  readonly logLayer: ExecutionLayer = "triage";

  /**
   * Bypassed when:
   * - AI is disabled in pipeline controls (use_ai = false)
   * - The email is older than 24 hours (historical emails skip AI)
   * - The email arrived before Smart Summaries was turned on (`ai_after` cutoff)
   */
  canExecute(context: PipelineContext): boolean {
    // Security & Cost Gate: never run AI summarization until a WhatsApp number is linked
    if (!context.settings?.whatsapp_destination?.trim()) return false;

    if (!context.controls.use_ai) return false;

    // Skip AI triage for historical emails older than 24 hours
    const emailAge = Date.now() - Date.parse(context.message.received_at);
    if (emailAge > 86_400_000) return false;

    // Never retroactively summarize backlog emails received before Smart Summaries was enabled
    const prefs = (context.settings?.notification_preferences || {}) as Record<string, unknown>;
    if (!afterResume(context.message.received_at, prefs.ai_after)) return false;

    return true;
  }

  /**
   * Invokes the AI triage prompt and enriches the pipeline context
   * with triage results and optional inline summary.
   */
  async execute(
    context: PipelineContext,
    db: SupabaseClient,
  ): Promise<CheckpointExecutionResult> {
    const { message, settings } = context;

    // Enforce 7-day free trial / AI credit limit before calling AI
    const { check_ai_quota, consume_ai_credit } = await import("@/modules/billing/credits.service");
    const quota = await check_ai_quota(db, message.user_id);
    if (!quota.allowed) {
      return {
        success: true,
        messageStatus: context.status,
        metadata: { reason: quota.reason || "credits_exhausted" },
      };
    }

    // Dynamic import to avoid loading AI module at startup
    const { triageEmailWithAi } = await import("@/modules/ai/triage");
    const prefs = (settings?.notification_preferences || {}) as Record<string, unknown>;
    const summary_style =
      prefs.summary_style === "brief" || prefs.summary_style === "detailed"
        ? prefs.summary_style
        : "standard";

    const result = await triageEmailWithAi({
      subject: message.subject,
      sender: message.sender?.raw || "Unknown",
      recipient: message.recipients?.[0]?.raw,
      snippet: message.snippet,
      bodyText: message.body_text,
      userCustomRules: settings?.custom_priority_rules,
      summaryStyle: summary_style,
    });

    // Deduct 1 AI credit for the single-pass triage + summary
    await consume_ai_credit(db, message.user_id, message.id, "Smart Summary");

    // Build the AI result payload
    const ai = {
      ...result.result,
      model: result.model,
      prompt_version: result.promptVersion,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
    };

    // Enforce per-mailbox delivery mode and VIP/Ignore sender rules deterministically
    const mailbox_setting = get_mailbox_setting(
      settings?.notification_preferences,
      message.account_id,
    );
    const is_strict_important = mailbox_setting.delivery_mode === "strict_important";

    const sender_rule = match_sender_priority_rules({
      sender_raw: message.sender?.raw,
      subject: message.subject,
      vip_senders: settings?.custom_priority_rules?.vipSenders,
      ignore_keywords: settings?.custom_priority_rules?.ignoreKeywords,
    });

    if (sender_rule.is_vip) {
      ai.category = "important";
      ai.importance = Math.max(ai.importance, 0.9);
    }

    // Determine if the email warrants WhatsApp delivery:
    // - VIP sender: always deliver
    // - Manual Ignore sender/keyword: never deliver
    // - AI spam/promotional noise: skip WhatsApp
    // - Default ("all_non_spam"): deliver every non-spam, non-promo summarized email so no
    //   general/normal message is silently swallowed after spending an AI summary credit
    // - "strict_important": only deliver important, above-threshold, or action-item emails
    const importanceThreshold = Number(settings?.importance_threshold ?? 0.5);
    const isNoiseCategory =
      ai.category === "spam" || ai.category === "promotional";
    const hasActionItems = Boolean(
      result.result.extracted_items?.some((item) => item?.action && item.action.trim().length > 0),
    );
    const isImportant = sender_rule.is_vip
      ? true
      : sender_rule.is_ignored_sender || sender_rule.is_ignored_subject
        ? false
        : isNoiseCategory
          ? false
          : is_strict_important
            ? ai.category === "important" || ai.importance >= importanceThreshold || hasActionItems
            : true;

    // Check if the triage response included an inline summary
    const hasSummary = Boolean(result.result.summary_text);
    const summary = hasSummary
      ? {
          summary_text: result.result.summary_text,
          extracted_items: result.result.extracted_items || [],
          model: result.model,
          prompt_version: result.promptVersion,
        }
      : undefined;

    // Determine the message status based on whether a summary was included
    const messageStatus = hasSummary ? "SUMMARY_READY" : "TRIAGED";

    return {
      success: true,
      messageStatus,
      ai,
      summary,
      // If the email isn't important, the pipeline can skip remaining checkpoints
      metadata: isImportant ? undefined : { reason: "not_important_enough" },
    };
  }
}
/* ══════ The Checkpoint feature ends here ══════ */
