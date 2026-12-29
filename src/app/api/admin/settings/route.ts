/* PATCH & POST /api/admin/settings — Company Profile, Maintenance Mode & Change Logs */
import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/database/supabase/server";
import { company_settings_schema } from "@/shared/schemas";
import { get_request_ip, record_audit_log, require_admin_session } from "@/modules/admin/admin-auth.service";

const changelogSchema = z.object({
  version: z.string().trim().min(1).max(32),
  title: z.string().trim().min(2).max(120),
  public_notes: z.string().trim().min(4).max(1500),
  internal_notes: z.string().trim().max(1500).nullable().optional(),
});

export async function PATCH(request: Request) {
  const session = await require_admin_session("super_admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  const parsed = company_settings_schema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid company settings." }, { status: 400 });
  }

  const db = createSupabaseAdminClient();
  await db
    .from("company_settings")
    .upsert({
      id: "default",
      ...parsed.data,
      updated_by: session.profile.user_id,
      updated_at: new Date().toISOString(),
    });

  await record_audit_log({
    actor_id: session.profile.user_id,
    actor_email: session.profile.email,
    actor_role: session.profile.role,
    action: "COMPANY_SETTINGS_UPDATED",
    target_type: "company_settings",
    target_id: "default",
    metadata: parsed.data,
    ip_address: get_request_ip(request),
  });

  return NextResponse.json({ ok: true });
}

export async function POST(request: Request) {
  const session = await require_admin_session("admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  const parsed = changelogSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid change log entry." }, { status: 400 });
  }

  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("change_logs")
    .insert({
      ...parsed.data,
      created_by: session.profile.user_id,
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: "Could not save change log." }, { status: 500 });

  await record_audit_log({
    actor_id: session.profile.user_id,
    actor_email: session.profile.email,
    actor_role: session.profile.role,
    action: "CHANGELOG_PUBLISHED",
    target_type: "change_log",
    target_id: data.id,
    metadata: { version: data.version, title: data.title },
    ip_address: get_request_ip(request),
  });

  return NextResponse.json({ entry: data });
}

const whatsappPolicySchema = z.object({
  unlimited_template_delivery: z.boolean(),
});

/**
 * PUT /api/admin/settings — Super Admin Ultra-Sensitive WhatsApp Out-of-Window Template Switch.
 * Persists policy into `audit_logs` (zero schema migration required, immutable audit trail).
 */
export async function PUT(request: Request) {
  const session = await require_admin_session("super_admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  const parsed = whatsappPolicySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid WhatsApp delivery policy payload." }, { status: 400 });
  }

  await record_audit_log({
    actor_id: session.profile.user_id,
    actor_email: session.profile.email,
    actor_role: session.profile.role,
    action: "WHATSAPP_DELIVERY_POLICY_UPDATED",
    target_type: "company_settings",
    target_id: "default",
    metadata: { unlimited_template_delivery: parsed.data.unlimited_template_delivery },
    ip_address: get_request_ip(request),
  });

  return NextResponse.json({
    ok: true,
    unlimited_template_delivery: parsed.data.unlimited_template_delivery,
  });
}
