/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Admin RBAC, SMTP / Resend 2FA OTP & Audit Logging Service
 *
 * Enforces 3-tier RBAC (super_admin / admin / user) and mandatory 6-digit
 * Email OTP 2FA (SMTP primary via nodemailer, Resend.com fallback) for all
 * /admin/* and /api/admin/* access.
 * ═══════════════════════════════════════════════════════════════════════════ */

import crypto from "node:crypto";
import { cookies } from "next/headers";
import nodemailer from "nodemailer";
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

/** Builds both plain-text and HTML variants to maximize inbox deliverability over SMTP. */
function build_otp_email_payload(otp: string): { subject: string; text: string; html: string } {
  return {
    subject: `Your Strike Admin Security Code: ${otp}`,
    text: [
      "Strike Admin Verification",
      "",
      `Your 6-digit verification code is: ${otp}`,
      "This code expires in 5 minutes.",
      "",
      "If you did not request this sign-in, please change your password immediately.",
    ].join("\n"),
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #111;">
        <h2 style="margin: 0 0 12px;">Strike Admin Verification</h2>
        <p style="margin: 0 0 16px; color: #444;">Use the 6-digit code below to finish signing in to the Strike Admin Console. This code expires in 5 minutes.</p>
        <div style="font-size: 32px; font-weight: 800; letter-spacing: 6px; padding: 14px 20px; background: #f4f4f5; border-radius: 10px; text-align: center; margin-bottom: 16px;">${otp}</div>
        <p style="margin: 0; font-size: 13px; color: #666;">If you did not request this sign-in, please change your password immediately.</p>
      </div>
    `,
  };
}

/**
 * Primary 2FA transport: sends a 6-digit OTP email via custom SMTP (Hostinger / SES / etc.).
 * Port 465 uses implicit TLS; port 587 upgrades cleanly via STARTTLS.
 */
async function send_otp_via_smtp(to_email: string, otp: string): Promise<boolean> {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) {
    return false;
  }

  const parsed_port = Number(process.env.SMTP_PORT || 465);
  const port = Number.isFinite(parsed_port) && parsed_port > 0 ? parsed_port : 465;
  // Hostinger SMTP requires the sender envelope to match the authenticated mailbox.
  const from_address = process.env.SMTP_FROM?.trim() || `Strike Security <${user}>`;
  const payload = build_otp_email_payload(otp);

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    auth: { user, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  try {
    await transporter.sendMail({
      from: from_address,
      to: to_email,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
    });
    return true;
  } catch (err) {
    console.error("SMTP OTP delivery failed:", err instanceof Error ? err.message : err);
    return false;
  } finally {
    // Release sockets immediately so serverless invocations do not hang.
    transporter.close();
  }
}

const OWNER_ALERT_EMAIL = "mohitkumawatwork@gmail.com";

function escape_alert_html(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Sends a concise real-time activity alert email to the Strike owner
 * (mohitkumawatwork@gmail.com) via Nodemailer SMTP whenever a user signs in,
 * onboards, connects a mailbox, or exhausts their 7-day free trial.
 */
export async function notify_owner_activity_via_smtp(params: {
  event_type: "sign_in" | "sign_up" | "onboarded" | "mailbox_connected" | "trial_exhausted";
  user_email: string;
  user_name?: string | null;
  headline: string;
  details: Array<{ label: string; value: string }>;
  timestamp_iso?: string;
}): Promise<boolean> {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) {
    return false;
  }

  const parsed_port = Number(process.env.SMTP_PORT || 465);
  const port = Number.isFinite(parsed_port) && parsed_port > 0 ? parsed_port : 465;
  const from_address = process.env.SMTP_FROM?.trim() || `Strike Alerts <${user}>`;
  const ts = params.timestamp_iso || new Date().toISOString();
  const ist_time = new Date(ts).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });

  const badge_label =
    params.event_type === "sign_up" || params.event_type === "onboarded"
      ? "NEW USER ONBOARDING"
      : params.event_type === "mailbox_connected"
        ? "NEW MAILBOX CONNECTED"
        : params.event_type === "trial_exhausted"
          ? "FREE TRIAL EXHAUSTED"
          : "USER SIGN-IN";

  const rows_html = [
    { label: "User", value: params.user_name ? `${params.user_name} (${params.user_email})` : params.user_email },
    ...params.details,
    { label: "Time (IST)", value: `${ist_time} IST` },
  ]
    .map(
      (r) =>
        `<tr>
          <td style="padding:8px 10px;border-bottom:1px solid #e6ebdf;font-size:13px;color:#66715c;font-weight:600;width:36%;">${escape_alert_html(r.label)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e6ebdf;font-size:13px;color:#1e2821;font-weight:700;">${escape_alert_html(r.value)}</td>
        </tr>`,
    )
    .join("");

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:20px 12px;background:#f5f6f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
    <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #dfe5d7;border-radius:14px;overflow:hidden;">
      <div style="background:#1e2821;padding:18px 22px;color:#f5f6f0;">
        <div style="font-size:16px;font-weight:800;color:#d6f58a;">strike. <span style="font-size:11px;font-weight:700;opacity:0.8;margin-left:6px;">ADMIN ALERT</span></div>
        <div style="margin-top:8px;display:inline-block;padding:3px 9px;border-radius:999px;background:rgba(214,245,138,0.16);color:#d6f58a;font-size:10.5px;font-weight:700;letter-spacing:0.06em;">
          ${escape_alert_html(badge_label)}
        </div>
        <h2 style="margin:10px 0 0;font-size:18px;color:#ffffff;line-height:1.3;">${escape_alert_html(params.headline)}</h2>
      </div>
      <div style="padding:18px 22px;">
        <table style="width:100%;border-collapse:collapse;">${rows_html}</table>
        <div style="margin-top:18px;">
          <a href="https://strike.mohitkumawat.in/admin" style="display:inline-block;padding:10px 16px;border-radius:9px;background:#1e2821;color:#d6f58a;font-weight:700;font-size:13px;text-decoration:none;">
            Open Admin Console
          </a>
        </div>
      </div>
    </div>
  </body>
</html>`;

  const text = [
    `[Strike ${badge_label}]`,
    params.headline,
    "",
    `User: ${params.user_name ? `${params.user_name} (${params.user_email})` : params.user_email}`,
    ...params.details.map((d) => `${d.label}: ${d.value}`),
    `Time (IST): ${ist_time} IST`,
    "",
    "Admin Console: https://strike.mohitkumawat.in/admin",
  ].join("\n");

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    auth: { user, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  try {
    await transporter.sendMail({
      from: from_address,
      to: OWNER_ALERT_EMAIL,
      subject: `[Strike] ${params.headline}`,
      text,
      html,
    });
    return true;
  } catch (err) {
    console.error("Owner SMTP alert delivery failed:", err instanceof Error ? err.message : err);
    return false;
  } finally {
    transporter.close();
  }
}

/** Fallback 2FA transport: sends a 6-digit OTP email via Resend.com REST API. */
async function send_otp_via_resend(to_email: string, otp: string): Promise<boolean> {
  const api_key = process.env.RESEND_API_KEY?.trim();
  if (!api_key) {
    return false;
  }

  const from_email = process.env.RESEND_FROM_EMAIL?.trim() || "Strike Security <onboarding@resend.dev>";
  const payload = build_otp_email_payload(otp);

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${api_key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: from_email,
        to: [to_email],
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      const err_text = await res.text().catch(() => "");
      console.error("Resend OTP delivery failed:", res.status, err_text);
      return false;
    }

    return true;
  } catch (err) {
    console.error("Resend OTP request failed:", err instanceof Error ? err.message : err);
    return false;
  }
}

/** Dispatches Admin 2FA OTP via SMTP first, Resend second, or dev console locally. */
async function send_admin_otp_email(
  to_email: string,
  otp: string,
): Promise<{ sent: boolean; provider?: "smtp" | "resend" | "dev"; devMode?: boolean }> {
  const smtp_configured = Boolean(
    process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASS,
  );
  if (smtp_configured) {
    const sent = await send_otp_via_smtp(to_email, otp);
    if (sent) {
      return { sent: true, provider: "smtp" };
    }
  }

  const resend_configured = Boolean(process.env.RESEND_API_KEY?.trim());
  if (resend_configured) {
    const sent = await send_otp_via_resend(to_email, otp);
    if (sent) {
      return { sent: true, provider: "resend" };
    }
  }

  // Only allow local console fallback when no mail provider is configured outside production.
  if (!smtp_configured && !resend_configured && process.env.NODE_ENV !== "production") {
    console.log(`\n🔐 [Strike Admin 2FA Dev OTP] Email: ${to_email} | Code: ${otp} (valid 5 min)\n`);
    return { sent: true, provider: "dev", devMode: true };
  }

  return { sent: false };
}

/**
 * Generates a hashed 6-digit OTP challenge for an authenticated admin/super_admin
 * and dispatches it via SMTP (primary) or Resend (fallback).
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

  const delivery = await send_admin_otp_email(profile.email, otp);
  if (!delivery.sent) {
    return {
      error: "Email verification service is not configured or failed to send. Please check SMTP_HOST, SMTP_USER, and SMTP_PASS.",
      status: 503,
    };
  }

  return { challenge_id: challenge.id, dev_mode: delivery.devMode };
}

/** Reads `company_settings.admin_2fa_enabled` (defaults to false — password-only login). */
export async function is_admin_2fa_enabled(): Promise<boolean> {
  try {
    const db = createSupabaseAdminClient();
    const { data } = await db
      .from("company_settings")
      .select("admin_2fa_enabled")
      .eq("id", "default")
      .maybeSingle();
    return data?.admin_2fa_enabled === true;
  } catch {
    return false;
  }
}

/** Issues a 12-hour server-tracked admin session token (used for password-only or OTP-verified login). */
export async function issue_admin_session(
  user_id: string,
  request: Request,
): Promise<{ session_token: string; expires_at: string }> {
  const db = createSupabaseAdminClient();
  const now_iso = new Date().toISOString();
  const raw_token = crypto.randomBytes(32).toString("hex");
  const session_token_hash = sha256(raw_token);
  const expires_at = new Date(Date.now() + ADMIN_SESSION_TTL_MS).toISOString();

  await db.from("admin_2fa_sessions").insert({
    user_id,
    session_token_hash,
    expires_at,
    ip_address: get_request_ip(request),
  });

  await db
    .from("user_profiles")
    .update({ last_login_at: now_iso, updated_at: now_iso })
    .eq("user_id", user_id);

  return { session_token: raw_token, expires_at };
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

  return issue_admin_session(user_id, request);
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
