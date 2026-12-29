/* GET & PATCH /api/admin/users — User Directory, 360° Dossier, Soft-Archive & Multi-Session Trial History */
import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/database/supabase/server";
import { getPipelineControls } from "@/common/pipeline-controls";
import { resolve_account_provider_label } from "@/shared/labels";
import { get_request_ip, record_audit_log, require_admin_session } from "@/modules/admin/admin-auth.service";

const updateUserSchema = z.object({
  user_id: z.string().uuid(),
  status: z.enum(["active", "suspended"]).optional(),
  bonus_ai_credits: z.number().int().min(-500).max(5000).optional(),
  bonus_whatsapp_alerts: z.number().int().min(-500).max(5000).optional(),
  extend_days: z.number().int().min(1).max(90).optional(),
  start_new_trial: z.boolean().optional(),
  stop_trial: z.boolean().optional(),
  list_action: z.enum(["archive", "restore"]).optional(),
});

const uuidSchema = z.string().uuid();

/** Helper: evaluates whether a user's 24h WhatsApp customer window is currently open. */
function compute_window_status(prefs: Record<string, unknown>): {
  window_status: "OPEN" | "CLOSED";
  window_expires_at: string | null;
} {
  const expiresAt = typeof prefs.window_expires_at === "string" ? prefs.window_expires_at : null;
  const isOpen =
    prefs.window_status === "OPEN" &&
    Boolean(expiresAt) &&
    Number.isFinite(Date.parse(expiresAt!)) &&
    Date.parse(expiresAt!) > Date.now();
  return {
    window_status: isOpen ? "OPEN" : "CLOSED",
    window_expires_at: expiresAt,
  };
}

/** Helper: counts emails received within an inclusive [startIso, endIso] window. */
function count_emails_in_window(
  emailDatesMs: number[],
  startIso: string | null | undefined,
  endIso: string | null | undefined,
): number {
  const startMs = startIso ? Date.parse(startIso) : NaN;
  const endMs = endIso ? Date.parse(endIso) : Date.now();
  if (!Number.isFinite(startMs)) return 0;
  const safeEnd = Number.isFinite(endMs) ? endMs : Date.now();
  let count = 0;
  for (const ms of emailDatesMs) {
    if (ms >= startMs && ms <= safeEnd) count++;
  }
  return count;
}

/** Helper: resolves whether a user is currently in the soft-deleted/removed list from audit history. */
function resolve_list_archive_state(
  events: Array<{ action: string; actor_email?: string | null; created_at: string }>,
): { is_list_deleted: boolean; list_deleted_at: string | null; list_deleted_by: string | null } {
  // Events are ordered newest-first; the latest archive/restore action wins.
  for (const ev of events) {
    if (ev.action === "USER_LIST_ARCHIVED") {
      return {
        is_list_deleted: true,
        list_deleted_at: ev.created_at,
        list_deleted_by: ev.actor_email || null,
      };
    }
    if (ev.action === "USER_LIST_RESTORED") {
      return {
        is_list_deleted: false,
        list_deleted_at: null,
        list_deleted_by: null,
      };
    }
  }
  return {
    is_list_deleted: false,
    list_deleted_at: null,
    list_deleted_by: null,
  };
}

export async function GET(request: Request) {
  const session = await require_admin_session("admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  const db = createSupabaseAdminClient();
  const url = new URL(request.url);
  const userIdParam = url.searchParams.get("user_id");

  // ══════ MODE 1: Deep 360° Single-User Dossier (?user_id=<uuid>) ══════
  if (userIdParam) {
    const parsedId = uuidSchema.safeParse(userIdParam);
    if (!parsedId.success) {
      return NextResponse.json({ error: "Invalid user_id parameter." }, { status: 400 });
    }
    const userId = parsedId.data;

    const [
      profileRes,
      subRes,
      settingsRes,
      accountsRes,
      emailsRes,
      deliveriesRes,
      ledgerRes,
      errorsRes,
      feedbackRes,
      archivedTrialsRes,
      auditRes,
      authUserResult,
    ] = await Promise.all([
      db.from("user_profiles").select("*").eq("user_id", userId).maybeSingle(),
      db.from("user_subscriptions").select("*").eq("user_id", userId).maybeSingle(),
      db
        .from("user_settings")
        .select("whatsapp_destination, notification_preferences, custom_priority_rules")
        .eq("user_id", userId)
        .maybeSingle(),
      db
        .from("email_accounts")
        .select(
          "id, provider, granted_scopes, email_address, connection_status, created_at, last_successful_sync_at, watch_expiration, last_error_code, last_error_at",
        )
        .eq("user_id", userId)
        .order("created_at", { ascending: true }),
      db
        .from("email_messages")
        .select("id, account_id, subject, sender, received_at, processing_status")
        .eq("user_id", userId)
        .order("received_at", { ascending: false })
        .limit(500),
      db
        .from("delivery_outbox")
        .select("status, error_code, created_at, updated_at")
        .eq("user_id", userId)
        .limit(2000),
      db
        .from("ai_credit_ledger")
        .select("id, delta, reason, balance_after, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(20),
      db
        .from("error_logs")
        .select("id, layer, severity, error_code, error_message, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(10),
      db
        .from("audit_logs")
        .select("id, actor_id, actor_email, metadata, created_at")
        .eq("action", "LANDING_FEEDBACK_SUBMITTED")
        .order("created_at", { ascending: false })
        .limit(200),
      db
        .from("audit_logs")
        .select("id, actor_email, metadata, created_at")
        .eq("action", "TRIAL_SESSION_ARCHIVED")
        .eq("target_id", userId)
        .order("created_at", { ascending: true }),
      db
        .from("audit_logs")
        .select("id, actor_email, actor_role, action, target_type, metadata, created_at")
        .eq("target_id", userId)
        .order("created_at", { ascending: false })
        .limit(25),
      db.auth.admin.getUserById(userId).catch(() => null),
    ]);

    const profile = profileRes.data;
    if (!profile) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    const authUser = authUserResult && "data" in authUserResult ? authUserResult.data?.user : null;
    const sub = subRes.data || null;
    const accounts = accountsRes.data || [];
    const emails = emailsRes.data || [];
    const deliveries = deliveriesRes.data || [];
    const prefs = ((settingsRes.data?.notification_preferences || {}) as Record<string, unknown>);
    const rules = ((settingsRes.data?.custom_priority_rules || {}) as Record<string, unknown>);
    const quietRaw = ((prefs.quiet_hours || {}) as Record<string, unknown>);

    // Build per-mailbox email counts and epoch timestamps for trial-window utilization counts
    const emailsByAccount = new Map<string, number>();
    const emailDatesMs: number[] = [];
    for (const em of emails) {
      if (em.account_id) {
        emailsByAccount.set(em.account_id, (emailsByAccount.get(em.account_id) || 0) + 1);
      }
      const ms = em.received_at ? Date.parse(em.received_at) : NaN;
      if (Number.isFinite(ms)) emailDatesMs.push(ms);
    }

    const mailboxes = accounts.map((acc) => ({
      id: acc.id,
      email_address: acc.email_address,
      provider: acc.provider,
      provider_label: resolve_account_provider_label({
        provider: acc.provider,
        granted_scopes: acc.granted_scopes as string[] | null,
        email_address: acc.email_address,
      }),
      connection_status: acc.connection_status,
      connected_at: acc.created_at,
      last_successful_sync_at: acc.last_successful_sync_at,
      watch_expiration: acc.watch_expiration,
      last_error_code: acc.last_error_code,
      last_error_at: acc.last_error_at,
      email_count: emailsByAccount.get(acc.id) || 0,
    }));

    // Build multi-session 7-day trial history (newest first: Current Session #N -> Archived #N-1..#1)
    const archivedRows = archivedTrialsRes.data || [];
    const archivedSessions = archivedRows.map((row, idx) => {
      const meta = (row.metadata && typeof row.metadata === "object" ? row.metadata : {}) as Record<string, unknown>;
      const startsAt = typeof meta.starts_at === "string" ? meta.starts_at : row.created_at;
      const endsAt = typeof meta.ended_at === "string" ? meta.ended_at : row.created_at;
      return {
        session_number: Number(meta.session_number) || idx + 1,
        is_current: false,
        status: "archived" as const,
        plan_code: typeof meta.plan_code === "string" ? meta.plan_code : "free_trial_7d",
        starts_at: startsAt,
        ends_at: endsAt,
        original_expires_at: typeof meta.original_expires_at === "string" ? meta.original_expires_at : endsAt,
        ai_credits_used: Number(meta.ai_credits_used ?? 0),
        ai_credits_allocated: Number(meta.ai_credits_allocated ?? 150),
        whatsapp_alerts_used: Number(meta.whatsapp_alerts_used ?? 0),
        whatsapp_alerts_allocated: Number(meta.whatsapp_alerts_allocated ?? 100),
        emails_synced_in_window: count_emails_in_window(emailDatesMs, startsAt, endsAt),
        archived_at: row.created_at,
        archived_by: row.actor_email || null,
      };
    });

    const isTrialEnded = Boolean(
      sub && (sub.status !== "active" || Date.parse(sub.expires_at) <= Date.now()),
    );

    const trial_sessions = [
      ...(sub
        ? [
            {
              session_number: archivedSessions.length + 1,
              is_current: true,
              status: (isTrialEnded ? "expired" : sub.status) as "active" | "expired" | "cancelled",
              plan_code: sub.plan_code,
              starts_at: sub.starts_at,
              ends_at: sub.expires_at,
              original_expires_at: sub.expires_at,
              ai_credits_used: sub.ai_credits_used,
              ai_credits_allocated: sub.ai_credits_allocated,
              whatsapp_alerts_used: sub.whatsapp_alerts_used,
              whatsapp_alerts_allocated: sub.whatsapp_alerts_allocated,
              emails_synced_in_window: count_emails_in_window(emailDatesMs, sub.starts_at, sub.expires_at),
              archived_at: null,
              archived_by: null,
            },
          ]
        : []),
      ...[...archivedSessions].sort((a, b) => b.session_number - a.session_number),
    ];

    // Delivery outbox status breakdown
    let deliveredCount = 0;
    let pendingCount = 0;
    let failedCount = 0;
    let latestDeliveryAt: string | null = null;
    for (const d of deliveries) {
      const st = (d.status || "").toLowerCase();
      if (st === "delivered" || st === "accepted" || st === "sent") deliveredCount++;
      else if (st === "pending" || st === "sending" || st === "queued") pendingCount++;
      else if (st === "failed" || st === "dead_letter") failedCount++;
      const ts = d.updated_at || d.created_at;
      if (ts && (!latestDeliveryAt || Date.parse(ts) > Date.parse(latestDeliveryAt))) {
        latestDeliveryAt = ts;
      }
    }

    // Match landing-page feedback by user_id, primary email, or any connected mailbox email
    const knownEmails = new Set<string>([
      profile.email.toLowerCase(),
      ...accounts.map((a) => a.email_address.toLowerCase()),
    ]);
    const feedback = (feedbackRes.data || [])
      .filter((fb) => {
        if (fb.actor_id && fb.actor_id === userId) return true;
        if (fb.actor_email && knownEmails.has(fb.actor_email.toLowerCase())) return true;
        return false;
      })
      .map((fb) => {
        const meta = (fb.metadata && typeof fb.metadata === "object" ? fb.metadata : {}) as Record<string, unknown>;
        return {
          id: fb.id,
          email: fb.actor_email || profile.email,
          rating: Number(meta.rating ?? 0),
          sentiment: typeof meta.sentiment === "string" ? meta.sentiment : "good",
          tags: Array.isArray(meta.tags) ? meta.tags.map(String) : [],
          message: typeof meta.message === "string" ? meta.message : "",
          submitted_at: fb.created_at,
        };
      });

    // Resolve archive/restore state for this user from audit logs
    const archiveState = resolve_list_archive_state(auditRes.data || []);

    const { window_status, window_expires_at } = compute_window_status(prefs);

    return NextResponse.json({
      dossier: {
        profile,
        is_list_deleted: archiveState.is_list_deleted,
        list_deleted_at: archiveState.list_deleted_at,
        list_deleted_by: archiveState.list_deleted_by,
        subscription: sub,
        trial_sessions,
        timeline: {
          account_created_at: profile.created_at || authUser?.created_at || null,
          email_verified_at: authUser?.email_confirmed_at || null,
          last_sign_in_at: profile.last_login_at || authUser?.last_sign_in_at || null,
          first_mailbox_connected_at: accounts[0]?.created_at || null,
          trial_started_at: sub?.starts_at || null,
          trial_ends_at: sub?.expires_at || null,
          is_trial_ended: isTrialEnded,
        },
        contact_and_preferences: {
          whatsapp_destination: settingsRes.data?.whatsapp_destination || null,
          window_status,
          window_expires_at,
          pipeline: getPipelineControls(prefs),
          summary_style: typeof prefs.summary_style === "string" ? prefs.summary_style : "standard",
          include_action_items: prefs.include_action_items === true,
          digest_schedule: typeof prefs.digest_schedule === "string" ? prefs.digest_schedule : "manual",
          digest_default_period: typeof prefs.digest_default_period === "string" ? prefs.digest_default_period : "1d",
          quiet_hours: {
            enabled: quietRaw.enabled === true,
            start: typeof quietRaw.start === "string" ? quietRaw.start : "22:00",
            end: typeof quietRaw.end === "string" ? quietRaw.end : "07:00",
          },
          vip_senders: Array.isArray(rules.vipSenders) ? rules.vipSenders.map(String) : [],
          ignore_keywords: Array.isArray(rules.ignoreKeywords) ? rules.ignoreKeywords.map(String) : [],
          mini_app_interests: Array.isArray(prefs.mini_app_interests)
            ? prefs.mini_app_interests.map(String)
            : [],
        },
        mailboxes,
        delivery_breakdown: {
          total: deliveries.length,
          delivered: deliveredCount,
          pending: pendingCount,
          failed: failedCount,
          latest_delivery_at: latestDeliveryAt,
          total_emails_tracked: emails.length,
        },
        feedback,
        credit_ledger: ledgerRes.data || [],
        audit_trail: (auditRes.data || []).filter((a) => a.action !== "LANDING_FEEDBACK_SUBMITTED"),
        recent_errors: errorsRes.data || [],
      },
    });
  }

  // ══════ MODE 2: Enriched Directory List (All Users + Deleted List + Contact & Feedback Summary) ══════
  const [profilesRes, subsRes, settingsRes, accountsRes, emailsRes, deliveriesRes, errorsRes, auditRes] =
    await Promise.all([
      db.from("user_profiles").select("*").order("created_at", { ascending: false }).limit(200),
      db.from("user_subscriptions").select("*"),
      db.from("user_settings").select("user_id, whatsapp_destination, notification_preferences"),
      db.from("email_accounts").select("user_id, email_address, connection_status, created_at"),
      db.from("email_messages").select("user_id").limit(10000),
      db.from("delivery_outbox").select("user_id, status").limit(5000),
      db.from("error_logs").select("user_id, severity").in("severity", ["error", "critical"]).limit(5000),
      db
        .from("audit_logs")
        .select("actor_id, actor_email, action, target_id, metadata, created_at")
        .in("action", [
          "USER_LIST_ARCHIVED",
          "USER_LIST_RESTORED",
          "TRIAL_SESSION_ARCHIVED",
          "LANDING_FEEDBACK_SUBMITTED",
        ])
        .order("created_at", { ascending: false })
        .limit(1000),
    ]);

  const subMap = new Map((subsRes.data || []).map((s) => [s.user_id, s]));
  const settingsMap = new Map((settingsRes.data || []).map((s) => [s.user_id, s]));

  const mailboxCounts = new Map<string, number>();
  const firstMailboxMap = new Map<string, string>();
  const userEmailsLookup = new Map<string, Set<string>>();
  for (const a of accountsRes.data || []) {
    if (!a.user_id) continue;
    mailboxCounts.set(a.user_id, (mailboxCounts.get(a.user_id) || 0) + 1);
    const prevFirst = firstMailboxMap.get(a.user_id);
    if (a.created_at && (!prevFirst || Date.parse(a.created_at) < Date.parse(prevFirst))) {
      firstMailboxMap.set(a.user_id, a.created_at);
    }
    const set = userEmailsLookup.get(a.user_id) || new Set<string>();
    if (a.email_address) set.add(a.email_address.toLowerCase());
    userEmailsLookup.set(a.user_id, set);
  }

  const emailCounts = new Map<string, number>();
  for (const e of emailsRes.data || []) {
    if (e.user_id) emailCounts.set(e.user_id, (emailCounts.get(e.user_id) || 0) + 1);
  }
  const deliveryCounts = new Map<string, number>();
  for (const d of deliveriesRes.data || []) {
    if (d.user_id) deliveryCounts.set(d.user_id, (deliveryCounts.get(d.user_id) || 0) + 1);
  }
  const errorCounts = new Map<string, number>();
  for (const err of errorsRes.data || []) {
    if (err.user_id) errorCounts.set(err.user_id, (errorCounts.get(err.user_id) || 0) + 1);
  }

  // Group archive/restore events & archived trial session counts per user_id
  const listEventsByUser = new Map<string, Array<{ action: string; actor_email?: string | null; created_at: string }>>();
  const archivedTrialCounts = new Map<string, number>();
  const feedbackRows: Array<{
    actor_id: string | null;
    actor_email: string | null;
    metadata: Record<string, unknown>;
    created_at: string;
  }> = [];

  for (const row of auditRes.data || []) {
    if (row.action === "USER_LIST_ARCHIVED" || row.action === "USER_LIST_RESTORED") {
      if (!row.target_id) continue;
      const list = listEventsByUser.get(row.target_id) || [];
      list.push({ action: row.action, actor_email: row.actor_email, created_at: row.created_at });
      listEventsByUser.set(row.target_id, list);
    } else if (row.action === "TRIAL_SESSION_ARCHIVED") {
      if (!row.target_id) continue;
      archivedTrialCounts.set(row.target_id, (archivedTrialCounts.get(row.target_id) || 0) + 1);
    } else if (row.action === "LANDING_FEEDBACK_SUBMITTED") {
      feedbackRows.push({
        actor_id: row.actor_id,
        actor_email: row.actor_email,
        metadata: (row.metadata && typeof row.metadata === "object" ? row.metadata : {}) as Record<string, unknown>,
        created_at: row.created_at,
      });
    }
  }

  const users = (profilesRes.data || []).map((p) => {
    const userSettings = settingsMap.get(p.user_id);
    const prefs = ((userSettings?.notification_preferences || {}) as Record<string, unknown>);
    const { window_status } = compute_window_status(prefs);
    const archiveState = resolve_list_archive_state(listEventsByUser.get(p.user_id) || []);
    const archivedCount = archivedTrialCounts.get(p.user_id) || 0;

    // Match feedback against user_id, primary email, or connected mailbox emails
    const knownEmails = userEmailsLookup.get(p.user_id) || new Set<string>();
    knownEmails.add(p.email.toLowerCase());
    const matchedFeedback = feedbackRows.filter(
      (fb) =>
        (fb.actor_id && fb.actor_id === p.user_id) ||
        (fb.actor_email && knownEmails.has(fb.actor_email.toLowerCase())),
    );
    const latestFb = matchedFeedback[0] || null;

    return {
      ...p,
      is_list_deleted: archiveState.is_list_deleted,
      list_deleted_at: archiveState.list_deleted_at,
      list_deleted_by: archiveState.list_deleted_by,
      trial_session_count: subMap.has(p.user_id) ? 1 + archivedCount : archivedCount,
      subscription: subMap.get(p.user_id) || null,
      contact: {
        whatsapp_destination: userSettings?.whatsapp_destination || null,
        window_status,
        first_mailbox_connected_at: firstMailboxMap.get(p.user_id) || null,
      },
      feedback_summary: {
        count: matchedFeedback.length,
        latest_rating: latestFb ? Number(latestFb.metadata.rating ?? 0) || null : null,
        latest_sentiment:
          latestFb && typeof latestFb.metadata.sentiment === "string"
            ? latestFb.metadata.sentiment
            : null,
      },
      metrics: {
        mailbox_count: mailboxCounts.get(p.user_id) || 0,
        email_count: emailCounts.get(p.user_id) || 0,
        delivery_count: deliveryCounts.get(p.user_id) || 0,
        error_count: errorCounts.get(p.user_id) || 0,
      },
    };
  });

  return NextResponse.json({ users });
}

export async function PATCH(request: Request) {
  const session = await require_admin_session("admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  const parsed = updateUserSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid user update payload." }, { status: 400 });
  }

  const db = createSupabaseAdminClient();
  const { data: target } = await db
    .from("user_profiles")
    .select("*")
    .eq("user_id", parsed.data.user_id)
    .maybeSingle();

  if (!target) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  // Regular admins can never modify a super_admin or another admin
  if (session.profile.role !== "super_admin" && target.role !== "user") {
    return NextResponse.json({ error: "Only Super Admin can modify admin accounts." }, { status: 403 });
  }

  const whatsappNotices: string[] = [];
  const ipAddress = get_request_ip(request);

  // ══════ ACTION: Soft-Remove from Active Directory (Collect in Deleted Accounts List) / Restore ══════
  if (parsed.data.list_action) {
    if (target.role === "super_admin") {
      return NextResponse.json({ error: "Cannot remove a Super Admin account." }, { status: 403 });
    }
    const nowIso = new Date().toISOString();
    if (parsed.data.list_action === "archive") {
      await db
        .from("user_profiles")
        .update({ status: "suspended", updated_at: nowIso })
        .eq("user_id", target.user_id);

      await record_audit_log({
        actor_id: session.profile.user_id,
        actor_email: session.profile.email,
        actor_role: session.profile.role,
        action: "USER_LIST_ARCHIVED",
        target_type: "user",
        target_id: target.user_id,
        metadata: { previous_status: target.status, email: target.email },
        ip_address: ipAddress,
      });
    } else {
      await db
        .from("user_profiles")
        .update({ status: "active", updated_at: nowIso })
        .eq("user_id", target.user_id);

      await record_audit_log({
        actor_id: session.profile.user_id,
        actor_email: session.profile.email,
        actor_role: session.profile.role,
        action: "USER_LIST_RESTORED",
        target_type: "user",
        target_id: target.user_id,
        metadata: { email: target.email },
        ip_address: ipAddress,
      });
    }
  }

  if (parsed.data.status) {
    if (target.role === "super_admin" && parsed.data.status === "suspended") {
      return NextResponse.json({ error: "Cannot suspend a Super Admin account." }, { status: 403 });
    }
    await db
      .from("user_profiles")
      .update({ status: parsed.data.status, updated_at: new Date().toISOString() })
      .eq("user_id", target.user_id);

    if (parsed.data.status === "suspended") {
      whatsappNotices.push(
        "Strike Intelligence — Account Suspended\n\nYour Strike Intelligence account has been suspended by an administrator and automated email summaries are now paused. Please contact support if you believe this was a mistake.",
      );
      await db.from("user_notifications").insert({
        user_id: target.user_id,
        type: "system",
        title: "Your Strike account has been suspended",
        body: "Automated email summaries and WhatsApp alerts have been paused by an administrator. Contact support for assistance.",
      });
    } else if (parsed.data.status === "active") {
      whatsappNotices.push(
        "Strike Intelligence — Account Reactivated\n\nYour Strike Intelligence account is active again and your email summaries have resumed!",
      );
      await db.from("user_notifications").insert({
        user_id: target.user_id,
        type: "system",
        title: "Your Strike account has been reactivated",
        body: "Welcome back! Automated email summaries and WhatsApp alerts are active again.",
      });
    }
  }

  if (parsed.data.stop_trial) {
    if (target.role === "super_admin") {
      return NextResponse.json({ error: "Cannot stop a Super Admin trial." }, { status: 403 });
    }
    const nowIso = new Date().toISOString();
    await db
      .from("user_subscriptions")
      .update({
        status: "expired",
        expires_at: nowIso,
        updated_at: nowIso,
      })
      .eq("user_id", target.user_id);

    whatsappNotices.push(
      "Strike Intelligence — Free Trial Stopped\n\nYour Strike free trial has been ended by an administrator and automated email summaries are now paused. Contact support if you need help.",
    );
    await db.from("user_notifications").insert({
      user_id: target.user_id,
      type: "plan",
      title: "Your free trial was ended by Strike",
      body: "Automated email summaries and WhatsApp alerts are now paused. Contact support if you have any questions.",
    });
  }

  // ══════ ACTION: Non-Destructive New 7-Day Trial Session (Archives Old Session First!) ══════
  if (parsed.data.extend_days || parsed.data.start_new_trial) {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const { data: sub } = await db
      .from("user_subscriptions")
      .select("*")
      .eq("user_id", target.user_id)
      .maybeSingle();

    const planCode = sub?.plan_code || "free_trial_7d";
    const { data: plan } = await db
      .from("plan_configs")
      .select("duration_days, ai_credit_limit, whatsapp_alert_limit")
      .eq("code", planCode)
      .maybeSingle();

    const daysToGrant = parsed.data.extend_days || Number(plan?.duration_days) || 7;
    const newAiLimit = Number(plan?.ai_credit_limit ?? 150) + (parsed.data.bonus_ai_credits || 0);
    const newWaLimit = Number(plan?.whatsapp_alert_limit ?? 100) + (parsed.data.bonus_whatsapp_alerts || 0);
    const nextExpires = new Date(nowMs + daysToGrant * 86_400_000).toISOString();

    const { count: existingArchivedCount } = await db
      .from("audit_logs")
      .select("id", { count: "exact", head: true })
      .eq("action", "TRIAL_SESSION_ARCHIVED")
      .eq("target_id", target.user_id);

    let newSessionNumber = (existingArchivedCount ?? 0) + 1;

    // Preserve the previous trial session's exact dates & utilization before resetting
    if (sub) {
      const archivedSessionNumber = (existingArchivedCount ?? 0) + 1;
      newSessionNumber = archivedSessionNumber + 1;
      const endedAt = Date.parse(sub.expires_at) < nowMs ? sub.expires_at : nowIso;

      await record_audit_log({
        actor_id: session.profile.user_id,
        actor_email: session.profile.email,
        actor_role: session.profile.role,
        action: "TRIAL_SESSION_ARCHIVED",
        target_type: "trial_session",
        target_id: target.user_id,
        metadata: {
          session_number: archivedSessionNumber,
          plan_code: sub.plan_code,
          previous_status: sub.status,
          starts_at: sub.starts_at,
          ended_at: endedAt,
          original_expires_at: sub.expires_at,
          ai_credits_used: sub.ai_credits_used,
          ai_credits_allocated: sub.ai_credits_allocated,
          whatsapp_alerts_used: sub.whatsapp_alerts_used,
          whatsapp_alerts_allocated: sub.whatsapp_alerts_allocated,
        },
        ip_address: ipAddress,
      });

      await db
        .from("user_subscriptions")
        .update({
          starts_at: nowIso,
          expires_at: nextExpires,
          ai_credits_allocated: Math.max(0, newAiLimit),
          ai_credits_used: 0,
          whatsapp_alerts_allocated: Math.max(0, newWaLimit),
          whatsapp_alerts_used: 0,
          status: "active",
          updated_at: nowIso,
        })
        .eq("id", sub.id);
    } else {
      await db.from("user_subscriptions").insert({
        user_id: target.user_id,
        plan_code: planCode,
        starts_at: nowIso,
        expires_at: nextExpires,
        ai_credits_allocated: Math.max(0, newAiLimit),
        ai_credits_used: 0,
        whatsapp_alerts_allocated: Math.max(0, newWaLimit),
        whatsapp_alerts_used: 0,
        status: "active",
        updated_at: nowIso,
      });
    }

    await db.from("ai_credit_ledger").insert({
      user_id: target.user_id,
      delta: Math.max(0, newAiLimit),
      reason: `Started ${daysToGrant}-Day Trial Session #${newSessionNumber}`,
      balance_after: Math.max(0, newAiLimit),
    });

    const prettyExpiry = new Date(nextExpires).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    whatsappNotices.push(
      `Strike Intelligence — New ${daysToGrant}-Day Free Trial Granted!\n\nAs a token of appreciation, Strike has started a brand-new *${daysToGrant}-day free trial* (Session #${newSessionNumber}) with *${Math.max(0, newAiLimit)}* AI email summaries and *${Math.max(0, newWaLimit)}* WhatsApp alerts, active through *${prettyExpiry}*.`,
    );
    await db.from("user_notifications").insert({
      user_id: target.user_id,
      type: "plan",
      title: `New ${daysToGrant}-day free trial activated (Session #${newSessionNumber})`,
      body: `Strike Intelligence started a fresh ${daysToGrant}-day free trial as a token of appreciation, active through ${prettyExpiry}.`,
    });
  } else if (parsed.data.bonus_ai_credits || parsed.data.bonus_whatsapp_alerts) {
    // Standalone in-session top-up (keeps current trial session active without archiving)
    const { data: sub } = await db
      .from("user_subscriptions")
      .select("*")
      .eq("user_id", target.user_id)
      .maybeSingle();

    if (sub) {
      const nextAi = Math.max(0, sub.ai_credits_allocated + (parsed.data.bonus_ai_credits || 0));
      const nextWa = Math.max(0, sub.whatsapp_alerts_allocated + (parsed.data.bonus_whatsapp_alerts || 0));

      await db
        .from("user_subscriptions")
        .update({
          ai_credits_allocated: nextAi,
          whatsapp_alerts_allocated: nextWa,
          updated_at: new Date().toISOString(),
        })
        .eq("id", sub.id);

      if (parsed.data.bonus_ai_credits) {
        await db.from("ai_credit_ledger").insert({
          user_id: target.user_id,
          delta: parsed.data.bonus_ai_credits,
          reason: "Admin credit adjustment",
          balance_after: Math.max(0, nextAi - sub.ai_credits_used),
        });
      }
    }
  }

  // Deliver WhatsApp notifications (non-fatal if user has no WhatsApp linked or closed session)
  if (whatsappNotices.length > 0) {
    const { send_strike_lifecycle_whatsapp } = await import("@/modules/whatsapp/whatsapp");
    for (const noticeBody of whatsappNotices) {
      await send_strike_lifecycle_whatsapp(db, target.user_id, noticeBody);
    }
  }

  await record_audit_log({
    actor_id: session.profile.user_id,
    actor_email: session.profile.email,
    actor_role: session.profile.role,
    action: "USER_MODERATED",
    target_type: "user",
    target_id: target.user_id,
    metadata: parsed.data,
    ip_address: ipAddress,
  });

  return NextResponse.json({ ok: true });
}
