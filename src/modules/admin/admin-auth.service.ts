/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Admin RBAC, Resend.com 2FA OTP & Audit Logging Service
 *
 * Enforces 3-tier RBAC (super_admin / admin / user) and mandatory 6-digit
 * Email OTP 2FA via Resend.com for all /admin/* and /api/admin/* access.
 * ═══════════════════════════════════════════════════════════════════════════ */

import crypto from "node:crypto";
import { cookies } from "next/headers";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/database/supabase/server";
import { ADMIN_2FA_COOKIE_NAME } from "@/common/security/admin-session";
import type { UserProfile, UserRole } from "@/shared/types";

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

function sha256(value: string): string {
  const secret = process.env.ADMIN_2FA_SECRET || process.env.ENCRYPTION_KEY || "strike-2fa-salt";
  return crypto.createHash("sha256").update(`${secret}:${value}`).digest("hex");
}

export function get_request_ip(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown"
  );
}

/** Appends an immutable record to `audit_logs`. */
export async function record_audit_log(params: {
  actor_id: string | null;
  actor_email: string | null;
  actor_role: UserRole | "system";
  action: string;
  target_type: string;
  target_id?: string | null;
  metadata?: Record<string, unknown>;
  ip_address?: string | null;
}): Promise<void> {
  try {
    const db = createSupabaseAdminClient();
    await db.from("audit_logs").insert({
      actor_id: params.actor_id,
      actor_email: params.actor_email,
      actor_role: params.actor_role,
      action: params.action,
      target_type: params.target_type,
      target_id: params.target_id ?? null,
      metadata: params.metadata ?? {},
      ip_address: params.ip_address ?? null,
    });
  } catch (err) {
    console.warn("Audit log write skipped:", err);
  }
}

/** Sends a 6-digit 2FA OTP email via Resend.com REST API. */
async function send_otp_via_resend(toEmail: string, otp: string): Promise<{ sent: boolean; devMode?: boolean }> {
  const apiKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.RESEND_FROM_EMAIL || "Strike Security <onboarding@resend.dev>";

  if (!apiKey) {
    if (process.env.NODE_ENV !== "production") {
      // Local dev convenience before RESEND_API_KEY is supplied
      console.log(`\n🔐 [Strike Admin 2FA Dev OTP] Email: ${toEmail} | Code: ${otp} (valid 5 min)\n`);
      return { sent: true, devMode: true };
    }
    return { sent: false };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [toEmail],
      subject: `Your Strike Admin Security Code: ${otp}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #111;">
          <h2 style="margin: 0 0 12px;">Strike Admin Verification</h2>
          <p style="margin: 0 0 16px; color: #444;">Use the 6-digit code below to finish signing in to the Strike Admin Console. This code expires in 5 minutes.</p>
          <div style="font-size: 32px; font-weight: 800; letter-spacing: 6px; padding: 14px 20px; background: #f4f4f5; border-radius: 10px; text-align: center; margin-bottom: 16px;">${otp}</div>
          <p style="margin: 0; font-size: 13px; color: #666;">If you did not request this sign-in, please change your password immediately.</p>
        </div>
      `,
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    console.error("Resend OTP delivery failed:", res.status, errText);
    return { sent: false };
  }

  return { sent: true };
}

/**
 * Generates a hashed 6-digit OTP challenge for an authenticated admin/super_admin
 * and dispatches it via Resend.com.
 */
export async function create_and_send_admin_otp(
  profile: UserProfile,
  request: Request,
): Promise<{ challenge_id: string; dev_mode?: boolean } | { error: string; status: number }> {
  const db = createSupabaseAdminClient();
  const otp = String(crypto.randomInt(100000, 999999));
  const otp_hash = sha256(otp);
  const expires_at = new Date(Date.now() + OTP_TTL_MS).toISOString();
  const ip = get_request_ip(request);

  const { data: challenge, error } = await db
    .from("admin_otp_challenges")
    .insert({
      user_id: profile.user_id,
      otp_hash,
      expires_at,
      ip_address: ip,
      user_agent: request.headers.get("user-agent")?.slice(0, 200) || null,
    })
    .select("id")
    .single();

  if (error || !challenge) {
    return { error: "Could not create verification challenge.", status: 500 };
  }

  const delivery = await send_otp_via_resend(profile.email, otp);
  if (!delivery.sent) {
    return {
      error: "Email verification service (Resend) is not configured yet. Please add RESEND_API_KEY.",
      status: 503,
    };
  }

  return { challenge_id: challenge.id, dev_mode: delivery.devMode };
}

/**
 * Verifies a 6-digit OTP challenge and issues a 12-hour `admin_2fa_sessions` token.
 */
export async function verify_admin_otp_challenge(
  user_id: string,
  challenge_id: string,
  otp: string,
  request: Request,
): Promise<{ session_token: string; expires_at: string } | { error: string; status: number }> {
  const db = createSupabaseAdminClient();
  const { data: challenge, error } = await db
    .from("admin_otp_challenges")
    .select("*")
    .eq("id", challenge_id)
    .eq("user_id", user_id)
    .maybeSingle();

  if (error || !challenge) {
    return { error: "Verification code not found. Please request a new code.", status: 400 };
  }
  if (challenge.consumed_at) {
    return { error: "This code has already been used. Please request a new code.", status: 400 };
  }
  if (Date.now() > Date.parse(challenge.expires_at)) {
    return { error: "This code has expired. Please request a new code.", status: 400 };
  }
  if (challenge.attempts >= challenge.max_attempts) {
    return { error: "Too many incorrect attempts. Please request a new code.", status: 429 };
  }

  const expectedHash = sha256(otp.trim());
  if (expectedHash !== challenge.otp_hash) {
    await db
      .from("admin_otp_challenges")
      .update({ attempts: challenge.attempts + 1 })
      .eq("id", challenge.id);
    return { error: "Invalid 6-digit verification code.", status: 401 };
  }

  const nowIso = new Date().toISOString();
  await db
    .from("admin_otp_challenges")
    .update({ consumed_at: nowIso })
    .eq("id", challenge.id);

  // Issue 12-hour verified 2FA session token
  const rawToken = crypto.randomBytes(32).toString("hex");
  const session_token_hash = sha256(rawToken);
  const expires_at = new Date(Date.now() + ADMIN_SESSION_TTL_MS).toISOString();

  await db.from("admin_2fa_sessions").insert({
    user_id,
    session_token_hash,
    expires_at,
    ip_address: get_request_ip(request),
  });

  await db
    .from("user_profiles")
    .update({ last_login_at: nowIso, updated_at: nowIso })
    .eq("user_id", user_id);

  return { session_token: rawToken, expires_at };
}

/**
 * Server guard for every /api/admin/* route and /admin Server Component.
 * Verifies:
 *   1. Valid Supabase auth session
 *   2. Active `admin` or `super_admin` role in `user_profiles`
 *   3. Valid, unexpired, unrevoked 2FA session cookie in `admin_2fa_sessions`
 */
export async function require_admin_session(
  requiredRole: "admin" | "super_admin" = "admin",
): Promise<{ profile: UserProfile } | { error: string; status: number }> {
  const supabase = await createSupabaseServerClient();
  const { data: authData, error: authErr } = await supabase.auth.getUser();
  if (authErr || !authData.user) {
    return { error: "Authentication required.", status: 401 };
  }

  const db = createSupabaseAdminClient();
  const { data: profileData } = await db
    .from("user_profiles")
    .select("*")
    .eq("user_id", authData.user.id)
    .maybeSingle();

  const profile = profileData as UserProfile | null;
  if (!profile || profile.status !== "active") {
    return { error: "Account is not active.", status: 403 };
  }

  const allowed =
    requiredRole === "super_admin"
      ? profile.role === "super_admin"
      : profile.role === "admin" || profile.role === "super_admin";

  if (!allowed) {
    return { error: "You do not have permission to perform this action.", status: 403 };
  }

  const cookieStore = await cookies();
  const rawToken = cookieStore.get(ADMIN_2FA_COOKIE_NAME)?.value;
  if (!rawToken) {
    return { error: "Two-factor verification required.", status: 401 };
  }

  const tokenHash = sha256(rawToken);
  const { data: session } = await db
    .from("admin_2fa_sessions")
    .select("id, expires_at, revoked_at")
    .eq("user_id", profile.user_id)
    .eq("session_token_hash", tokenHash)
    .is("revoked_at", null)
    .maybeSingle();

  if (!session || Date.now() > Date.parse(session.expires_at)) {
    return { error: "Admin 2FA session expired. Please sign in again.", status: 401 };
  }

  return { profile };
}
