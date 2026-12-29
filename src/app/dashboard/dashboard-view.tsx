import { getPipelineControls } from "@/common/pipeline-controls";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/config/supabase";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/database/supabase/server";
import { is_microsoft_oauth_configured } from "@/modules/email/providers/email-provider";
import { sanitize_mailbox_settings_map } from "@/shared/labels";
import { DashboardSetup } from "./_components/dashboard-setup";
import { DashboardShell } from "./_components/dashboard-shell";

const first = <T,>(value: T | T[] | null | undefined): T | undefined =>
  Array.isArray(value) ? value[0] : value ?? undefined;

/** Shared read model: UI routes never fetch Gmail, and only expose user-safe fields. */
export default async function DashboardView({
  initialTab,
}: {
  initialTab?: "overview" | "messages" | "digests" | "mini_apps" | "settings" | "accounts" | "account";
}) {
  if (!isSupabaseConfigured()) return <DashboardSetup />;
  const db = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await db.auth.getUser();
  if (authError || !user) redirect("/login");

  // Enforce global Maintenance Mode for regular client users (admins retain access)
  try {
    const admin_db = createSupabaseAdminClient();
    const [company_res, profile_res] = await Promise.all([
      admin_db
        .from("company_settings")
        .select("company_name, support_email, maintenance_mode")
        .eq("id", "default")
        .maybeSingle(),
      admin_db
        .from("user_profiles")
        .select("role")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);
    const is_maintenance = company_res.data?.maintenance_mode === true;
    const is_admin_role =
      profile_res.data?.role === "admin" || profile_res.data?.role === "super_admin";

    if (is_maintenance && !is_admin_role) {
      const brand_name = company_res.data?.company_name || "Strike";
      const support_email = company_res.data?.support_email || "strike@mohitkumawat.in";
      return (
        <main
          style={{
            minHeight: "100vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "24px",
            background: "var(--canvas, #f5f6f0)",
            color: "var(--ink, #1c241e)",
          }}
        >
          <section
            style={{
              maxWidth: 480,
              width: "100%",
              background: "var(--surface, #ffffff)",
              border: "1px solid var(--line, rgba(28,36,30,0.12))",
              borderRadius: 20,
              padding: "32px 28px",
              textAlign: "center",
              boxShadow: "0 16px 40px rgba(20, 32, 23, 0.08)",
            }}
          >
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "6px 14px",
                borderRadius: 999,
                background: "#1e2821",
                color: "#d6f58a",
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: "0.04em",
                marginBottom: 18,
              }}
            >
              SCHEDULED MAINTENANCE
            </div>
            <h1 style={{ margin: "0 0 12px", fontSize: 24, fontWeight: 700 }}>
              {brand_name} will be right back
            </h1>
            <p style={{ margin: "0 0 20px", fontSize: 14.5, lineHeight: 1.6, color: "var(--muted, #556157)" }}>
              We are making quick improvements to keep your inbox summaries fast and reliable. Your connected Gmail accounts and preferences are completely safe.
            </p>
            <p style={{ margin: "0 0 24px", fontSize: 13, color: "var(--muted, #556157)" }}>
              Need help? Reach us at{" "}
              <a href={`mailto:${support_email}`} style={{ color: "var(--ink, #1c241e)", fontWeight: 600 }}>
                {support_email}
              </a>
            </p>
            <a
              href="/dashboard"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "11px 22px",
                borderRadius: 12,
                background: "#1e2821",
                color: "#d6f58a",
                fontWeight: 700,
                fontSize: 14,
                textDecoration: "none",
              }}
            >
              Check again
            </a>
          </section>
        </main>
      );
    }
  } catch {
    // Non-fatal if company_settings table is unavailable during offline/local startup
  }

  const [accountsResult, messagesResult, settingsResult, countsResult] = await Promise.all([
    db
      .from("email_accounts")
      .select("id,provider,granted_scopes,email_address,connection_status,last_successful_sync_at,created_at")
      .order("created_at", { ascending: false }),
    db
      .from("email_messages")
      .select(
        "id,account_id,provider_message_id,thread_id,subject,snippet,sender,body_text,body_html,received_at,processing_status,ai_results(message_id,category,importance,reason),summaries(summary_text,extracted_items),delivery_outbox(status)",
      )
      .order("received_at", { ascending: false })
      .limit(60),
    db
      .from("user_settings")
      .select("importance_threshold,raw_body_retention_days,notification_preferences,whatsapp_destination,custom_priority_rules")
      .eq("user_id", user.id)
      .maybeSingle(),
    db.rpc("strike_dashboard_counts"),
  ]);

  const s = settingsResult.data;
  const prefs = (s?.notification_preferences || {}) as Record<string, unknown>;
  const windowExpiresAt = typeof prefs.window_expires_at === "string" ? prefs.window_expires_at : null;
  const isWindowOpen = Boolean(windowExpiresAt && Date.parse(windowExpiresAt) > Date.now());
  const quietHoursRaw = (prefs.quiet_hours || {}) as Record<string, unknown>;

  const userSettings = s
    ? {
        pipeline: getPipelineControls(prefs),
        whatsapp_destination: s.whatsapp_destination,
        importance_threshold: Number(s.importance_threshold ?? 0.65),
        raw_body_retention_days: Number(s.raw_body_retention_days ?? 30),
        notify_on_important: typeof prefs.notify_on_important === "boolean" ? prefs.notify_on_important : true,
        notify_on_failure: typeof prefs.notify_on_failure === "boolean" ? prefs.notify_on_failure : true,
        disable_processing: prefs.disable_processing === true,
        custom_priority_rules: s.custom_priority_rules || { instructions: "", vipSenders: [], ignoreKeywords: [] },
        window_status: isWindowOpen ? ("OPEN" as const) : ("CLOSED" as const),
        window_expires_at: windowExpiresAt,
        summary_style: (
          prefs.summary_style === "brief" || prefs.summary_style === "detailed" ? prefs.summary_style : "standard"
        ) as "brief" | "standard" | "detailed",
        include_action_items: prefs.include_action_items === true,
        include_gmail_labels: false,
        quiet_hours: {
          enabled: quietHoursRaw.enabled === true,
          start: typeof quietHoursRaw.start === "string" ? quietHoursRaw.start : "22:00",
          end: typeof quietHoursRaw.end === "string" ? quietHoursRaw.end : "08:00",
          briefing_time: typeof quietHoursRaw.briefing_time === "string" ? quietHoursRaw.briefing_time : "08:00",
        },
        mini_app_interests: Array.isArray(prefs.mini_app_interests)
          ? prefs.mini_app_interests.filter((x): x is string => typeof x === "string")
          : [],
        digest_schedule: (
          prefs.digest_schedule === "daily" ||
          prefs.digest_schedule === "every_2d" ||
          prefs.digest_schedule === "weekly"
            ? prefs.digest_schedule
            : "manual"
        ) as "manual" | "daily" | "every_2d" | "weekly",
        digest_default_period: (
          prefs.digest_default_period === "2d" ||
          prefs.digest_default_period === "7d" ||
          prefs.digest_default_period === "important"
            ? prefs.digest_default_period
            : "1d"
        ) as "1d" | "2d" | "7d" | "important",
        last_digest_sent_at:
          typeof prefs.last_digest_sent_at === "string" ? prefs.last_digest_sent_at : null,
        mailbox_settings: sanitize_mailbox_settings_map(prefs.mailbox_settings),
      }
    : null;

  const messages = (messagesResult.data || []).map((m) => {
    const classification = first(m.ai_results);
    const ai = classification?.reason === "Historical email synced from connected inbox." ? undefined : classification;
    return {
      ...m,
      ai_category: ai?.category,
      ai_importance: ai?.importance == null ? undefined : Number(ai.importance),
      ai_reason: ai?.reason,
      summary: first(m.summaries),
      delivery_status: first(m.delivery_outbox)?.status,
    };
  });

  const counts = countsResult.data || {
    received: messages.length,
    triaged: messages.filter((m) => m.ai_category).length,
    important: messages.filter((m) => m.ai_category === "important" || (m.ai_importance ?? 0) >= (userSettings?.importance_threshold ?? 0.65)).length,
    delivered: messages.filter((m) => m.delivery_status === "delivered").length,
    filtered: messages.filter((m) => m.processing_status === "DISCARDED").length,
    failed: 0,
    delivery_attention: 0,
  };

  const fullName =
    typeof user.user_metadata?.full_name === "string" && user.user_metadata.full_name.trim()
      ? user.user_metadata.full_name.trim()
      : (user.email || "User").split("@")[0];

  return (
    <DashboardShell
      initialTab={initialTab}
      email={user.email || "You"}
      fullName={fullName}
      accounts={accountsResult.data || []}
      messages={messages}
      processingJobs={[]}
      userSettings={userSettings}
      counts={counts}
      receivedCount={counts.received}
      importantCount={counts.important}
      microsoftOAuthReady={is_microsoft_oauth_configured()}
    />
  );
}
