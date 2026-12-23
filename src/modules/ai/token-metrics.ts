/* ═══════════════════════════════════════════════════════════════════════════
 * AI Token Metrics & Financial Telemetry
 *
 * Calculates the financial cost of AI invocations based on token usage.
 * Supports dual-currency reporting (USD and INR) for dashboard analytics.
 * ═══════════════════════════════════════════════════════════════════════════ */

import type { SupabaseClient } from "@supabase/supabase-js";

// Constants for cost calculation
export const USD_TO_INR_EXCHANGE_RATE = 87;

// Default Meta WhatsApp Cloud API India rate (₹0.115 + 18% GST ≈ ₹0.1357 per delivered alert)
export const WHATSAPP_INDIA_COST_INR_PER_MSG = 0.136;

// Gemini Flash fallback pricing (USD per 1M tokens)
export const PRICING_USD_PER_1M_INPUT_TOKENS = 0.075;
export const PRICING_USD_PER_1M_OUTPUT_TOKENS = 0.30;

// Model-specific pricing table (USD per 1M input / output tokens)
const MODEL_PRICING_USD_PER_1M: Array<{ match: string; input: number; output: number }> = [
  // SoftMorphic Amazon Bedrock Gateway (Global tier, Dec 2026 rate card)
  { match: "claude-haiku-5", input: 0.1, output: 0.5 },
  { match: "claude-sonnet-5", input: 2.0, output: 10.0 },
  { match: "claude-opus-5", input: 4.0, output: 20.0 },
  { match: "gpt-6-luna", input: 0.1, output: 0.5 },
  // Direct Anthropic / legacy fallbacks
  { match: "claude-haiku-4", input: 1.0, output: 5.0 },
  { match: "claude-3-5-haiku", input: 0.8, output: 4.0 },
  { match: "claude-3-haiku", input: 0.25, output: 1.25 },
  { match: "claude", input: 1.0, output: 5.0 },
  { match: "gpt-4o-mini", input: 0.15, output: 0.6 },
  { match: "gemini", input: 0.075, output: 0.3 },
  { match: "heuristic", input: 0, output: 0 },
];

export interface TokenCost {
  costUsd: number;
  costInr: number;
}

/** Resolves USD per 1M input/output token rates for a given model string. */
export function getModelTokenRates(model?: string | null): { input: number; output: number } {
  const normalized = String(model || "").toLowerCase();
  for (const entry of MODEL_PRICING_USD_PER_1M) {
    if (normalized.includes(entry.match)) {
      return { input: entry.input, output: entry.output };
    }
  }
  return { input: PRICING_USD_PER_1M_INPUT_TOKENS, output: PRICING_USD_PER_1M_OUTPUT_TOKENS };
}

/**
 * Calculates the financial cost of an AI invocation based on input/output tokens and model.
 */
export function calculateTokenCost(
  inputTokens: number = 0,
  outputTokens: number = 0,
  model?: string | null,
): TokenCost {
  const rates = getModelTokenRates(model);
  const inputCostUsd = (inputTokens / 1_000_000) * rates.input;
  const outputCostUsd = (outputTokens / 1_000_000) * rates.output;

  const totalCostUsd = inputCostUsd + outputCostUsd;

  return {
    costUsd: Number(totalCostUsd.toFixed(6)),
    costInr: Number((totalCostUsd * USD_TO_INR_EXCHANGE_RATE).toFixed(4)),
  };
}

/**
 * Persists an AI telemetry record to the `ai_telemetry` table.
 */
export async function recordAiTelemetry(
  db: SupabaseClient,
  params: {
    userId: string;
    messageId: string;
    jobId?: string;
    model: string;
    task: "triage" | "summarization";
    inputTokens: number;
    outputTokens: number;
  }
): Promise<void> {
  const { costUsd, costInr } = calculateTokenCost(params.inputTokens, params.outputTokens, params.model);

  const { error } = await db.from("ai_telemetry").insert({
    user_id: params.userId,
    message_id: params.messageId,
    job_id: params.jobId,
    model: params.model,
    task: params.task,
    input_tokens: params.inputTokens,
    output_tokens: params.outputTokens,
    cost_usd: costUsd,
    cost_inr: costInr,
    recorded_at: new Date().toISOString(),
  });

  if (error) {
    console.warn("Failed to record AI telemetry:", error);
  }
}
