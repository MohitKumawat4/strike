/* ═══════════════════════════════════════════════════════════════════════════
 * GET /api/admin/overview — 100% Real DB Metrics, Time-Series Analytics,
 * AI Cost/Token Telemetry, Delivery Health, Per-User Expense Ledger & Mailboxes
 * ═══════════════════════════════════════════════════════════════════════════ */
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/database/supabase/server";
import { require_admin_session } from "@/modules/admin/admin-auth.service";
import { get_unlimited_template_delivery_policy } from "@/modules/whatsapp/whatsapp";
import { resolve_account_provider_label } from "@/shared/labels";
import {
  calculateTokenCost,
  getLiveUsdToInrRate,
  WHATSAPP_INDIA_COST_INR_PER_MSG,
  WHATSAPP_INDIA_MARKETING_INR,
} from "@/modules/ai/token-metrics";

type ExpenseRange = "today" | "7d" | "30d" | "month" | "year" | "all";

function resolve_range_start(range: ExpenseRange, now: Date): string | null {
  const utcYear = now.getUTCFullYear();
  const utcMonth = now.getUTCMonth();
  const utcDay = now.getUTCDate();
  if (range === "today") return new Date(Date.UTC(utcYear, utcMonth, utcDay)).toISOString();
  if (range === "7d") return new Date(now.getTime() - 7 * 86_400_000).toISOString();
  if (range === "30d") return new Date(now.getTime() - 30 * 86_400_000).toISOString();
  if (range === "month") return new Date(Date.UTC(utcYear, utcMonth, 1)).toISOString();
  if (range === "year") return new Date(Date.UTC(utcYear, 0, 1)).toISOString();
  return null;
}

function build_last_14_days(): Array<{
  key: string;
  label: string;
  emails: number;
  deliveries: number;
  errors: number;
  ai_cost_inr: number;
  wa_cost_inr: number;
}> {
  const days: Array<{
    key: string;
    label: string;
    emails: number;
    deliveries: number;
    errors: number;
    ai_cost_inr: number;
    wa_cost_inr: number;
  }> = [];
  const now = new Date();
  for (let offset = 13; offset >= 0; offset -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset));
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    days.push({ key, label, emails: 0, deliveries: 0, errors: 0, ai_cost_inr: 0, wa_cost_inr: 0 });
  }
  return days;
}

export async function GET(request: Request) {
  const session = await require_admin_session("admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  const { searchParams } = new URL(request.url);
  const rawRange = (searchParams.get("range") || "30d").toLowerCase();
  const expenseRange: ExpenseRange =
    rawRange === "today" || rawRange === "7d" || rawRange === "30d" || rawRange === "month" || rawRange === "year" || rawRange === "all"
      ? rawRange
      : "30d";

  const db = createSupabaseAdminClient();
  const now = new Date();
  const nowMs = now.getTime();
  const since24h = new Date(nowMs - 86_400_000).toISOString();
  const since14d = new Date(nowMs - 14 * 86_400_000).toISOString();
  const rangeStartIso = resolve_range_start(expenseRange, now);

  const [
    profilesRes,
    subsRes,
    visitorsTotalRes,
    visitors24hRes,
    recentVisitorsRes,
    errorsCountRes,
    warningsCountRes,
    noticesRes,
    plansRes,
    auditRes,
    changelogsRes,
    companyRes,
    emailsTotalRes,
    emails24hRes,
    emails14dRes,
    deliveriesTotalRes,
    deliveriesRecentRes,
    aiResultsRes,
    summariesCountRes,
    errorsRecentRes,
    mailboxesRes,
    msgOwnersRes,
    userSettingsRes,
    fxInfo,
    unlimitedTemplateDelivery,
  ] = await Promise.all([
    db.from("user_profiles").select("user_id, email, full_name, role, status, created_at, last_login_at"),
    db.from("user_subscriptions").select("user_id, plan_code, status, ai_credits_used, ai_credits_allocated, whatsapp_alerts_used, whatsapp_alerts_allocated, expires_at, updated_at"),
    db.from("site_visitors").select("id", { count: "exact", head: true }),
    db.from("site_visitors").select("id", { count: "exact", head: true }).gte("visited_at", since24h),
    db.from("site_visitors").select("*").order("visited_at", { ascending: false }).limit(50),
    db.from("error_logs").select("id", { count: "exact", head: true }).in("severity", ["error", "critical"]),
    db.from("error_logs").select("id", { count: "exact", head: true }).eq("severity", "warning"),
    db.from("site_notices").select("*").order("created_at", { ascending: false }).limit(20),
    db.from("plan_configs").select("*").order("duration_days", { ascending: true }),
    db.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(50),
    db.from("change_logs").select("*").order("published_at", { ascending: false }).limit(25),
    db.from("company_settings").select("*").eq("id", "default").maybeSingle(),
    db.from("email_messages").select("id", { count: "exact", head: true }),
    db.from("email_messages").select("id", { count: "exact", head: true }).gte("received_at", since24h),
    db.from("email_messages").select("received_at").gte("received_at", since14d).limit(5000),
    db.from("delivery_outbox").select("id", { count: "exact", head: true }),
    db.from("delivery_outbox").select("user_id, status, payload, updated_at, accepted_at, delivered_at").order("updated_at", { ascending: false }).limit(3000),
    db.from("ai_results").select("message_id, category, importance, model, input_tokens, output_tokens, triaged_at").order("triaged_at", { ascending: false }).limit(3000),
    db.from("summaries").select("id", { count: "exact", head: true }),
    db.from("error_logs").select("layer, severity, error_code, occurred_at").order("occurred_at", { ascending: false }).limit(2000),
    db.from("email_accounts").select("id, user_id, provider, granted_scopes, email_address, connection_status, last_successful_sync_at, watch_expiration, last_error_code, last_error_at, created_at").order("created_at", { ascending: false }).limit(100),
    db.from("email_messages").select("id, user_id").order("received_at", { ascending: false }).limit(5000),
    db.from("user_settings").select("user_id, notification_preferences").limit(5000),
    getLiveUsdToInrRate(),
    get_unlimited_template_delivery_policy(db),
  ]);
  const liveUsdToInr = fxInfo.rate;

  const profiles = profilesRes.data || [];
  const emailByUserId = new Map(profiles.map((p) => [p.user_id, p.email]));
  const ownerByMessageId = new Map((msgOwnersRes.data || []).map((m) => [m.id, m.user_id]));
  const subs = subsRes.data || [];
  const subByUserId = new Map(subs.map((s) => [s.user_id, s]));
  const activeTrials = subs.filter((s) => s.status === "active").length;
  const totalAiCreditsUsed = subs.reduce((acc, s) => acc + Number(s.ai_credits_used || 0), 0);
  const totalAiCreditsAllocated = subs.reduce((acc, s) => acc + Number(s.ai_credits_allocated || 0), 0);
  const totalWhatsappSent = subs.reduce((acc, s) => acc + Number(s.whatsapp_alerts_used || 0), 0);

  // Build 14-day real activity & cost buckets
  const dailyActivity = build_last_14_days();
  const dayIndex = new Map(dailyActivity.map((d, i) => [d.key, i]));

  for (const row of emails14dRes.data || []) {
    const key = typeof row.received_at === "string" ? row.received_at.slice(0, 10) : "";
    const idx = dayIndex.get(key);
    if (idx !== undefined) dailyActivity[idx].emails += 1;
  }

  const inExpenseRange = (iso: string | null | undefined): boolean => {
    if (!rangeStartIso) return true;
    if (!iso) return false;
    return iso >= rangeStartIso;
  };

  // Per-user operating expense tracker
  const userExpenseMap = new Map<
    string,
    {
      ai_calls: number;
      input_tokens: number;
      output_tokens: number;
      ai_cost_inr: number;
      whatsapp_delivered: number;
      whatsapp_cost_inr: number;
    }
  >();
  const ensureUserExp = (uid: string) => {
    let entry = userExpenseMap.get(uid);
    if (!entry) {
      entry = {
        ai_calls: 0,
        input_tokens: 0,
        output_tokens: 0,
        ai_cost_inr: 0,
        whatsapp_delivered: 0,
        whatsapp_cost_inr: 0,
      };
      userExpenseMap.set(uid, entry);
    }
    return entry;
  };

  // Delivery status breakdown, 14-day trend & WhatsApp real cost
  // Meta Cloud API India: Free (₹0) inside open 24h customer service window; ₹0.1357 (₹0.115 + 18% GST) per delivered Utility template
  const deliveryStatusCounts = new Map<string, number>();
  let deliveriesSuccess = 0;
  let rangeWhatsappDelivered = 0;
  let rangeWhatsappPaidTemplates = 0;
  let rangeWhatsappFreeAlerts = 0;

  for (const row of deliveriesRecentRes.data || []) {
    const status = String(row.status || "unknown").toLowerCase();
    deliveryStatusCounts.set(status, (deliveryStatusCounts.get(status) || 0) + 1);
    const isDelivered = status === "delivered" || status === "accepted" || status === "sent";
    if (isDelivered) deliveriesSuccess += 1;

    const payloadRec = (row.payload && typeof row.payload === "object" ? row.payload : {}) as Record<string, unknown>;
    const isPaidTemplate =
      payloadRec.delivery_mode === "utility_template" || payloadRec.isWindowClosed === true;
    const msgCostInr = isDelivered && isPaidTemplate ? WHATSAPP_INDIA_COST_INR_PER_MSG : 0;

    const ts = row.delivered_at || row.accepted_at || row.updated_at;
    const key = typeof ts === "string" ? ts.slice(0, 10) : "";
    const idx = dayIndex.get(key);
    if (idx !== undefined) {
      dailyActivity[idx].deliveries += 1;
      if (msgCostInr > 0) {
        dailyActivity[idx].wa_cost_inr = Number((dailyActivity[idx].wa_cost_inr + msgCostInr).toFixed(3));
      }
    }

    if (isDelivered && inExpenseRange(ts)) {
      rangeWhatsappDelivered += 1;
      if (isPaidTemplate) {
        rangeWhatsappPaidTemplates += 1;
      } else {
        rangeWhatsappFreeAlerts += 1;
      }
      if (row.user_id) {
        const uExp = ensureUserExp(row.user_id);
        uExp.whatsapp_delivered += 1;
        uExp.whatsapp_cost_inr += msgCostInr;
      }
    }
  }

  const sampledDeliveries = (deliveriesRecentRes.data || []).length;
  const deliverySuccessRate = sampledDeliveries > 0
    ? Math.round((deliveriesSuccess / sampledDeliveries) * 1000) / 10
    : 0;

  // AI category, importance, model & real model-aware token/cost breakdown
  const categoryCounts = new Map<string, number>();
  const importanceCounts = new Map<string, number>();
  const modelStats = new Map<string, { model: string; invokes: number; input_tokens: number; output_tokens: number; cost_usd: number; cost_inr: number }>();
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let estimatedCostUsd = 0;
  let estimatedCostInr = 0;

  let rangeAiCalls = 0;
  let rangeInputTokens = 0;
  let rangeOutputTokens = 0;
  let rangeAiCostUsd = 0;
  let rangeAiCostInr = 0;

  for (const row of aiResultsRes.data || []) {
    const cat = String(row.category || "uncategorized").toLowerCase();
    const imp = String(row.importance || "normal").toLowerCase();
    const model = String(row.model || "unknown");
    const inTok = Number(row.input_tokens || 0);
    const outTok = Number(row.output_tokens || 0);
    const { costUsd, costInr } = calculateTokenCost(inTok, outTok, model, liveUsdToInr);

    categoryCounts.set(cat, (categoryCounts.get(cat) || 0) + 1);
    importanceCounts.set(imp, (importanceCounts.get(imp) || 0) + 1);
    totalInputTokens += inTok;
    totalOutputTokens += outTok;
    estimatedCostUsd += costUsd;
    estimatedCostInr += costInr;

    const prev = modelStats.get(model) || { model, invokes: 0, input_tokens: 0, output_tokens: 0, cost_usd: 0, cost_inr: 0 };
    prev.invokes += 1;
    prev.input_tokens += inTok;
    prev.output_tokens += outTok;
    prev.cost_usd += costUsd;
    prev.cost_inr += costInr;
    modelStats.set(model, prev);

    const key = typeof row.triaged_at === "string" ? row.triaged_at.slice(0, 10) : "";
    const idx = dayIndex.get(key);
    if (idx !== undefined) {
      dailyActivity[idx].ai_cost_inr = Number((dailyActivity[idx].ai_cost_inr + costInr).toFixed(4));
    }

    if (inExpenseRange(row.triaged_at)) {
      rangeAiCalls += 1;
      rangeInputTokens += inTok;
      rangeOutputTokens += outTok;
      rangeAiCostUsd += costUsd;
      rangeAiCostInr += costInr;

      const ownerId = row.message_id ? ownerByMessageId.get(row.message_id) : null;
      if (ownerId) {
        const uExp = ensureUserExp(ownerId);
        uExp.ai_calls += 1;
        uExp.input_tokens += inTok;
        uExp.output_tokens += outTok;
        uExp.ai_cost_inr += costInr;
      }
    }
  }

  // Error layer breakdown, top error codes & 14-day error trend
  const layerCounts = new Map<string, { layer: string; errors: number; warnings: number; info: number }>();
  const codeCounts = new Map<string, { code: string; layer: string; severity: string; count: number }>();

  for (const row of errorsRecentRes.data || []) {
    const layer = String(row.layer || "system").toLowerCase();
    const sev = String(row.severity || "info").toLowerCase();
    const code = String(row.error_code || "UNKNOWN");

    const lEntry = layerCounts.get(layer) || { layer, errors: 0, warnings: 0, info: 0 };
    if (sev === "error" || sev === "critical") lEntry.errors += 1;
    else if (sev === "warning") lEntry.warnings += 1;
    else lEntry.info += 1;
    layerCounts.set(layer, lEntry);

    const cKey = `${code}::${layer}`;
    const cEntry = codeCounts.get(cKey) || { code, layer, severity: sev, count: 0 };
    cEntry.count += 1;
    codeCounts.set(cKey, cEntry);

    const key = typeof row.occurred_at === "string" ? row.occurred_at.slice(0, 10) : "";
    const idx = dayIndex.get(key);
    if (idx !== undefined && (sev === "error" || sev === "critical")) {
      dailyActivity[idx].errors += 1;
    }
  }

  // Visitor device breakdown
  const deviceCounts = new Map<string, number>();
  for (const v of recentVisitorsRes.data || []) {
    const dev = String(v.device_type || "unknown").toLowerCase();
    deviceCounts.set(dev, (deviceCounts.get(dev) || 0) + 1);
  }

  // Connected mailboxes health mapping
  const mailboxes = (mailboxesRes.data || []).map((m) => ({
    ...m,
    user_email: m.user_id ? emailByUserId.get(m.user_id) || m.user_id : "Unknown",
  }));
  const healthyMailboxes = mailboxes.filter(
    (m) => String(m.connection_status || "").toLowerCase() === "connected" || String(m.connection_status || "").toLowerCase() === "active",
  ).length;

  // Build per-user operating cost & utilization rows
  const rangeWhatsappCostInr = Number((rangeWhatsappPaidTemplates * WHATSAPP_INDIA_COST_INR_PER_MSG).toFixed(2));
  const totalRangeVariableCostInr = Number((rangeAiCostInr + rangeWhatsappCostInr).toFixed(2));
  const processedCountForUnitCost = Math.max(rangeAiCalls, rangeWhatsappDelivered);
  const costPerEmailInr =
    processedCountForUnitCost > 0
      ? Number((totalRangeVariableCostInr / processedCountForUnitCost).toFixed(3))
      : 0;
  const avgAiCostPerCallInr =
    rangeAiCalls > 0 ? Number((rangeAiCostInr / rangeAiCalls).toFixed(3)) : 0.03;
  const avgWaCostPerAlertInr =
    rangeWhatsappDelivered > 0 ? Number((rangeWhatsappCostInr / rangeWhatsappDelivered).toFixed(3)) : 0;

  const perUserCosts = profiles.map((p) => {
    const sub = subByUserId.get(p.user_id);
    const exp = userExpenseMap.get(p.user_id) || {
      ai_calls: 0,
      input_tokens: 0,
      output_tokens: 0,
      ai_cost_inr: 0,
      whatsapp_delivered: 0,
      whatsapp_cost_inr: 0,
    };
    const emailLimit = Number(sub?.ai_credits_allocated ?? 150);
    const emailsUsed = Number(sub?.ai_credits_used ?? 0);
    const utilizationPct = emailLimit > 0 ? Math.min(100, Math.round((emailsUsed / emailLimit) * 100)) : 0;
    const totalUserCost = Number((exp.ai_cost_inr + exp.whatsapp_cost_inr).toFixed(2));
    return {
      user_id: p.user_id,
      email: p.email,
      full_name: p.full_name,
      role: p.role,
      plan_code: sub?.plan_code || "free_trial_7d",
      plan_status: sub?.status || "active",
      emails_used: emailsUsed,
      email_limit: emailLimit,
      utilization_pct: utilizationPct,
      ai_calls: exp.ai_calls,
      input_tokens: exp.input_tokens,
      output_tokens: exp.output_tokens,
      ai_cost_inr: Number(exp.ai_cost_inr.toFixed(3)),
      whatsapp_delivered: exp.whatsapp_delivered,
      whatsapp_cost_inr: Number(exp.whatsapp_cost_inr.toFixed(2)),
      total_cost_inr: totalUserCost,
    };
  }).sort((a, b) => b.total_cost_inr - a.total_cost_inr);

  // Aggregate real Mini App "Notify Me" demand votes from user_settings.notification_preferences
  const MINI_APP_LABELS: Record<string, string> = {
    bill_radar: "Bill & Subscription Radar",
    travel_delivery: "Travel & Delivery Tracker",
    otp_vault: "OTP Quick-Vault",
    lead_followup: "Client Follow-Up Radar",
    reply_drafts: "One-Tap Reply Drafts",
  };
  const miniAppCounts = new Map<string, number>(
    Object.keys(MINI_APP_LABELS).map((id) => [id, 0]),
  );
  let miniAppVoters = 0;
  for (const row of userSettingsRes.data || []) {
    const prefs = (row.notification_preferences || {}) as Record<string, unknown>;
    const interests = Array.isArray(prefs.mini_app_interests)
      ? prefs.mini_app_interests.filter((x): x is string => typeof x === "string")
      : [];
    if (interests.length > 0) miniAppVoters += 1;
    for (const id of new Set(interests)) {
      miniAppCounts.set(id, (miniAppCounts.get(id) || 0) + 1);
    }
  }
  const totalMiniAppVotes = Array.from(miniAppCounts.values()).reduce((sum, n) => sum + n, 0);
  const mini_app_votes = Array.from(miniAppCounts.entries())
    .map(([id, votes]) => ({
      id,
      label: MINI_APP_LABELS[id] || id,
      votes,
      pct: totalMiniAppVotes > 0 ? Math.round((votes / totalMiniAppVotes) * 100) : 0,
    }))
    .sort((a, b) => b.votes - a.votes);

  return NextResponse.json({
    me: session.profile,
    generated_at: now.toISOString(),
    stats: {
      total_users: profiles.length,
      active_trials: activeTrials,
      total_visitors: visitorsTotalRes.count ?? 0,
      visitors_24h: visitors24hRes.count ?? 0,
      total_ai_credits_used: totalAiCreditsUsed,
      total_ai_credits_allocated: totalAiCreditsAllocated,
      total_whatsapp_sent: totalWhatsappSent,
      total_errors: errorsCountRes.count ?? 0,
      warnings_count: warningsCountRes.count ?? 0,
      total_emails: emailsTotalRes.count ?? 0,
      emails_24h: emails24hRes.count ?? 0,
      total_deliveries: deliveriesTotalRes.count ?? 0,
      deliveries_success: deliveriesSuccess,
      delivery_success_rate: deliverySuccessRate,
      total_ai_triaged: (aiResultsRes.data || []).length,
      total_summaries: summariesCountRes.count ?? 0,
      total_input_tokens: totalInputTokens,
      total_output_tokens: totalOutputTokens,
      estimated_cost_usd: Number(estimatedCostUsd.toFixed(4)),
      estimated_cost_inr: Number(estimatedCostInr.toFixed(2)),
      connected_mailboxes: mailboxes.length,
      healthy_mailboxes: healthyMailboxes,
    },
    expenses: {
      range: expenseRange,
      usd_to_inr: liveUsdToInr,
      usd_to_inr_source: fxInfo.source,
      whatsapp_rate_inr: Number(WHATSAPP_INDIA_COST_INR_PER_MSG.toFixed(3)),
      whatsapp_marketing_rate_inr: Number(WHATSAPP_INDIA_MARKETING_INR.toFixed(3)),
      ai_calls: rangeAiCalls,
      input_tokens: rangeInputTokens,
      output_tokens: rangeOutputTokens,
      ai_cost_usd: Number(rangeAiCostUsd.toFixed(4)),
      ai_cost_inr: Number(rangeAiCostInr.toFixed(2)),
      ai_cost_per_call_inr: avgAiCostPerCallInr,
      whatsapp_delivered: rangeWhatsappDelivered,
      whatsapp_paid_templates: rangeWhatsappPaidTemplates,
      whatsapp_free_alerts: rangeWhatsappFreeAlerts,
      whatsapp_cost_inr: rangeWhatsappCostInr,
      wa_cost_per_alert_inr: avgWaCostPerAlertInr,
      total_variable_cost_inr: totalRangeVariableCostInr,
      cost_per_email_inr: costPerEmailInr,
      per_user_costs: perUserCosts,
    },
    analytics: {
      daily_activity: dailyActivity,
      delivery_status: Array.from(deliveryStatusCounts.entries())
        .map(([status, count]) => ({ status, count }))
        .sort((a, b) => b.count - a.count),
      ai_categories: Array.from(categoryCounts.entries())
        .map(([category, count]) => ({ category, count }))
        .sort((a, b) => b.count - a.count),
      ai_importance: Array.from(importanceCounts.entries())
        .map(([importance, count]) => ({ importance, count }))
        .sort((a, b) => b.count - a.count),
      ai_models: Array.from(modelStats.values())
        .map((m) => ({
          ...m,
          cost_usd: Number(m.cost_usd.toFixed(4)),
          cost_inr: Number(m.cost_inr.toFixed(2)),
        }))
        .sort((a, b) => b.invokes - a.invokes),
      error_layers: Array.from(layerCounts.values()).sort((a, b) => (b.errors + b.warnings) - (a.errors + a.warnings)),
      top_error_codes: Array.from(codeCounts.values()).sort((a, b) => b.count - a.count).slice(0, 8),
      visitor_devices: Array.from(deviceCounts.entries())
        .map(([device, count]) => ({ device, count }))
        .sort((a, b) => b.count - a.count),
    },
    mailboxes,
    recent_activities: (() => {
      const profileById = new Map(profiles.map((p) => [p.user_id, p]));
      const items: Array<{
        id: string;
        kind: "new_user" | "sign_in" | "mailbox_connected" | "trial_exhausted" | "feedback";
        title: string;
        detail: string;
        user_id: string | null;
        user_name: string;
        user_email: string;
        meta_badge?: string;
        occurred_at: string;
      }> = [];

      // 1. New user creations (account onboarding)
      for (const p of profiles) {
        if (!p.created_at) continue;
        const name = (p.full_name || "").trim() || p.email.split("@")[0];
        items.push({
          id: `new_user_${p.user_id}`,
          kind: "new_user",
          title: `New user joined: ${name}`,
          detail: `Account created with ${p.email}`,
          user_id: p.user_id,
          user_name: name,
          user_email: p.email,
          meta_badge: p.role === "super_admin" ? "Super Admin" : p.role === "admin" ? "Admin" : "New Account",
          occurred_at: p.created_at,
        });
      }

      // 2. Recent sign-ins & feedback from audit_logs
      for (const log of auditRes.data || []) {
        const meta = (log.metadata && typeof log.metadata === "object" ? log.metadata : {}) as Record<string, unknown>;
        if (log.action === "USER_SIGNED_IN" || log.action === "USER_ONBOARDED") {
          const prof = log.actor_id ? profileById.get(log.actor_id) : undefined;
          const email = log.actor_email || prof?.email || "Unknown";
          const name =
            (typeof meta.full_name === "string" && meta.full_name) ||
            prof?.full_name ||
            email.split("@")[0];
          items.push({
            id: `audit_${log.id}`,
            kind: log.action === "USER_ONBOARDED" ? "new_user" : "sign_in",
            title:
              log.action === "USER_ONBOARDED"
                ? `Onboarding confirmed: ${name}`
                : `User signed in: ${name}`,
            detail: `${email}${typeof meta.method === "string" ? ` · via ${meta.method.toUpperCase()}` : ""}`,
            user_id: log.actor_id || null,
            user_name: name,
            user_email: email,
            meta_badge: log.action === "USER_ONBOARDED" ? "Onboarded" : "Sign-In",
            occurred_at: log.created_at,
          });
        } else if (log.action === "TRIAL_EXTENSION_REQUESTED") {
          const prof = log.actor_id ? profileById.get(log.actor_id) : undefined;
          const email = log.actor_email || prof?.email || "User";
          const name =
            (typeof meta.full_name === "string" && meta.full_name) ||
            prof?.full_name ||
            email.split("@")[0];
          const rating = typeof meta.rating === "number" ? meta.rating : null;
          const note = typeof meta.note === "string" ? meta.note : "";
          const tags = Array.isArray(meta.tags) ? meta.tags.filter((t): t is string => typeof t === "string") : [];
          const summary = [tags.join(", "), note].filter(Boolean).join(" — ");
          items.push({
            id: `ext_${log.id}`,
            kind: "trial_exhausted",
            title: `+7d Beta Trial Requested: ${name}`,
            detail: `${email}${summary ? ` · ${summary.slice(0, 140)}` : ""}`,
            user_id: log.actor_id || null,
            user_name: name,
            user_email: email,
            meta_badge: rating ? `+7d Request · ★${rating}/5` : "+7d Request",
            occurred_at: log.created_at,
          });
        } else if (log.action === "LANDING_FEEDBACK_SUBMITTED") {
          const email = log.actor_email || "Visitor";
          const rating = typeof meta.rating === "number" ? meta.rating : null;
          const msg = typeof meta.message === "string" ? meta.message : "";
          items.push({
            id: `fb_${log.id}`,
            kind: "feedback",
            title: `Feedback submitted by ${email}`,
            detail: msg ? msg.slice(0, 140) : "Submitted website feedback",
            user_id: log.actor_id || null,
            user_name: email.split("@")[0],
            user_email: email,
            meta_badge: rating ? `★ ${rating}/5` : "Feedback",
            occurred_at: log.created_at,
          });
        }
      }

      // 3. Connected mailboxes (who connected what mailbox and when)
      for (const acc of mailboxesRes.data || []) {
        const prof = profileById.get(acc.user_id);
        const ownerEmail = prof?.email || acc.email_address;
        const ownerName = (prof?.full_name || "").trim() || ownerEmail.split("@")[0];
        const providerLabel = resolve_account_provider_label({
          provider: acc.provider,
          granted_scopes: (acc as { granted_scopes?: string[] | null }).granted_scopes,
          email_address: acc.email_address,
        });
        items.push({
          id: `mb_${acc.id}`,
          kind: "mailbox_connected",
          title: `Mailbox connected: ${acc.email_address}`,
          detail: `Connected by ${ownerName} (${ownerEmail}) · ${providerLabel}`,
          user_id: acc.user_id,
          user_name: ownerName,
          user_email: ownerEmail,
          meta_badge: providerLabel,
          occurred_at: acc.created_at,
        });
      }

      // 4. Users who exhausted their 7-day free trial (100% quota used or expired)
      for (const sub of subs) {
        const prof = profileById.get(sub.user_id);
        if (!prof) continue;
        const used = Number(sub.ai_credits_used || 0);
        const alloc = Number(sub.ai_credits_allocated || 150);
        const quotaExhausted = alloc > 0 && used >= alloc;
        const timeExpired = Boolean(sub.expires_at && Date.parse(sub.expires_at) <= nowMs);
        const stopped = sub.status !== "active";
        if (!quotaExhausted && !timeExpired && !stopped) continue;
        const name = (prof.full_name || "").trim() || prof.email.split("@")[0];
        const reasonText = quotaExhausted
          ? `Used ${used} / ${alloc} emails (100% quota depleted)`
          : timeExpired
            ? `7-day trial ended on ${new Date(sub.expires_at).toLocaleDateString()}`
            : `Trial status: ${sub.status}`;
        items.push({
          id: `trial_${sub.user_id}`,
          kind: "trial_exhausted",
          title: `Free trial exhausted: ${name}`,
          detail: `${prof.email} · ${reasonText}`,
          user_id: sub.user_id,
          user_name: name,
          user_email: prof.email,
          meta_badge: quotaExhausted ? `${used}/${alloc} Used` : "Trial Ended",
          occurred_at:
            (sub as { updated_at?: string }).updated_at ||
            sub.expires_at ||
            now.toISOString(),
        });
      }

      return items
        .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at))
        .slice(0, 60);
    })(),
    mini_app_votes,
    mini_app_voters: miniAppVoters,
    recent_visitors: recentVisitorsRes.data || [],
    notices: noticesRes.data || [],
    plans: plansRes.data || [],
    audit_logs: auditRes.data || [],
    change_logs: changelogsRes.data || [],
    company: companyRes.data || null,
    unlimited_template_delivery: unlimitedTemplateDelivery,
    resend_configured: Boolean(process.env.RESEND_API_KEY),
    smtp_configured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS),
    anthropic_configured: Boolean(process.env.BEDROCK_API_KEY || process.env.ANTHROPIC_API_KEY),
    bedrock_configured: Boolean(process.env.BEDROCK_API_KEY),
    ai_model: process.env.BEDROCK_API_KEY
      ? (process.env.BEDROCK_MODEL || "claude-haiku-5-5")
      : process.env.ANTHROPIC_API_KEY
      ? (process.env.ANTHROPIC_MODEL || "claude-haiku-4-5-20251001")
      : "heuristic",
  });
}
