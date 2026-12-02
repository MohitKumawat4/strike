/* GET /api/admin/error-logs — Per-Client Dual-View Error Logs (Zero Dummy Data) */
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/database/supabase/server";
import { require_admin_session } from "@/modules/admin/admin-auth.service";
import { get_plain_error_summary } from "@/shared/labels";

export async function GET(request: Request) {
  const session = await require_admin_session("admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  const { searchParams } = new URL(request.url);
  const userId = searchParams.get("user_id") || "";
  const severity = searchParams.get("severity") || "";
  const limit = Math.min(100, Math.max(10, Number(searchParams.get("limit") || 50)));

  const db = createSupabaseAdminClient();
  const { data: profiles } = await db
    .from("user_profiles")
    .select("user_id, email, full_name");
  const emailMap = new Map((profiles || []).map((p) => [p.user_id, p.email]));

  let query = db
    .from("error_logs")
    .select("id, user_id, layer, severity, error_code, error_message, technical_details, occurred_at")
    .order("occurred_at", { ascending: false })
    .limit(limit);

  if (userId) query = query.eq("user_id", userId);
  if (severity && severity !== "all") query = query.eq("severity", severity);

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: "Could not load error logs." }, { status: 500 });
  }

  const logs = (data || []).map((row) => ({
    ...row,
    user_email: row.user_id ? emailMap.get(row.user_id) || row.user_id : "System",
    plain_summary: get_plain_error_summary(row.error_code, row.layer),
  }));

  return NextResponse.json({ logs });
}
