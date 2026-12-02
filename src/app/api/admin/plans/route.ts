/* PATCH /api/admin/plans — Dynamically Edit 7-Day Free Trial & Plan Limits */
import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/database/supabase/server";
import { plan_config_update_schema } from "@/shared/schemas";
import { get_request_ip, record_audit_log, require_admin_session } from "@/modules/admin/admin-auth.service";

const bodySchema = plan_config_update_schema.extend({
  code: z.string().min(2).max(50),
});

export async function PATCH(request: Request) {
  const session = await require_admin_session("admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  const parsed = bodySchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid plan limit values." }, { status: 400 });
  }

  const { code, ...updates } = parsed.data;
  const db = createSupabaseAdminClient();
  const { error } = await db
    .from("plan_configs")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("code", code);

  if (error) {
    return NextResponse.json({ error: "Could not update plan limits." }, { status: 500 });
  }

  await record_audit_log({
    actor_id: session.profile.user_id,
    actor_email: session.profile.email,
    actor_role: session.profile.role,
    action: "PLAN_LIMITS_UPDATED",
    target_type: "plan_config",
    target_id: code,
    metadata: updates,
    ip_address: get_request_ip(request),
  });

  return NextResponse.json({ ok: true });
}
