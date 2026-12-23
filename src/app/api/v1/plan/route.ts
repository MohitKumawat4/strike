/* ═══════════════════════════════════════════════════════════════════════════
 * GET /api/v1/plan — Dual-Auth (Web Cookies + React Native Bearer JWT)
 *
 * Returns ONLY user-safe subscription & 7-Day Free Trial email allowance
 * details (zero admin pricing internals, zero token costs, zero credit ledger).
 * ═══════════════════════════════════════════════════════════════════════════ */

import { NextResponse } from "next/server";
import { authenticate_api_request } from "@/common/security/api-auth";
import { createSupabaseAdminClient } from "@/database/supabase/server";
import { get_user_subscription } from "@/modules/billing/credits.service";
import { DEFAULT_FREE_TRIAL_CONFIG } from "@/shared/credits";

export async function GET(request: Request) {
  const auth = await authenticate_api_request(request);
  if (!auth) {
    return NextResponse.json({ error: "Please sign in to view your plan." }, { status: 401 });
  }

  try {
    const db = createSupabaseAdminClient();
    const { subscription, usage } = await get_user_subscription(db, auth.user.id);

    const { data: trialPlan } = await db
      .from("plan_configs")
      .select("name, duration_days, ai_credit_limit, max_mailboxes")
      .eq("code", subscription?.plan_code || "free_trial_7d")
      .maybeSingle();

    const emailsUsed = usage?.ai_credits_used ?? 0;
    const emailLimit = usage?.ai_credits_allocated ?? trialPlan?.ai_credit_limit ?? DEFAULT_FREE_TRIAL_CONFIG.ai_credit_limit;
    const emailsRemaining = Math.max(0, emailLimit - emailsUsed);
    const usagePercent = emailLimit > 0 ? Math.min(100, Math.round((emailsUsed / emailLimit) * 100)) : 100;

    return NextResponse.json({
      plan: {
        name: trialPlan?.name || "7-Day Free Trial",
        status: subscription?.status || "active",
        days_remaining: usage?.days_remaining ?? DEFAULT_FREE_TRIAL_CONFIG.duration_days,
        is_expired: usage?.is_trial_expired ?? false,
        expires_at: subscription?.expires_at ?? null,
        emails_used: emailsUsed,
        email_limit: emailLimit,
        emails_remaining: emailsRemaining,
        usage_percent: usagePercent,
        is_limit_reached: emailsRemaining <= 0,
        max_mailboxes: trialPlan?.max_mailboxes ?? 5,
      },
      // Legacy usage shape kept for any mobile/shared clients without exposing internal ledger
      usage,
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to load plan details right now." },
      { status: 500 },
    );
  }
}
