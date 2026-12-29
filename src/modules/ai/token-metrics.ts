/* ═══════════════════════════════════════════════════════════════════════════
 * AI Token Metrics & Financial Telemetry
 *
 * Calculates the financial cost of AI invocations based on token usage.
 * Supports dual-currency reporting (USD and INR) for dashboard analytics.
 * ═══════════════════════════════════════════════════════════════════════════ */

import type { SupabaseClient } from "@supabase/supabase-js";

// Fallback USD -> INR exchange rate (verified Dec 2026 mid-market rate; live rate fetched via getLiveUsdToInrRate)
export const USD_TO_INR_EXCHANGE_RATE = 92.95;

// Meta WhatsApp Business Cloud API India Rate Card (official direct Meta rates + 18% GST)
// - Inside open 24h customer service window (free-form text): ₹0.00 (FREE)
// - Utility / Authentication Template (outside 24h window): ₹0.115 + 18% GST = ₹0.1357 per delivered template
// - Marketing Template: ₹0.8631 + 18% GST = ₹1.0185 per delivered template
export const WHATSAPP_INDIA_FREE_SERVICE_INR = 0;
export const WHATSAPP_INDIA_UTILITY_BASE_INR = 0.115;
export const WHATSAPP_INDIA_COST_INR_PER_MSG = 0.1357;
export const WHATSAPP_INDIA_MARKETING_INR = 1.0185;

// In-memory 6-hour cache for live USD -> INR mid-market rate
let cachedFxRate: { rate: number; source: "live" | "fallback"; fetchedAt: number } | null = null;
const FX_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

/**
 * Fetches the live USD -> INR mid-market exchange rate (cached 6h in memory),
 * falling back cleanly to USD_TO_INR_EXCHANGE_RATE if the FX API is unreachable.
 */
export async function getLiveUsdToInrRate(): Promise<{ rate: number; source: "live" | "fallback" }> {
  if (cachedFxRate && Date.now() - cachedFxRate.fetchedAt < FX_CACHE_TTL_MS) {
    return { rate: cachedFxRate.rate, source: cachedFxRate.source };
  }
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", {
      signal: AbortSignal.timeout(2500),
      cache: "no-store",
    });
    if (res.ok) {
      const json = (await res.json()) as { rates?: { INR?: number } };
      const inr = Number(json?.rates?.INR);
      if (Number.isFinite(inr) && inr > 50 && inr < 200) {
        const rounded = Number(inr.toFixed(2));
        cachedFxRate = { rate: rounded, source: "live", fetchedAt: Date.now() };
        return { rate: rounded, source: "live" };
      }
    }
  } catch {
    // Fallback silently to verified static rate
  }
  return { rate: USD_TO_INR_EXCHANGE_RATE, source: "fallback" };
}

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
  usdToInrRate: number = USD_TO_INR_EXCHANGE_RATE,
): TokenCost {
  const rates = getModelTokenRates(model);
  const inputCostUsd = (inputTokens / 1_000_000) * rates.input;
  const outputCostUsd = (outputTokens / 1_000_000) * rates.output;

  const totalCostUsd = inputCostUsd + outputCostUsd;

  return {
    costUsd: Number(totalCostUsd.toFixed(6)),
    costInr: Number((totalCostUsd * usdToInrRate).toFixed(4)),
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
