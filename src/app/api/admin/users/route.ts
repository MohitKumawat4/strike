/* GET & PATCH /api/admin/users — User Directory, Credits & Status Moderation */
import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/database/supabase/server";
import { get_request_ip, record_audit_log, require_admin_session } from "@/modules/admin/admin-auth.service";

const updateUserSchema = z.object({
  user_id: z.string().uuid(),
  status: z.enum(["active", "suspended"]).optional(),
  bonus_ai_credits: z.number().int().min(-500).max(5000).optional(),
  bonus_whatsapp_alerts: z.number().int().min(-500).max(5000).optional(),
  extend_days: z.number().int().min(1).max(90).optional(),
});

export async function GET() {
  const session = await require_admin_session("admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  const db = createSupabaseAdminClient();
  const [profilesRes, subsRes] = await Promise.all([
    db.from("user_profiles").select("*").order("created_at", { ascending: false }).limit(200),
    db.from("user_subscriptions").select("*"),
  ]);

  const subMap = new Map((subsRes.data || []).map((s) => [s.user_id, s]));
  const users = (profilesRes.data || []).map((p) => ({
    ...p,
    subscription: subMap.get(p.user_id) || null,
  }));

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

  if (parsed.data.status) {
    if (target.role === "super_admin" && parsed.data.status === "suspended") {
      return NextResponse.json({ error: "Cannot suspend a Super Admin account." }, { status: 403 });
    }
    await db
      .from("user_profiles")
      .update({ status: parsed.data.status, updated_at: new Date().toISOString() })
      .eq("user_id", target.user_id);
  }

  if (parsed.data.bonus_ai_credits || parsed.data.bonus_whatsapp_alerts || parsed.data.extend_days) {
    const { data: sub } = await db
      .from("user_subscriptions")
      .select("*")
      .eq("user_id", target.user_id)
      .maybeSingle();

    if (sub) {
      const nextAi = Math.max(0, sub.ai_credits_allocated + (parsed.data.bonus_ai_credits || 0));
      const nextWa = Math.max(0, sub.whatsapp_alerts_allocated + (parsed.data.bonus_whatsapp_alerts || 0));
      const nextExpires = parsed.data.extend_days
        ? new Date(Math.max(Date.now(), Date.parse(sub.expires_at)) + parsed.data.extend_days * 86_400_000).toISOString()
        : sub.expires_at;

      await db
        .from("user_subscriptions")
        .update({
          ai_credits_allocated: nextAi,
          whatsapp_alerts_allocated: nextWa,
          expires_at: nextExpires,
          status: "active",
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

  await record_audit_log({
    actor_id: session.profile.user_id,
    actor_email: session.profile.email,
    actor_role: session.profile.role,
    action: "USER_MODERATED",
    target_type: "user",
    target_id: target.user_id,
    metadata: parsed.data,
    ip_address: get_request_ip(request),
  });

  return NextResponse.json({ ok: true });
}
