/* GET/POST/PATCH/DELETE /api/admin/notices — Top Navbar Bulletin Board Manager */
import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/database/supabase/server";
import { site_notice_schema } from "@/shared/schemas";
import { get_request_ip, record_audit_log, require_admin_session } from "@/modules/admin/admin-auth.service";

export async function GET() {
  const session = await require_admin_session("admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }
  const db = createSupabaseAdminClient();
  const { data } = await db.from("site_notices").select("*").order("created_at", { ascending: false }).limit(30);
  return NextResponse.json({ notices: data || [] });
}

export async function POST(request: Request) {
  const session = await require_admin_session("admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  const parsed = site_notice_schema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid notice fields." }, { status: 400 });
  }

  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("site_notices")
    .insert({
      ...parsed.data,
      starts_at: parsed.data.starts_at || new Date().toISOString(),
      created_by: session.profile.user_id,
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: "Could not publish notice." }, { status: 500 });

  await record_audit_log({
    actor_id: session.profile.user_id,
    actor_email: session.profile.email,
    actor_role: session.profile.role,
    action: "NOTICE_CREATED",
    target_type: "site_notice",
    target_id: data.id,
    metadata: { title: data.title, level: data.level },
    ip_address: get_request_ip(request),
  });

  return NextResponse.json({ notice: data });
}

export async function PATCH(request: Request) {
  const session = await require_admin_session("admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }
  const body = z.object({ id: z.string().uuid(), is_active: z.boolean() }).safeParse(await request.json());
  if (!body.success) return NextResponse.json({ error: "Invalid payload." }, { status: 400 });

  const db = createSupabaseAdminClient();
  await db.from("site_notices").update({ is_active: body.data.is_active }).eq("id", body.data.id);

  await record_audit_log({
    actor_id: session.profile.user_id,
    actor_email: session.profile.email,
    actor_role: session.profile.role,
    action: body.data.is_active ? "NOTICE_ACTIVATED" : "NOTICE_DEACTIVATED",
    target_type: "site_notice",
    target_id: body.data.id,
    ip_address: get_request_ip(request),
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const session = await require_admin_session("admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing notice id." }, { status: 400 });

  const db = createSupabaseAdminClient();
  await db.from("site_notices").delete().eq("id", id);

  await record_audit_log({
    actor_id: session.profile.user_id,
    actor_email: session.profile.email,
    actor_role: session.profile.role,
    action: "NOTICE_DELETED",
    target_type: "site_notice",
    target_id: id,
    ip_address: get_request_ip(request),
  });

  return NextResponse.json({ ok: true });
}
