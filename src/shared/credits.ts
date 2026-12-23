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
  max_mailboxes: 5,
} as const;

export interface QuietHoursConfig {
  enabled?: boolean;
  start?: string;
  end?: string;
  briefing_time?: string;
  timezone_offset_minutes?: number;
}

/** Parses an HH:MM 24-hour clock string into minutes since midnight, or null if invalid. */
function parse_hhmm_to_minutes(hhmm?: string | null): number | null {
  if (!hhmm || typeof hhmm !== "string") return null;
  const match = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** Computes current local minutes since midnight using a fixed offset (defaults to IST +05:30). */
function get_local_minutes_of_day(now: Date, tz_offset_minutes = 330): number {
  const shifted = new Date(now.getTime() + tz_offset_minutes * 60_000);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}

/**
 * Returns true when `now` falls inside the user's configured quiet hours window.
 * Supports overnight ranges (e.g. 22:00 -> 08:00) and same-day ranges (e.g. 13:00 -> 15:00).
 */
export function is_within_quiet_hours(
  quiet_hours?: QuietHoursConfig | null,
  now: Date = new Date(),
): boolean {
  if (!quiet_hours || quiet_hours.enabled !== true) return false;
  const start_min = parse_hhmm_to_minutes(quiet_hours.start ?? "22:00");
  const end_min = parse_hhmm_to_minutes(quiet_hours.end ?? "08:00");
  if (start_min === null || end_min === null || start_min === end_min) return false;

  const offset = typeof quiet_hours.timezone_offset_minutes === "number"
    ? quiet_hours.timezone_offset_minutes
    : 330; // Default IST (+05:30)
  const current_min = get_local_minutes_of_day(now, offset);

  // Overnight window (e.g. 22:00 to 08:00)
  if (start_min > end_min) {
    return current_min >= start_min || current_min < end_min;
  }
  // Same-day window (e.g. 13:00 to 15:00)
  return current_min >= start_min && current_min < end_min;
}

/**
 * Returns true when `now` is at or after the user's preferred morning briefing time
 * (and outside quiet hours if quiet hours are enabled).
 */
export function is_briefing_time_ready(
  quiet_hours?: QuietHoursConfig | null,
  now: Date = new Date(),
): boolean {
  if (is_within_quiet_hours(quiet_hours, now)) return false;
  const briefing_min = parse_hhmm_to_minutes(quiet_hours?.briefing_time);
  if (briefing_min === null) return true;
  const offset = typeof quiet_hours?.timezone_offset_minutes === "number"
    ? quiet_hours.timezone_offset_minutes
    : 330;
  return get_local_minutes_of_day(now, offset) >= briefing_min;
}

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
