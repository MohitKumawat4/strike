/* ═══════════════════════════════════════════════════════════════════════════
 * GET & PATCH /api/v1/notifications — Client App Inbox (Web + React Native)
 *
 * Lists notifications sent by Strike (maintenance updates, trial/plan
 * reminders, offers) and allows marking one or all notifications as read.
 * ═══════════════════════════════════════════════════════════════════════════ */

import { NextResponse, after } from "next/server";
import { z } from "zod";
import { authenticate_api_request } from "@/common/security/api-auth";
import { createSupabaseAdminClient } from "@/database/supabase/server";
import {
  get_request_ip,
  notify_owner_activity_via_smtp,
  record_audit_log,
} from "@/modules/admin/admin-auth.service";

const markReadSchema = z.object({
  mark_all: z.boolean().optional(),
  ids: z.array(z.string().uuid()).max(100).optional(),
});

const authActivitySchema = z.object({
  event: z.enum(["sign_in", "sign_up", "trial_extension_request"]),
  method: z.enum(["password", "otp", "signup"]).optional().default("password"),
  email: z.string().email().max(160).optional(),
  rating: z.number().int().min(1).max(5).optional(),
  tags: z.array(z.string().trim().max(80)).max(6).optional().default([]),
  note: z.string().trim().max(1000).optional().default(""),
});

export async function GET(request: Request) {
  const auth = await authenticate_api_request(request);
  if (!auth) {
    return NextResponse.json({ error: "Please sign in to view notifications." }, { status: 401 });
  }

  try {
    const db = createSupabaseAdminClient();
    const { data, error } = await db
      .from("user_notifications")
      .select("id, user_id, type, title, body, is_read, read_at, created_at")
      .eq("user_id", auth.user.id)
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      return NextResponse.json({ items: [], unread_count: 0 });
    }

    const items = data || [];
    const unread_count = items.filter((n) => !n.is_read).length;

    return NextResponse.json({ items, unread_count });
  } catch {
    return NextResponse.json({ items: [], unread_count: 0 });
  }
}

export async function PATCH(request: Request) {
  const auth = await authenticate_api_request(request);
  if (!auth) {
    return NextResponse.json({ error: "Please sign in to update notifications." }, { status: 401 });
  }

  try {
    const body = markReadSchema.parse(await request.json());
    const db = createSupabaseAdminClient();
    const nowIso = new Date().toISOString();

    let query = db
      .from("user_notifications")
      .update({ is_read: true, read_at: nowIso })
      .eq("user_id", auth.user.id)
      .eq("is_read", false);

    if (!body.mark_all && body.ids && body.ids.length > 0) {
      query = query.in("id", body.ids);
    }

    const { data, error } = await query.select("id");
    if (error) {
      return NextResponse.json({ error: "Could not update notifications." }, { status: 500 });
    }

    return NextResponse.json({ updated: (data || []).length });
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }
}

/**
 * POST /api/v1/notifications — Records a client sign-in or new onboarding event,
 * updates last_login_at, and notifies the Strike owner via SMTP in the background.
 */
export async function POST(request: Request) {
  try {
    const parsed = authActivitySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid activity payload." }, { status: 400 });
    }

    const auth = await authenticate_api_request(request);
    const db = createSupabaseAdminClient();
    const nowIso = new Date().toISOString();
    const ip = get_request_ip(request);

    // Sign-in and trial extension requests require an authenticated session
    if ((parsed.data.event === "sign_in" || parsed.data.event === "trial_extension_request") && !auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userId = auth?.user.id || null;
    const rawEmail = (auth?.user.email || parsed.data.email || "").trim().toLowerCase();
    if (!rawEmail) {
      return NextResponse.json({ ok: true });
    }

    const userName =
      typeof auth?.user.user_metadata?.full_name === "string" &&
      auth.user.user_metadata.full_name.trim()
        ? auth.user.user_metadata.full_name.trim()
        : rawEmail.split("@")[0];

    let actorRole: "user" | "admin" | "super_admin" = "user";
    if (userId) {
      const { data: prof } = await db
        .from("user_profiles")
        .select("role")
        .eq("user_id", userId)
        .maybeSingle();
      if (prof?.role === "super_admin" || prof?.role === "admin") {
        actorRole = prof.role;
      }
      if (parsed.data.event === "sign_in") {
        await db
          .from("user_profiles")
          .update({ last_login_at: nowIso, updated_at: nowIso })
          .eq("user_id", userId);
      }
    }

    // Handle Early Access Beta User +7-day trial extension request unlocked via feedback
    if (parsed.data.event === "trial_extension_request") {
      const rating = parsed.data.rating ?? 5;
      const tags = parsed.data.tags || [];
      const note = parsed.data.note || "";
      const summaryLine = [tags.join(", "), note].filter(Boolean).join(" — ") || `Rated ${rating}/5`;

      await record_audit_log({
        actor_id: userId,
        actor_email: rawEmail,
        actor_role: actorRole,
        action: "TRIAL_EXTENSION_REQUESTED",
        target_type: "user_subscription",
        target_id: userId || undefined,
        metadata: {
          full_name: userName,
          rating,
          tags,
          note,
          requested_at: nowIso,
        },
        ip_address: ip,
      });

      after(async () => {
        try {
          await notify_owner_activity_via_smtp({
            event_type: "trial_exhausted",
            user_email: rawEmail,
            user_name: userName,
            headline: `+7d Beta Trial Extension Requested (${rating}/5): ${rawEmail}`,
            details: [
              { label: "Rating", value: `${rating} / 5 stars` },
              { label: "Feedback", value: summaryLine.slice(0, 260) },
              { label: "Next Step", value: "Open Admin Console -> Users & Quotas -> Grant +7d Trial" },
            ],
            timestamp_iso: nowIso,
          });
        } catch (err) {
          console.error("Trial extension request email error:", err);
        }
      });

      return NextResponse.json({
        ok: true,
        message: "Request received! The Strike Team will review your feedback and activate your +7-day Beta pass shortly.",
      });
    }

    const isSignup = parsed.data.event === "sign_up";
    const action = isSignup ? "USER_ONBOARDED" : "USER_SIGNED_IN";

    after(async () => {
      try {
        await record_audit_log({
          actor_id: userId,
          actor_email: rawEmail,
          actor_role: actorRole,
          action,
          target_type: "user",
          target_id: userId || undefined,
          metadata: {
            full_name: userName,
            method: parsed.data.method,
            occurred_at: nowIso,
          },
          ip_address: ip,
        });

        await notify_owner_activity_via_smtp({
          event_type: isSignup ? "sign_up" : "sign_in",
          user_email: rawEmail,
          user_name: userName,
          headline: isSignup
            ? `New user signed up: ${rawEmail}`
            : `User signed in: ${rawEmail}`,
          details: [
            { label: "Event", value: isSignup ? "New Account Registration" : "Dashboard Sign-In" },
            { label: "Auth Method", value: parsed.data.method.toUpperCase() },
            ...(ip ? [{ label: "IP Address", value: ip }] : []),
          ],
          timestamp_iso: nowIso,
        });
      } catch (err) {
        console.error("Post-auth activity notification error:", err);
      }
    });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
