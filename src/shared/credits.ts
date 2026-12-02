/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Free Trial & AI Credit Calculation Helpers (Web + Mobile)
 *
 * Pure TypeScript business math shared by Web dashboard, future React Native
 * app, and server quota checks.
 * ═══════════════════════════════════════════════════════════════════════════ */

import type { UserSubscription } from "./types";

/** Generous 7-Day Free Trial defaults (overridable live from Admin Panel). */
export const DEFAULT_FREE_TRIAL_CONFIG = {
  code: "free_trial_7d",
  name: "7-Day Free Trial",
  duration_days: 7,
  ai_credit_limit: 150,
  whatsapp_alert_limit: 100,
  daily_ai_cap: 35,
  max_mailboxes: 2,
} as const;

export interface UsageSnapshot {
  is_trial_expired: boolean;
  days_remaining: number;
  ai_credits_used: number;
  ai_credits_allocated: number;
  ai_credits_remaining: number;
  ai_usage_percent: number;
  whatsapp_alerts_used: number;
  whatsapp_alerts_allocated: number;
  whatsapp_alerts_remaining: number;
  whatsapp_usage_percent: number;
  can_use_ai: boolean;
  can_send_whatsapp: boolean;
}

/** Computes remaining days in a trial/subscription (clamped at 0). */
export function get_days_remaining(expires_at_iso: string, now_ms = Date.now()): number {
  const expiresMs = Date.parse(expires_at_iso);
  if (!Number.isFinite(expiresMs) || expiresMs <= now_ms) return 0;
  return Math.ceil((expiresMs - now_ms) / 86_400_000);
}

/** Computes a complete, UI-ready usage snapshot from a subscription row. */
export function calculate_usage_snapshot(
  sub: Pick<
    UserSubscription,
    | "status"
    | "expires_at"
    | "ai_credits_allocated"
    | "ai_credits_used"
    | "whatsapp_alerts_allocated"
    | "whatsapp_alerts_used"
  >,
  now_ms = Date.now(),
): UsageSnapshot {
  const days_remaining = get_days_remaining(sub.expires_at, now_ms);
  const is_trial_expired = sub.status !== "active" || days_remaining <= 0;

  const ai_credits_remaining = Math.max(0, sub.ai_credits_allocated - sub.ai_credits_used);
  const ai_usage_percent =
    sub.ai_credits_allocated > 0
      ? Math.min(100, Math.round((sub.ai_credits_used / sub.ai_credits_allocated) * 100))
      : 100;

  const whatsapp_alerts_remaining = Math.max(
    0,
    sub.whatsapp_alerts_allocated - sub.whatsapp_alerts_used,
  );
  const whatsapp_usage_percent =
    sub.whatsapp_alerts_allocated > 0
      ? Math.min(100, Math.round((sub.whatsapp_alerts_used / sub.whatsapp_alerts_allocated) * 100))
      : 100;

  return {
    is_trial_expired,
    days_remaining,
    ai_credits_used: sub.ai_credits_used,
    ai_credits_allocated: sub.ai_credits_allocated,
    ai_credits_remaining,
    ai_usage_percent,
    whatsapp_alerts_used: sub.whatsapp_alerts_used,
    whatsapp_alerts_allocated: sub.whatsapp_alerts_allocated,
    whatsapp_alerts_remaining,
    whatsapp_usage_percent,
    can_use_ai: !is_trial_expired && ai_credits_remaining > 0,
    can_send_whatsapp: !is_trial_expired && whatsapp_alerts_remaining > 0,
  };
}
