/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Admin 2FA Cookie & Safe Redirect Helpers
 *
 * Used by src/proxy.ts and /api/admin/* routes to enforce 2FA-verified
 * sessions and prevent open-redirect or redirect-loop loopholes.
 * ═══════════════════════════════════════════════════════════════════════════ */

export const ADMIN_2FA_COOKIE_NAME = "strike_admin_2fa";

/**
 * Validates that a `?next=` redirect target is a safe internal path
 * and cannot cause open redirects or login/signup redirect loops.
 */
export function sanitize_redirect_path(
  rawNext: string | null | undefined,
  fallback = "/dashboard",
): string {
  if (!rawNext) return fallback;
  const trimmed = rawNext.trim();
  // Reject external URLs, protocol-relative URLs (//evil.com), or auth loop targets
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return fallback;
  if (
    trimmed.startsWith("/login") ||
    trimmed.startsWith("/signup") ||
    trimmed.startsWith("/admin/login") ||
    trimmed.startsWith("/dashboard/error-logs")
  ) {
    return fallback;
  }
  return trimmed;
}
