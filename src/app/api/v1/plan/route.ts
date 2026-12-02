/* ═══════════════════════════════════════════════════════════════════════════
 * GET /api/v1/plan — Dual-Auth (Web Cookies + React Native Bearer JWT)
 *
 * Returns the user's current 7-day trial / plan status, AI credit usage,
 * WhatsApp alert usage, and recent credit history in plain English.
 * ═══════════════════════════════════════════════════════════════════════════ */

import { NextResponse } from "next/server";
import { authenticate_api_request } from "@/common/security/api-auth";
import { createSupabaseAdminClient } from "@/database/supabase/server";
import { get_user_subscription } from "@/modules/billing/credits.service";

export async function GET(request: Request) {
  const auth = await authenticate_api_request(request);
  if (!auth) {
    return NextResponse.json({ error: "Please sign in to view your plan." }, { status: 401 });
  }

  try {
    const db = createSupabaseAdminClient();
    const { subscription, usage } = await get_user_subscription(db, auth.user.id);

    const [ledgerRes, plansRes] = await Promise.all([
      db
        .from("ai_credit_ledger")
        .select("id, delta, reason, balance_after, created_at")
        .eq("user_id", auth.user.id)
        .order("created_at", { ascending: false })
        .limit(25),
      db
        .from("plan_configs")
        .select("code, name, billing_cycle, duration_days, ai_credit_limit, whatsapp_alert_limit, max_mailboxes, is_active, is_coming_soon, price_display")
        .order("duration_days", { ascending: true }),
    ]);

    return NextResponse.json({
      subscription,
      usage,
      ledger: ledgerRes.data || [],
      plans: plansRes.data || [],
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to load plan details right now." },
      { status: 500 },
    );
  }
}
