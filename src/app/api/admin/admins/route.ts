/* GET & POST /api/admin/admins — SUPER ADMIN ONLY Admin Management */
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/database/supabase/server";
import { manage_admin_schema } from "@/shared/schemas";
import { get_request_ip, record_audit_log, require_admin_session } from "@/modules/admin/admin-auth.service";

export async function GET() {
  const session = await require_admin_session("super_admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  const db = createSupabaseAdminClient();
  const { data } = await db
    .from("user_profiles")
    .select("*")
    .in("role", ["admin", "super_admin"])
    .order("created_at", { ascending: true });

  return NextResponse.json({ admins: data || [] });
}

export async function POST(request: Request) {
  const session = await require_admin_session("super_admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  const parsed = manage_admin_schema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Please provide a valid email and action." }, { status: 400 });
  }

  const db = createSupabaseAdminClient();
  const normalizedEmail = parsed.data.email.toLowerCase();

  const { data: target } = await db
    .from("user_profiles")
    .select("*")
    .ilike("email", normalizedEmail)
    .maybeSingle();

  if (!target) {
    return NextResponse.json(
      { error: "No user account found with that email. Ask them to sign up first, then promote them here." },
      { status: 404 },
    );
  }

  if (target.role === "super_admin") {
    return NextResponse.json({ error: "Super Admin accounts cannot be modified or removed here." }, { status: 403 });
  }

  const nowIso = new Date().toISOString();
  if (parsed.data.action === "promote") {
    await db
      .from("user_profiles")
      .update({
        role: "admin",
        status: "active",
        ...(parsed.data.full_name ? { full_name: parsed.data.full_name } : {}),
        updated_at: nowIso,
      })
      .eq("user_id", target.user_id);
  } else if (parsed.data.action === "demote") {
    await db
      .from("user_profiles")
      .update({ role: "user", updated_at: nowIso })
      .eq("user_id", target.user_id);
    // Revoke any active admin 2FA sessions immediately
    await db
      .from("admin_2fa_sessions")
      .update({ revoked_at: nowIso })
      .eq("user_id", target.user_id)
      .is("revoked_at", null);
  } else if (parsed.data.action === "suspend") {
    await db
      .from("user_profiles")
      .update({ status: "suspended", updated_at: nowIso })
      .eq("user_id", target.user_id);
    await db
      .from("admin_2fa_sessions")
      .update({ revoked_at: nowIso })
      .eq("user_id", target.user_id)
      .is("revoked_at", null);
  } else if (parsed.data.action === "activate") {
    await db
      .from("user_profiles")
      .update({ status: "active", updated_at: nowIso })
      .eq("user_id", target.user_id);
  }

  await record_audit_log({
    actor_id: session.profile.user_id,
    actor_email: session.profile.email,
    actor_role: session.profile.role,
    action: `ADMIN_${parsed.data.action.toUpperCase()}`,
    target_type: "admin_user",
    target_id: target.user_id,
    metadata: { email: normalizedEmail, action: parsed.data.action },
    ip_address: get_request_ip(request),
  });

  return NextResponse.json({ ok: true });
}
