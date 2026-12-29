/* ══════ The Checkpoint feature starts here ══════ */
/* ═══════════════════════════════════════════════════════════════════════════
 * AI Summary Checkpoint — Generates executive summaries and action items
 *
 * Invokes the AI summarization prompt to produce a concise summary,
 * extracted action items, deadlines, and assignees for important emails.
 * Bypassed when use_ai is disabled or if the triage stage already
 * produced an inline summary.
 * ═══════════════════════════════════════════════════════════════════════════ */

import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  IPipelineCheckpoint,
  PipelineContext,
  CheckpointExecutionResult,
} from "../pipeline.types";
import type { ExecutionLayer } from "@/common/logging/layer-logger.types";
import { afterResume } from "@/common/pipeline-controls";

export class AiSummaryCheckpoint implements IPipelineCheckpoint {
  readonly id = "summarization" as const;
  readonly name = "AI Summarization & Action Items";
  readonly logLayer: ExecutionLayer = "summarization";

  /**
   * Bypassed when:
   * - AI is disabled in pipeline controls
   * - The email is older than 24 hours or arrived before `ai_after` cutoff
   * - The triage checkpoint already produced an inline summary (status = SUMMARY_READY)
   */
  canExecute(context: PipelineContext): boolean {
    // Security & Cost Gate: never run AI summarization until a WhatsApp number is linked
    if (!context.settings?.whatsapp_destination?.trim()) return false;

    if (!context.controls.use_ai) return false;

    // Skip AI summarization for historical emails older than 24 hours (matches AiTriageCheckpoint)
    const emailAge = Date.now() - Date.parse(context.message.received_at);
    if (emailAge > 86_400_000) return false;

    // Never retroactively summarize backlog emails received before Smart Summaries was enabled
    const prefs = (context.settings?.notification_preferences || {}) as Record<string, unknown>;
    if (!afterResume(context.message.received_at, prefs.ai_after)) return false;

    // If triage already produced a summary, skip the separate summarization step
    if (context.aiSummaryResult || context.status === "SUMMARY_READY") return false;

    return true;
  }

  /**
   * Invokes the AI summarization prompt and enriches the pipeline context
   * with the summary text and extracted action items.
   */
  async execute(
    context: PipelineContext,
    db: SupabaseClient,
  ): Promise<CheckpointExecutionResult> {
    const { message } = context;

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
    const { summarizeEmailWithAi } = await import("@/modules/ai/summary");
    const prefs = (context.settings?.notification_preferences || {}) as Record<string, unknown>;
    const summary_style =
      prefs.summary_style === "brief" || prefs.summary_style === "detailed"
        ? prefs.summary_style
        : "standard";

    const result = await summarizeEmailWithAi({
      subject: message.subject,
      sender: message.sender?.raw || "Unknown",
      recipient: message.recipients?.[0]?.raw,
      snippet: message.snippet,
      bodyText: message.body_text,
      summaryStyle: summary_style,
    });

    await consume_ai_credit(db, message.user_id, message.id, "Smart Summary");

    return {
      success: true,
      messageStatus: "SUMMARY_READY",
      summary: {
        ...result.result,
        model: result.model,
        prompt_version: result.promptVersion,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
      },
    };
  }
}
/* ══════ The Checkpoint feature ends here ══════ */
