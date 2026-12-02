/* POST /api/admin/auth/verify-otp — Step 2 of Admin 2FA Login */
import { NextResponse } from "next/server";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/database/supabase/server";
import { ADMIN_2FA_COOKIE_NAME } from "@/common/security/admin-session";
import { admin_otp_verify_schema } from "@/shared/schemas";
import { get_request_ip, record_audit_log, verify_admin_otp_challenge } from "@/modules/admin/admin-auth.service";
import type { UserProfile } from "@/shared/types";

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: authData, error: authErr } = await supabase.auth.getUser();
    if (authErr || !authData.user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const parsed = admin_otp_verify_schema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Please enter a valid 6-digit code." }, { status: 400 });
    }

    const db = createSupabaseAdminClient();
    const { data: profileData } = await db
      .from("user_profiles")
      .select("*")
      .eq("user_id", authData.user.id)
      .maybeSingle();

    const profile = profileData as UserProfile | null;
    if (!profile || profile.status !== "active" || (profile.role !== "admin" && profile.role !== "super_admin")) {
      return NextResponse.json({ error: "Admin access denied." }, { status: 403 });
    }

    const result = await verify_admin_otp_challenge(
      profile.user_id,
      parsed.data.challenge_id,
      parsed.data.otp,
      request,
    );

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    await record_audit_log({
      actor_id: profile.user_id,
      actor_email: profile.email,
      actor_role: profile.role,
      action: "ADMIN_LOGIN_2FA_VERIFIED",
      target_type: "admin_auth",
      ip_address: get_request_ip(request),
    });

    const response = NextResponse.json({ ok: true, role: profile.role });
    response.cookies.set(ADMIN_2FA_COOKIE_NAME, result.session_token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      expires: new Date(result.expires_at),
    });
    return response;
  } catch {
    return NextResponse.json({ error: "Could not verify code." }, { status: 500 });
  }
}
