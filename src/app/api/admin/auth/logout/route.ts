/* POST /api/admin/auth/logout — Revokes Admin 2FA cookie & logs audit entry */
import { NextResponse } from "next/server";
import { ADMIN_2FA_COOKIE_NAME } from "@/common/security/admin-session";
import { get_request_ip, record_audit_log, require_admin_session } from "@/modules/admin/admin-auth.service";

export async function POST(request: Request) {
  const session = await require_admin_session("admin");
  if (!("error" in session)) {
    await record_audit_log({
      actor_id: session.profile.user_id,
      actor_email: session.profile.email,
      actor_role: session.profile.role,
      action: "ADMIN_LOGOUT",
      target_type: "admin_auth",
      ip_address: get_request_ip(request),
    });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(ADMIN_2FA_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
