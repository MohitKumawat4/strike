/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — 7-Day Free Trial, AI Credit Ledger & WhatsApp Allowance Service
 *
 * Enforces dynamic plan limits from `plan_configs` / `user_subscriptions`,
 * writes immutable records to `ai_credit_ledger`, and sends plain-English
 * App Inbox reminders (`user_notifications`) at 80% / 100% usage & trial end.
 * ═══════════════════════════════════════════════════════════════════════════ */

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  calculate_usage_snapshot,
  DEFAULT_FREE_TRIAL_CONFIG,
  type UsageSnapshot,
} from "@/shared/credits";
import type { UserSubscription } from "@/shared/types";

export interface QuotaCheckResult {
  allowed: boolean;
  reason?: "trial_expired" | "credits_exhausted" | "daily_cap_reached" | "whatsapp_limit_reached";
  subscription: UserSubscription | null;
  usage: UsageSnapshot | null;
}

/**
 * Inserts an App Inbox notification once per title (optionally scoped to the active
 * trial session via `since_iso` so a brand-new 7-day trial gets fresh reminders).
 * Returns `true` only when a brand-new notification was created (used to gate one-time WhatsApp alerts).
 */
async function emit_milestone_notification_once(
  db: SupabaseClient,
  user_id: string,
  title: string,
  body: string,
  since_iso?: string,
): Promise<boolean> {
  try {
    let existingQuery = db
      .from("user_notifications")
      .select("id")
      .eq("user_id", user_id)
      .eq("title", title);

    if (since_iso) {
      existingQuery = existingQuery.gte("created_at", since_iso);
    }

    const { data: existing } = await existingQuery.limit(1).maybeSingle();

    if (existing) return false;

    const { error } = await db.from("user_notifications").insert({
      user_id,
      type: "plan",
      title,
      body,
    });
    return !error;
  } catch {
    // Non-fatal if V2 notifications table is not yet migrated
    return false;
  }
}

/** Sends a one-time plain-English WhatsApp notice for trial/quota milestones. */
async function send_milestone_whatsapp_notice(
  db: SupabaseClient,
  user_id: string,
  body: string,
): Promise<void> {
  try {
    const { send_strike_lifecycle_whatsapp } = await import("@/modules/whatsapp/whatsapp");
    await send_strike_lifecycle_whatsapp(db, user_id, body);
  } catch (err) {
    // Non-fatal: dashboard App Inbox already has the notice
    console.warn("Milestone WhatsApp notice skipped:", err);
  }
}

/**
 * Fetches the user's active subscription, or returns a fallback snapshot if the
 * V2 migration has not yet been applied to the database.
 */
export async function get_user_subscription(
  db: SupabaseClient,
  user_id: string,
): Promise<{ subscription: UserSubscription | null; usage: UsageSnapshot | null }> {
  try {
    const { data, error } = await db
      .from("user_subscriptions")
      .select("*")
      .eq("user_id", user_id)
      .maybeSingle();

    if (error || !data) {
      return { subscription: null, usage: null };
    }

    const subscription = data as UserSubscription;
    const usage = calculate_usage_snapshot(subscription);

    // Emit one-time plain-English App Inbox + WhatsApp reminders for Day 5 (2 days left),
    // Day 7 (last day), and Trial Expired (scoped to current trial session starts_at).
    if (usage.is_trial_expired) {
      const created = await emit_milestone_notification_once(
        db,
        user_id,
        "Your 7-Day Free Trial has ended",
        "Your 7-day free trial has ended and automated email summaries are now paused. Your connected mailboxes remain safe.",
        subscription.starts_at,
      );
      if (created) {
        await send_milestone_whatsapp_notice(
          db,
          user_id,
          [
            "🛑 *Strike Intelligence — Free Trial Ended*",
            "",
            "You have completed your 7-day free trial and automated email summaries are now paused.",
            "",
            "Your connected mailboxes remain safe. Monthly plans are coming soon!",
          ].join("\n"),
        );
      }
    } else if (usage.days_remaining === 1) {
      const created = await emit_milestone_notification_once(
        db,
        user_id,
        "Last day of your 7-Day Free Trial",
        `Today is the final day of your 7-day free trial. You have ${usage.ai_credits_remaining} processed emails remaining.`,
        subscription.starts_at,
      );
      if (created) {
        await send_milestone_whatsapp_notice(
          db,
          user_id,
          [
            "⏰ *Strike Intelligence — Last Day of Your Free Trial*",
            "",
            `Today is the last day of your 7-day free trial (*${usage.ai_credits_remaining}* of *${subscription.ai_credits_allocated}* emails remaining).`,
          ].join("\n"),
        );
      }
    } else if (usage.days_remaining === 2) {
      const created = await emit_milestone_notification_once(
        db,
        user_id,
        "Only 2 days remaining in your 7-Day Free Trial",
        `You have 2 days and ${usage.ai_credits_remaining} processed emails remaining in your 7-day free trial.`,
        subscription.starts_at,
      );
      if (created) {
        await send_milestone_whatsapp_notice(
          db,
          user_id,
          [
            "⏳ *Strike Intelligence — 2 Days Remaining in Your Free Trial*",
            "",
            `Only *2 days* are remaining in your 7-day free trial (*${usage.ai_credits_remaining}* of *${subscription.ai_credits_allocated}* emails left).`,
          ].join("\n"),
        );
      }
    }

    return { subscription, usage };
  } catch {
    return { subscription: null, usage: null };
  }
}

/**
 * Background sweep called by /api/cron/worker to ensure Day-5, Day-7, and Trial-Ended
 * WhatsApp + App Inbox notices fire even if the user hasn't opened the dashboard today.
 */
export async function check_trial_milestones_for_active_users(
  db: SupabaseClient,
): Promise<{ checked: number }> {
  try {
    const { data: subs } = await db
      .from("user_subscriptions")
      .select("user_id")
      .eq("status", "active")
      .limit(200);

    for (const row of subs || []) {
      if (row.user_id) {
        await get_user_subscription(db, row.user_id);
      }
    }
    return { checked: subs?.length || 0 };
  } catch {
    return { checked: 0 };
  }
}

/** Checks whether the user can spend 1 AI credit (respecting trial, total cap, and daily cap). */
export async function check_ai_quota(
  db: SupabaseClient,
  user_id: string,
): Promise<QuotaCheckResult> {
  const { subscription, usage } = await get_user_subscription(db, user_id);
  // Graceful fallback if V2 tables are not provisioned yet in an offline test
  if (!subscription || !usage) {
    return { allowed: true, subscription: null, usage: null };
  }

  if (usage.is_trial_expired) {
    return { allowed: false, reason: "trial_expired", subscription, usage };
  }
  if (usage.ai_credits_remaining <= 0) {
    return { allowed: false, reason: "credits_exhausted", subscription, usage };
  }

  // Enforce daily anti-abuse cap from plan_configs
  try {
    const { data: plan } = await db
      .from("plan_configs")
      .select("daily_ai_cap")
      .eq("code", subscription.plan_code)
      .maybeSingle();

    const dailyCap = Number(plan?.daily_ai_cap ?? DEFAULT_FREE_TRIAL_CONFIG.daily_ai_cap);
    const since24h = new Date(Date.now() - 86_400_000).toISOString();
    const { count } = await db
      .from("ai_credit_ledger")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user_id)
      .lt("delta", 0)
      .gte("created_at", since24h);

    if (typeof count === "number" && count >= dailyCap) {
      return { allowed: false, reason: "daily_cap_reached", subscription, usage };
    }
  } catch {
    // Non-fatal
  }

  return { allowed: true, subscription, usage };
}

/** Deducts 1 AI credit, writes to `ai_credit_ledger`, and triggers 80%/100% App Inbox alerts. */
export async function consume_ai_credit(
  db: SupabaseClient,
  user_id: string,
  message_id: string | null,
  reason = "Smart Summary",
): Promise<void> {
  try {
    const { subscription } = await get_user_subscription(db, user_id);
    if (!subscription) return;

    const nextUsed = subscription.ai_credits_used + 1;
    const balanceAfter = Math.max(0, subscription.ai_credits_allocated - nextUsed);

    await db
      .from("user_subscriptions")
      .update({ ai_credits_used: nextUsed, updated_at: new Date().toISOString() })
      .eq("id", subscription.id);

    await db.from("ai_credit_ledger").insert({
      user_id,
      message_id,
      delta: -1,
      reason,
      balance_after: balanceAfter,
    });

    const pct =
      subscription.ai_credits_allocated > 0
        ? Math.round((nextUsed / subscription.ai_credits_allocated) * 100)
        : 100;

    if (balanceAfter === 0) {
      const created = await emit_milestone_notification_once(
        db,
        user_id,
        `Free trial email limit reached (${subscription.ai_credits_allocated} / ${subscription.ai_credits_allocated})`,
        `You have utilized 100% of your ${subscription.ai_credits_allocated}-email free trial quota. Your connected inboxes remain safe, and automated summaries & WhatsApp alerts are paused.`,
        subscription.starts_at,
      );
      if (created) {
        await send_milestone_whatsapp_notice(
          db,
          user_id,
          [
            `🛑 *Strike Intelligence — 100% Trial Quota Depleted*`,
            "",
            `You have utilized *100%* of your free trial quota (*${subscription.ai_credits_allocated} / ${subscription.ai_credits_allocated}* emails). Your trial summaries are now paused.`,
            "",
            "Your connected mailboxes remain safe — monthly plans and top-ups are coming soon!",
          ].join("\n"),
        );
        // Alert owner & record audit event so trial exhaustion surfaces immediately in Admin Activity Bell
        try {
          const { data: userProf } = await db
            .from("user_profiles")
            .select("email, full_name")
            .eq("user_id", user_id)
            .maybeSingle();
          const { notify_owner_activity_via_smtp, record_audit_log } = await import(
            "@/modules/admin/admin-auth.service"
          );
          const ownerEmail = userProf?.email || user_id;
          await record_audit_log({
            actor_id: user_id,
            actor_email: ownerEmail,
            actor_role: "user",
            action: "TRIAL_EXHAUSTED",
            target_type: "user_subscription",
            target_id: user_id,
            metadata: {
              ai_credits_used: nextUsed,
              ai_credits_allocated: subscription.ai_credits_allocated,
            },
          });
          await notify_owner_activity_via_smtp({
            event_type: "trial_exhausted",
            user_email: ownerEmail,
            user_name: userProf?.full_name || null,
            headline: `Free trial exhausted: ${ownerEmail}`,
            details: [
              { label: "Emails Used", value: `${nextUsed} / ${subscription.ai_credits_allocated} (100%)` },
              { label: "Action", value: "Grant +7d trial from Admin Users tab if requested" },
            ],
          });
        } catch {
          // Non-fatal
        }
      }
    } else if (pct >= 80) {
      const created = await emit_milestone_notification_once(
        db,
        user_id,
        `80% of your free trial quota used (${balanceAfter} emails left)`,
        `You have utilized 80% of your free trial quota (${nextUsed} of ${subscription.ai_credits_allocated} emails used). Spam and promotional emails are filtered free and never count toward your limit.`,
        subscription.starts_at,
      );
      if (created) {
        await send_milestone_whatsapp_notice(
          db,
          user_id,
          [
            `📊 *Strike Intelligence — 80% Free Trial Quota Used*`,
            "",
            `You have utilized *80%* of your free trial quota (*${nextUsed} / ${subscription.ai_credits_allocated}* emails used — *${balanceAfter}* remaining).`,
            "",
            "Spam and promotional emails are skipped for free and never count toward your limit.",
          ].join("\n"),
        );
      }
    }
  } catch {
    // Non-fatal so email pipeline never fails if ledger write is unavailable
  }
}

/** Resolves the user's dynamic max_mailboxes limit from plan_configs (fallback 3). */
export async function get_user_max_mailboxes(
  db: SupabaseClient,
  user_id: string,
): Promise<number> {
  try {
    const { data: sub } = await db
      .from("user_subscriptions")
      .select("plan_code")
      .eq("user_id", user_id)
      .maybeSingle();

    const plan_code = sub?.plan_code || DEFAULT_FREE_TRIAL_CONFIG.code;
    const { data: plan } = await db
      .from("plan_configs")
      .select("max_mailboxes")
      .eq("code", plan_code)
      .maybeSingle();

    const parsed = Number(plan?.max_mailboxes);
    return Number.isFinite(parsed) && parsed > 0
      ? parsed
      : DEFAULT_FREE_TRIAL_CONFIG.max_mailboxes;
  } catch {
    return DEFAULT_FREE_TRIAL_CONFIG.max_mailboxes;
  }
}

/** Checks whether the user has remaining WhatsApp alert allowance on their active plan. */
export async function check_whatsapp_quota(
  db: SupabaseClient,
  user_id: string,
): Promise<QuotaCheckResult> {
  const { subscription, usage } = await get_user_subscription(db, user_id);
  if (!subscription || !usage) {
    return { allowed: true, subscription: null, usage: null };
  }

  if (usage.is_trial_expired) {
    return { allowed: false, reason: "trial_expired", subscription, usage };
  }
  if (usage.whatsapp_alerts_remaining <= 0) {
    return { allowed: false, reason: "whatsapp_limit_reached", subscription, usage };
  }

  return { allowed: true, subscription, usage };
}

/** Records 1 dispatched WhatsApp alert and sends 80%/100% App Inbox reminders. */
export async function consume_whatsapp_alert(
  db: SupabaseClient,
  user_id: string,
): Promise<void> {
  try {
    const { subscription } = await get_user_subscription(db, user_id);
    if (!subscription) return;

    const nextUsed = subscription.whatsapp_alerts_used + 1;
    const remaining = Math.max(0, subscription.whatsapp_alerts_allocated - nextUsed);

    await db
      .from("user_subscriptions")
      .update({ whatsapp_alerts_used: nextUsed, updated_at: new Date().toISOString() })
      .eq("id", subscription.id);

    const pct =
      subscription.whatsapp_alerts_allocated > 0
        ? Math.round((nextUsed / subscription.whatsapp_alerts_allocated) * 100)
        : 100;

    if (remaining === 0) {
      await emit_milestone_notification_once(
        db,
        user_id,
        "WhatsApp alert limit reached",
        "You have used all WhatsApp alerts included in your 7-Day Free Trial. Your emails will continue syncing to your Strike inbox.",
      );
    } else if (pct >= 80) {
      await emit_milestone_notification_once(
        db,
        user_id,
        "80% of WhatsApp alerts used",
        `You have ${remaining} WhatsApp alerts remaining in your 7-Day Free Trial.`,
      );
    }
  } catch {
    // Non-fatal
  }
}
