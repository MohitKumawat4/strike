/* GET /api/admin/overview — 100% Real DB Metrics, Visitors, Audit/Change Logs & Configs */
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/database/supabase/server";
import { require_admin_session } from "@/modules/admin/admin-auth.service";

export async function GET() {
  const session = await require_admin_session("admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  const db = createSupabaseAdminClient();
  const since24h = new Date(Date.now() - 86_400_000).toISOString();

  const [
    usersCountRes,
    subsRes,
    visitorsTotalRes,
    visitors24hRes,
    recentVisitorsRes,
    errorsCountRes,
    noticesRes,
    plansRes,
    auditRes,
    changelogsRes,
    companyRes,
  ] = await Promise.all([
    db.from("user_profiles").select("user_id", { count: "exact", head: true }),
    db.from("user_subscriptions").select("status, ai_credits_used, whatsapp_alerts_used"),
    db.from("site_visitors").select("id", { count: "exact", head: true }),
    db.from("site_visitors").select("id", { count: "exact", head: true }).gte("visited_at", since24h),
    db.from("site_visitors").select("*").order("visited_at", { ascending: false }).limit(25),
    db.from("error_logs").select("id", { count: "exact", head: true }).in("severity", ["error", "critical"]),
    db.from("site_notices").select("*").order("created_at", { ascending: false }).limit(20),
    db.from("plan_configs").select("*").order("duration_days", { ascending: true }),
    db.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(40),
    db.from("change_logs").select("*").order("published_at", { ascending: false }).limit(25),
    db.from("company_settings").select("*").eq("id", "default").maybeSingle(),
  ]);

  const subs = subsRes.data || [];
  const activeTrials = subs.filter((s) => s.status === "active").length;
  const totalAiCreditsUsed = subs.reduce((acc, s) => acc + Number(s.ai_credits_used || 0), 0);
  const totalWhatsappSent = subs.reduce((acc, s) => acc + Number(s.whatsapp_alerts_used || 0), 0);

  return NextResponse.json({
    me: session.profile,
    stats: {
      total_users: usersCountRes.count ?? 0,
      active_trials: activeTrials,
      total_visitors: visitorsTotalRes.count ?? 0,
      visitors_24h: visitors24hRes.count ?? 0,
      total_ai_credits_used: totalAiCreditsUsed,
      total_whatsapp_sent: totalWhatsappSent,
      total_errors: errorsCountRes.count ?? 0,
    },
    recent_visitors: recentVisitorsRes.data || [],
    notices: noticesRes.data || [],
    plans: plansRes.data || [],
    audit_logs: auditRes.data || [],
    change_logs: changelogsRes.data || [],
    company: companyRes.data || null,
    resend_configured: Boolean(process.env.RESEND_API_KEY),
  });
}
