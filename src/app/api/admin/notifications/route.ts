/* POST /api/admin/notifications — Broadcast Messages to Client App Inbox */
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/database/supabase/server";
import { broadcast_notification_schema } from "@/shared/schemas";
import { get_request_ip, record_audit_log, require_admin_session } from "@/modules/admin/admin-auth.service";

export async function POST(request: Request) {
  const session = await require_admin_session("admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  const parsed = broadcast_notification_schema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid notification payload." }, { status: 400 });
  }

  const db = createSupabaseAdminClient();
  let targetUserIds: string[] = [];

  if (parsed.data.audience === "single_user") {
    if (!parsed.data.target_user_id) {
      return NextResponse.json({ error: "Please select a client user." }, { status: 400 });
    }
    targetUserIds = [parsed.data.target_user_id];
  } else if (parsed.data.audience === "trial_users") {
    const { data } = await db
      .from("user_subscriptions")
      .select("user_id")
      .eq("plan_code", "free_trial_7d")
      .eq("status", "active");
    targetUserIds = (data || []).map((r) => r.user_id);
  } else {
    const { data } = await db.from("user_profiles").select("user_id").eq("status", "active");
    targetUserIds = (data || []).map((r) => r.user_id);
  }

  if (targetUserIds.length > 0) {
    await db.from("user_notifications").insert(
      targetUserIds.map((uid) => ({
        user_id: uid,
        type: parsed.data.type,
        title: parsed.data.title,
        body: parsed.data.body,
      })),
    );
  }

  await record_audit_log({
    actor_id: session.profile.user_id,
    actor_email: session.profile.email,
    actor_role: session.profile.role,
    action: "CLIENT_NOTIFICATION_BROADCAST",
    target_type: "user_notifications",
    metadata: { audience: parsed.data.audience, recipient_count: targetUserIds.length, title: parsed.data.title },
    ip_address: get_request_ip(request),
  });

  return NextResponse.json({ sent_count: targetUserIds.length });
}
