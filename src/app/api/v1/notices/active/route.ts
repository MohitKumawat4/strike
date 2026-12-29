/* ═══════════════════════════════════════════════════════════════════════════
 * GET /api/v1/notices/active — Active Top Navbar Bulletin Notice
 *
 * Returns the latest active notice managed by Super Admin / Admin.
 * Returns { notice: null } cleanly when no notice is scheduled.
 * ═══════════════════════════════════════════════════════════════════════════ */

import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/database/supabase/server";

const landingFeedbackSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address.").max(160),
  rating: z.number().int().min(1).max(5),
  sentiment: z.enum(["good", "fine", "bad"]),
  tags: z.array(z.string().trim().max(80)).max(8).optional().default([]),
  message: z.string().trim().max(1500).optional().default(""),
});

export async function POST(request: Request) {
  try {
    const parsed = landingFeedbackSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Please complete the feedback fields." },
        { status: 400 },
      );
    }

    const db = createSupabaseAdminClient();
    const { email, rating, sentiment, tags, message } = parsed.data;
    const normalizedEmail = email.toLowerCase();

    // Link feedback to an existing user account when the email matches (and satisfy audit_logs actor_role check)
    const { data: matchedProfile } = await db
      .from("user_profiles")
      .select("user_id, role")
      .ilike("email", normalizedEmail)
      .maybeSingle();

    const safeActorRole =
      matchedProfile?.role === "super_admin" || matchedProfile?.role === "admin" || matchedProfile?.role === "user"
        ? matchedProfile.role
        : "user";

    // Persist directly into audit_logs so Super Admin / Admin can review all submissions immediately
    const { error } = await db.from("audit_logs").insert({
      actor_id: matchedProfile?.user_id || null,
      actor_email: normalizedEmail,
      actor_role: safeActorRole,
      action: "LANDING_FEEDBACK_SUBMITTED",
      target_type: "feedback",
      target_id: matchedProfile?.user_id || null,
      metadata: {
        rating,
        sentiment,
        tags,
        message: message || tags.join(" · ") || `${sentiment.toUpperCase()} (${rating}/5)`,
        submitted_at: new Date().toISOString(),
      },
    });

    if (error) {
      return NextResponse.json({ error: "Could not save your feedback right now." }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      message: "Thank you for sharing your feedback with Strike!",
    });
  } catch {
    return NextResponse.json({ error: "Could not save your feedback right now." }, { status: 500 });
  }
}

export async function GET() {
  try {
    const db = createSupabaseAdminClient();
    const nowIso = new Date().toISOString();

    const { data, error } = await db
      .from("site_notices")
      .select("id, title, message, level, cta_label, cta_url, starts_at, ends_at, is_active, created_at")
      .eq("is_active", true)
      .lte("starts_at", nowIso)
      .order("starts_at", { ascending: false })
      .limit(5);

    if (error || !data || data.length === 0) {
      return NextResponse.json({ notice: null });
    }

    // Pick the first notice whose end window hasn't elapsed
    const active = data.find((n) => !n.ends_at || Date.parse(n.ends_at) >= Date.now()) || null;
    return NextResponse.json({ notice: active });
  } catch {
    return NextResponse.json({ notice: null });
  }
}
