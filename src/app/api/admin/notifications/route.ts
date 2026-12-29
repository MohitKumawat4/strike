/* GET, POST & PUT /api/admin/notifications
 *  - POST: Broadcast in-app notices to Client App Inbox (existing)
 *  - GET:  Super Admin collected-email directory (accounts + mailboxes + feedback) & SMTP campaign history
 *  - PUT:  Super Admin SMTP Nodemailer custom email broadcast with live HTML/text templates
 */
import { NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/database/supabase/server";
import { broadcast_notification_schema } from "@/shared/schemas";
import { get_request_ip, record_audit_log, require_admin_session } from "@/modules/admin/admin-auth.service";

type CollectedEmailSource = "account" | "mailbox" | "feedback";

interface CollectedEmailContact {
  email: string;
  name: string;
  sources: CollectedEmailSource[];
  user_id: string | null;
  account_status: "active" | "suspended" | "visitor";
  trial_state: "active_trial" | "completed_trial" | "no_account";
  trial_days_left: number | null;
  trial_used: number | null;
  trial_limit: number | null;
  has_whatsapp: boolean;
  whatsapp_destination: string | null;
  whatsapp_window_open: boolean;
  mailbox_count: number;
  has_feedback: boolean;
  latest_feedback_rating: number | null;
  collected_at: string;
  last_login_at: string | null;
}

const email_campaign_schema = z.object({
  recipients: z
    .array(
      z.object({
        email: z.string().email(),
        name: z.string().max(120).optional(),
      }),
    )
    .min(1)
    .max(500),
  category: z.enum(["announcement", "offer", "notice", "reminder"]).default("announcement"),
  eyebrow: z.string().max(50).optional().default(""),
  subject: z.string().trim().min(2).max(180),
  heading: z.string().trim().min(2).max(160),
  body: z.string().trim().min(5).max(8000),
  cta_label: z.string().max(50).optional().default(""),
  cta_url: z.string().max(500).optional().default(""),
  footer_note: z.string().max(300).optional().default(""),
  segment_label: z.string().max(120).optional().default("Selected Contacts"),
  is_test: z.boolean().optional().default(false),
});

function escape_html(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function personalize_template_text(text: string, first_name: string): string {
  return text.replace(/\{\{\s*name\s*\}\}/gi, first_name);
}

function build_campaign_email_payload(params: {
  first_name: string;
  category: "announcement" | "offer" | "notice" | "reminder";
  eyebrow: string;
  subject: string;
  heading: string;
  body: string;
  cta_label: string;
  cta_url: string;
  footer_note: string;
}): { subject: string; text: string; html: string } {
  const subject = personalize_template_text(params.subject, params.first_name);
  const heading = personalize_template_text(params.heading, params.first_name);
  const body_raw = personalize_template_text(params.body, params.first_name);
  const eyebrow =
    params.eyebrow.trim() ||
    (params.category === "offer"
      ? "SPECIAL OFFER"
      : params.category === "notice"
        ? "IMPORTANT NOTICE"
        : params.category === "reminder"
          ? "QUICK REMINDER"
          : "STRIKE UPDATE");

  const safe_cta_url =
    params.cta_url.trim() && /^https?:\/\//i.test(params.cta_url.trim())
      ? params.cta_url.trim()
      : "";
  const cta_label = params.cta_label.trim();
  const footer_note =
    params.footer_note.trim() ||
    "You are receiving this email because your address was registered or shared with Strike.";

  const paragraphs = body_raw
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const html_paragraphs = paragraphs
    .map(
      (p) =>
        `<p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#2b362d;">${escape_html(p).replace(/\n/g, "<br/>")}</p>`,
    )
    .join("");

  const cta_html =
    cta_label && safe_cta_url
      ? `<div style="margin:24px 0 8px;">
           <a href="${escape_html(safe_cta_url)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#1e2821;color:#d6f58a;font-weight:700;font-size:14px;text-decoration:none;">
             ${escape_html(cta_label)}
           </a>
         </div>`
      : "";

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px 12px;background:#f5f6f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
    <div style="max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #dfe5d7;border-radius:16px;overflow:hidden;">
      <div style="background:#1e2821;padding:22px 28px;color:#f5f6f0;">
        <div style="font-size:18px;font-weight:800;letter-spacing:-0.02em;color:#d6f58a;">strike.</div>
        <div style="margin-top:10px;display:inline-block;padding:4px 10px;border-radius:999px;background:rgba(214,245,138,0.16);color:#d6f58a;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;">
          ${escape_html(eyebrow)}
        </div>
        <h1 style="margin:12px 0 0;font-size:22px;line-height:1.3;font-weight:750;color:#ffffff;">
          ${escape_html(heading)}
        </h1>
      </div>
      <div style="padding:26px 28px;">
        ${html_paragraphs}
        ${cta_html}
      </div>
      <div style="padding:16px 28px;background:#f9faf6;border-top:1px solid #e6ebdf;font-size:12px;line-height:1.5;color:#66715c;">
        ${escape_html(footer_note)}
      </div>
    </div>
  </body>
</html>`;

  const text_parts = [
    `[${eyebrow}]`,
    heading,
    "",
    body_raw,
    ...(cta_label && safe_cta_url ? ["", `${cta_label}: ${safe_cta_url}`] : []),
    "",
    "---",
    footer_note,
  ];

  return { subject, text: text_parts.join("\n"), html };
}

/** GET /api/admin/notifications — Super Admin collected-email directory & SMTP campaign history. */
export async function GET() {
  const session = await require_admin_session("super_admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  const db = createSupabaseAdminClient();
  const [profilesRes, subsRes, settingsRes, accountsRes, feedbackRes, campaignsRes, waCampaignsRes, savedTplRes, deletedTplRes] = await Promise.all([
    db
      .from("user_profiles")
      .select("user_id, email, full_name, role, status, created_at, last_login_at")
      .order("created_at", { ascending: false }),
    db
      .from("user_subscriptions")
      .select("user_id, plan_code, status, starts_at, expires_at, ai_credits_used, ai_credits_allocated"),
    db.from("user_settings").select("user_id, whatsapp_destination, notification_preferences"),
    db
      .from("email_accounts")
      .select("id, user_id, email_address, connection_status, created_at")
      .order("created_at", { ascending: false }),
    db
      .from("audit_logs")
      .select("id, actor_id, actor_email, metadata, created_at")
      .eq("action", "LANDING_FEEDBACK_SUBMITTED")
      .order("created_at", { ascending: false })
      .limit(500),
    db
      .from("audit_logs")
      .select("id, actor_email, metadata, created_at")
      .eq("action", "ADMIN_EMAIL_CAMPAIGN_SENT")
      .order("created_at", { ascending: false })
      .limit(40),
    db
      .from("audit_logs")
      .select("id, actor_email, metadata, created_at")
      .eq("action", "ADMIN_WHATSAPP_BROADCAST_SENT")
      .order("created_at", { ascending: false })
      .limit(40),
    db
      .from("audit_logs")
      .select("id, actor_email, target_id, metadata, created_at")
      .eq("action", "ADMIN_BROADCAST_TEMPLATE_SAVED")
      .order("created_at", { ascending: false })
      .limit(150),
    db
      .from("audit_logs")
      .select("target_id")
      .eq("action", "ADMIN_BROADCAST_TEMPLATE_DELETED")
      .limit(200),
  ]);

  const subsByUser = new Map((subsRes.data || []).map((s) => [s.user_id, s]));
  const settingsByUser = new Map((settingsRes.data || []).map((s) => [s.user_id, s]));
  const mailboxCountByUser = new Map<string, number>();
  for (const acc of accountsRes.data || []) {
    if (acc.connection_status !== "disconnected") {
      mailboxCountByUser.set(acc.user_id, (mailboxCountByUser.get(acc.user_id) || 0) + 1);
    }
  }

  const contactsByEmail = new Map<string, CollectedEmailContact>();

  // 1. Registered Strike user accounts
  const nowMs = Date.now();
  for (const p of profilesRes.data || []) {
    const emailKey = (p.email || "").trim().toLowerCase();
    if (!emailKey) continue;
    const sub = subsByUser.get(p.user_id);
    const st = settingsByUser.get(p.user_id);
    const waDest = typeof st?.whatsapp_destination === "string" && st.whatsapp_destination.trim()
      ? st.whatsapp_destination.trim()
      : null;
    const stPrefs = (st?.notification_preferences && typeof st.notification_preferences === "object"
      ? st.notification_preferences
      : {}) as Record<string, unknown>;
    const waWindowOpen = Boolean(
      waDest &&
        typeof stPrefs.window_expires_at === "string" &&
        Number.isFinite(Date.parse(stPrefs.window_expires_at)) &&
        Date.parse(stPrefs.window_expires_at) > nowMs,
    );

    const expiresMs = sub?.expires_at ? Date.parse(sub.expires_at) : NaN;
    const isExpiredOrDone = Boolean(
      sub &&
        (sub.status !== "active" ||
          (Number.isFinite(expiresMs) && expiresMs <= nowMs) ||
          (sub.ai_credits_allocated > 0 && sub.ai_credits_used >= sub.ai_credits_allocated)),
    );
    const daysLeft =
      sub && Number.isFinite(expiresMs)
        ? Math.max(0, Math.ceil((expiresMs - nowMs) / 86_400_000))
        : null;

    contactsByEmail.set(emailKey, {
      email: emailKey,
      name: (p.full_name || "").trim() || emailKey.split("@")[0],
      sources: ["account"],
      user_id: p.user_id,
      account_status: p.status === "suspended" ? "suspended" : "active",
      trial_state: sub ? (isExpiredOrDone ? "completed_trial" : "active_trial") : "completed_trial",
      trial_days_left: isExpiredOrDone ? 0 : daysLeft,
      trial_used: sub?.ai_credits_used ?? null,
      trial_limit: sub?.ai_credits_allocated ?? null,
      has_whatsapp: Boolean(waDest),
      whatsapp_destination: waDest,
      whatsapp_window_open: waWindowOpen,
      mailbox_count: mailboxCountByUser.get(p.user_id) || 0,
      has_feedback: false,
      latest_feedback_rating: null,
      collected_at: p.created_at,
      last_login_at: p.last_login_at || null,
    });
  }

  // 2. Connected mailbox addresses (adds secondary/company inboxes if distinct from login email)
  for (const acc of accountsRes.data || []) {
    const emailKey = (acc.email_address || "").trim().toLowerCase();
    if (!emailKey) continue;
    const existing = contactsByEmail.get(emailKey);
    if (existing) {
      if (!existing.sources.includes("mailbox")) existing.sources.push("mailbox");
    } else {
      const ownerSub = subsByUser.get(acc.user_id);
      const ownerSt = settingsByUser.get(acc.user_id);
      const waDest =
        typeof ownerSt?.whatsapp_destination === "string" && ownerSt.whatsapp_destination.trim()
          ? ownerSt.whatsapp_destination.trim()
          : null;
      const expiresMs = ownerSub?.expires_at ? Date.parse(ownerSub.expires_at) : NaN;
      const isExpiredOrDone = Boolean(
        ownerSub &&
          (ownerSub.status !== "active" ||
            (Number.isFinite(expiresMs) && expiresMs <= nowMs) ||
            (ownerSub.ai_credits_allocated > 0 && ownerSub.ai_credits_used >= ownerSub.ai_credits_allocated)),
      );
      contactsByEmail.set(emailKey, {
        email: emailKey,
        name: emailKey.split("@")[0],
        sources: ["mailbox"],
        user_id: acc.user_id,
        account_status: "active",
        trial_state: ownerSub ? (isExpiredOrDone ? "completed_trial" : "active_trial") : "no_account",
        trial_days_left:
          ownerSub && Number.isFinite(expiresMs)
            ? Math.max(0, Math.ceil((expiresMs - nowMs) / 86_400_000))
            : null,
        trial_used: ownerSub?.ai_credits_used ?? null,
        trial_limit: ownerSub?.ai_credits_allocated ?? null,
        has_whatsapp: Boolean(waDest),
        whatsapp_destination: waDest,
        whatsapp_window_open: false,
        mailbox_count: mailboxCountByUser.get(acc.user_id) || 1,
        has_feedback: false,
        latest_feedback_rating: null,
        collected_at: acc.created_at,
        last_login_at: null,
      });
    }
  }

  // 3. Feedback form emails (registered users + public website visitors)
  for (const fb of feedbackRes.data || []) {
    const meta = (fb.metadata && typeof fb.metadata === "object" ? fb.metadata : {}) as Record<string, unknown>;
    const rawEmail =
      (typeof fb.actor_email === "string" && fb.actor_email) ||
      (typeof meta.email === "string" && meta.email) ||
      "";
    const emailKey = rawEmail.trim().toLowerCase();
    if (!emailKey || !emailKey.includes("@")) continue;
    const rating = typeof meta.rating === "number" ? meta.rating : null;

    const existing = contactsByEmail.get(emailKey);
    if (existing) {
      if (!existing.sources.includes("feedback")) existing.sources.push("feedback");
      existing.has_feedback = true;
      if (existing.latest_feedback_rating === null && rating !== null) {
        existing.latest_feedback_rating = rating;
      }
    } else {
      contactsByEmail.set(emailKey, {
        email: emailKey,
        name: emailKey.split("@")[0],
        sources: ["feedback"],
        user_id: null,
        account_status: "visitor",
        trial_state: "no_account",
        trial_days_left: null,
        trial_used: null,
        trial_limit: null,
        has_whatsapp: false,
        whatsapp_destination: null,
        whatsapp_window_open: false,
        mailbox_count: 0,
        has_feedback: true,
        latest_feedback_rating: rating,
        collected_at: fb.created_at,
        last_login_at: null,
      });
    }
  }

  const contacts = Array.from(contactsByEmail.values()).sort(
    (a, b) => Date.parse(b.collected_at) - Date.parse(a.collected_at),
  );

  const summary = {
    all: contacts.length,
    accounts: contacts.filter((c) => c.sources.includes("account")).length,
    active_trial: contacts.filter((c) => c.sources.includes("account") && c.trial_state === "active_trial").length,
    completed_trial: contacts.filter((c) => c.sources.includes("account") && c.trial_state === "completed_trial").length,
    has_whatsapp: contacts.filter((c) => c.sources.includes("account") && c.has_whatsapp).length,
    no_whatsapp: contacts.filter((c) => c.sources.includes("account") && !c.has_whatsapp).length,
    no_mailbox: contacts.filter((c) => c.sources.includes("account") && c.mailbox_count === 0).length,
    feedback: contacts.filter((c) => c.has_feedback).length,
    connected_mailboxes: contacts.filter((c) => c.sources.includes("mailbox")).length,
  };

  const campaigns = (campaignsRes.data || []).map((row) => {
    const meta = (row.metadata && typeof row.metadata === "object" ? row.metadata : {}) as Record<string, unknown>;
    return {
      id: row.id,
      sent_at: row.created_at,
      sent_by: row.actor_email || "super_admin",
      subject: typeof meta.subject === "string" ? meta.subject : "(No subject)",
      category: typeof meta.category === "string" ? meta.category : "announcement",
      eyebrow: typeof meta.eyebrow === "string" ? meta.eyebrow : "",
      heading: typeof meta.heading === "string" ? meta.heading : "",
      body: typeof meta.body === "string" ? meta.body : "",
      cta_label: typeof meta.cta_label === "string" ? meta.cta_label : "",
      cta_url: typeof meta.cta_url === "string" ? meta.cta_url : "",
      footer_note: typeof meta.footer_note === "string" ? meta.footer_note : "",
      segment_label: typeof meta.segment_label === "string" ? meta.segment_label : "Selected Contacts",
      recipient_count: Number(meta.recipient_count ?? 0),
      sent_count: Number(meta.sent_count ?? 0),
      failed_count: Number(meta.failed_count ?? 0),
      sample_recipients: Array.isArray(meta.sample_recipients)
        ? meta.sample_recipients.filter((x): x is string => typeof x === "string")
        : [],
    };
  });

  const whatsapp_campaigns = (waCampaignsRes.data || []).map((row) => {
    const meta = (row.metadata && typeof row.metadata === "object" ? row.metadata : {}) as Record<string, unknown>;
    return {
      id: row.id,
      sent_at: row.created_at,
      sent_by: row.actor_email || "super_admin",
      subject: typeof meta.title === "string" ? meta.title : "WhatsApp Broadcast",
      body: typeof meta.body === "string" ? meta.body : "",
      category: typeof meta.category === "string" ? meta.category : "announcement",
      segment_label: typeof meta.segment_label === "string" ? meta.segment_label : "WhatsApp Contacts",
      recipient_count: Number(meta.recipient_count ?? 0),
      sent_count: Number(meta.sent_count ?? 0),
      failed_count: Number(meta.failed_count ?? 0),
      free_window_count: Number(meta.free_window_count ?? 0),
      template_fallback_count: Number(meta.template_fallback_count ?? 0),
    };
  });

  // Reconstruct active custom saved templates (newest first, excluding deleted IDs)
  const deletedTemplateIds = new Set(
    (deletedTplRes.data || [])
      .map((r) => (typeof r.target_id === "string" ? r.target_id : ""))
      .filter(Boolean),
  );
  const seenTemplateIds = new Set<string>();
  const saved_templates: Array<{
    id: string;
    channel: "email" | "whatsapp";
    name: string;
    category: string;
    eyebrow?: string;
    subject: string;
    heading?: string;
    body: string;
    cta_label?: string;
    cta_url?: string;
    footer_note?: string;
    default_segment?: string;
    created_at: string;
  }> = [];
  for (const row of savedTplRes.data || []) {
    const meta = (row.metadata && typeof row.metadata === "object" ? row.metadata : {}) as Record<string, unknown>;
    const tid = (typeof row.target_id === "string" && row.target_id) || row.id;
    if (deletedTemplateIds.has(tid) || seenTemplateIds.has(tid)) continue;
    seenTemplateIds.add(tid);
    const channel = meta.channel === "whatsapp" ? "whatsapp" : "email";
    saved_templates.push({
      id: tid,
      channel,
      name: typeof meta.name === "string" ? meta.name : "Saved Template",
      category: typeof meta.category === "string" ? meta.category : "announcement",
      eyebrow: typeof meta.eyebrow === "string" ? meta.eyebrow : "",
      subject: typeof meta.subject === "string" ? meta.subject : "",
      heading: typeof meta.heading === "string" ? meta.heading : "",
      body: typeof meta.body === "string" ? meta.body : "",
      cta_label: typeof meta.cta_label === "string" ? meta.cta_label : "",
      cta_url: typeof meta.cta_url === "string" ? meta.cta_url : "",
      footer_note: typeof meta.footer_note === "string" ? meta.footer_note : "",
      default_segment: typeof meta.default_segment === "string" ? meta.default_segment : "all",
      created_at: row.created_at,
    });
  }

  const smtp_host = process.env.SMTP_HOST?.trim() || "";
  const smtp_user = process.env.SMTP_USER?.trim() || "";
  const smtp_configured = Boolean(smtp_host && smtp_user && process.env.SMTP_PASS);
  const smtp_from = process.env.SMTP_FROM?.trim() || (smtp_user ? `Strike <${smtp_user}>` : "Not configured");
  const whatsapp_configured = Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID,
  );

  return NextResponse.json({
    contacts,
    summary,
    campaigns,
    whatsapp_campaigns,
    saved_templates,
    smtp_configured,
    smtp_from,
    whatsapp_configured,
  });
}

/** PUT /api/admin/notifications — Super Admin SMTP Nodemailer custom email broadcast. */
export async function PUT(request: Request) {
  const session = await require_admin_session("super_admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  const parsed = email_campaign_schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please check your subject, headline, body, and recipient list." },
      { status: 400 },
    );
  }

  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) {
    return NextResponse.json(
      { error: "SMTP is not configured. Add SMTP_HOST, SMTP_USER, and SMTP_PASS in environment variables." },
      { status: 503 },
    );
  }

  const parsed_port = Number(process.env.SMTP_PORT || 465);
  const port = Number.isFinite(parsed_port) && parsed_port > 0 ? parsed_port : 465;
  const from_address = process.env.SMTP_FROM?.trim() || `Strike <${user}>`;

  // Deduplicate recipients case-insensitively (or send single test email to the Super Admin)
  const unique_recipients = new Map<string, string>();
  if (parsed.data.is_test) {
    unique_recipients.set(
      session.profile.email.toLowerCase(),
      (session.profile.full_name || session.profile.email.split("@")[0] || "there").split(/\s+/)[0],
    );
  } else {
    for (const r of parsed.data.recipients) {
      const key = r.email.trim().toLowerCase();
      if (!key || unique_recipients.has(key)) continue;
      const first_name = (r.name || "").trim().split(/\s+/)[0] || key.split("@")[0] || "there";
      unique_recipients.set(key, first_name);
    }
  }

  const transporter = nodemailer.createTransport({
    pool: true,
    maxConnections: 3,
    maxMessages: 100,
    host,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    auth: { user, pass },
    connectionTimeout: 12_000,
    greetingTimeout: 12_000,
    socketTimeout: 20_000,
  });

  let sent_count = 0;
  let failed_count = 0;
  const failed_emails: Array<{ email: string; error: string }> = [];

  try {
    for (const [to_email, first_name] of unique_recipients.entries()) {
      const payload = build_campaign_email_payload({
        first_name,
        category: parsed.data.category,
        eyebrow: parsed.data.eyebrow,
        subject: parsed.data.is_test ? `[TEST] ${parsed.data.subject}` : parsed.data.subject,
        heading: parsed.data.heading,
        body: parsed.data.body,
        cta_label: parsed.data.cta_label,
        cta_url: parsed.data.cta_url,
        footer_note: parsed.data.footer_note,
      });

      try {
        await transporter.sendMail({
          from: from_address,
          to: to_email,
          subject: payload.subject,
          text: payload.text,
          html: payload.html,
        });
        sent_count++;
      } catch (err) {
        failed_count++;
        if (failed_emails.length < 20) {
          failed_emails.push({
            email: to_email,
            error: err instanceof Error ? err.message : "SMTP send failed",
          });
        }
      }
    }
  } finally {
    transporter.close();
  }

  if (!parsed.data.is_test) {
    await record_audit_log({
      actor_id: session.profile.user_id,
      actor_email: session.profile.email,
      actor_role: session.profile.role,
      action: "ADMIN_EMAIL_CAMPAIGN_SENT",
      target_type: "email_broadcast",
      metadata: {
        category: parsed.data.category,
        eyebrow: parsed.data.eyebrow,
        subject: parsed.data.subject,
        heading: parsed.data.heading,
        body: parsed.data.body,
        cta_label: parsed.data.cta_label,
        cta_url: parsed.data.cta_url,
        footer_note: parsed.data.footer_note,
        segment_label: parsed.data.segment_label,
        recipient_count: unique_recipients.size,
        sent_count,
        failed_count,
        sample_recipients: Array.from(unique_recipients.keys()).slice(0, 10),
      },
      ip_address: get_request_ip(request),
    });
  }

  return NextResponse.json({
    success: sent_count > 0 || unique_recipients.size === 0,
    is_test: parsed.data.is_test,
    sent_count,
    failed_count,
    failed_emails,
    smtp_from: from_address,
  });
}

const saved_template_action_schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save_template"),
    channel: z.enum(["email", "whatsapp"]),
    name: z.string().trim().min(2).max(60),
    category: z.string().trim().min(2).max(40),
    eyebrow: z.string().max(50).optional().default(""),
    subject: z.string().trim().min(2).max(180),
    heading: z.string().max(160).optional().default(""),
    body: z.string().trim().min(5).max(8000),
    cta_label: z.string().max(50).optional().default(""),
    cta_url: z.string().max(500).optional().default(""),
    footer_note: z.string().max(300).optional().default(""),
    default_segment: z.string().max(40).optional().default("all"),
  }),
  z.object({
    action: z.literal("delete_template"),
    template_id: z.string().trim().min(3).max(120),
  }),
]);

/** PATCH /api/admin/notifications — Save or delete reusable Super Admin Email & WhatsApp templates. */
export async function PATCH(request: Request) {
  const session = await require_admin_session("super_admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  const parsed = saved_template_action_schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid template payload." }, { status: 400 });
  }

  if (parsed.data.action === "delete_template") {
    await record_audit_log({
      actor_id: session.profile.user_id,
      actor_email: session.profile.email,
      actor_role: session.profile.role,
      action: "ADMIN_BROADCAST_TEMPLATE_DELETED",
      target_type: "broadcast_template",
      target_id: parsed.data.template_id,
      metadata: { deleted_at: new Date().toISOString() },
      ip_address: get_request_ip(request),
    });
    return NextResponse.json({ success: true });
  }

  const template_id = `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await record_audit_log({
    actor_id: session.profile.user_id,
    actor_email: session.profile.email,
    actor_role: session.profile.role,
    action: "ADMIN_BROADCAST_TEMPLATE_SAVED",
    target_type: "broadcast_template",
    target_id: template_id,
    metadata: {
      channel: parsed.data.channel,
      name: parsed.data.name,
      category: parsed.data.category,
      eyebrow: parsed.data.eyebrow,
      subject: parsed.data.subject,
      heading: parsed.data.heading,
      body: parsed.data.body,
      cta_label: parsed.data.cta_label,
      cta_url: parsed.data.cta_url,
      footer_note: parsed.data.footer_note,
      default_segment: parsed.data.default_segment,
    },
    ip_address: get_request_ip(request),
  });

  return NextResponse.json({ success: true, template_id });
}

export async function POST(request: Request) {
  const session = await require_admin_session("admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  const parsed = broadcast_notification_schema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid notification payload." }, { status: 400 });
  }

  const db = createSupabaseAdminClient();
  let targetUserIds: string[] = [];

  if (parsed.data.audience === "single_user") {
    if (!parsed.data.target_user_id) {
      return NextResponse.json({ error: "Please select a client user." }, { status: 400 });
    }
    targetUserIds = [parsed.data.target_user_id];
  } else if (parsed.data.audience === "trial_users") {
    const { data } = await db
      .from("user_subscriptions")
      .select("user_id")
      .eq("plan_code", "free_trial_7d")
      .eq("status", "active");
    targetUserIds = (data || []).map((r) => r.user_id);
  } else {
    const { data } = await db.from("user_profiles").select("user_id").eq("status", "active");
    targetUserIds = (data || []).map((r) => r.user_id);
  }

  if (targetUserIds.length > 0) {
    await db.from("user_notifications").insert(
      targetUserIds.map((uid) => ({
        user_id: uid,
        type: parsed.data.type,
        title: parsed.data.title,
        body: parsed.data.body,
      })),
    );
  }

  await record_audit_log({
    actor_id: session.profile.user_id,
    actor_email: session.profile.email,
    actor_role: session.profile.role,
    action: "CLIENT_NOTIFICATION_BROADCAST",
    target_type: "user_notifications",
    metadata: { audience: parsed.data.audience, recipient_count: targetUserIds.length, title: parsed.data.title },
    ip_address: get_request_ip(request),
  });

  return NextResponse.json({ sent_count: targetUserIds.length });
}
