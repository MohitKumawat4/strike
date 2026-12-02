/* POST /api/admin/auth/request-otp — Step 1 of Admin 2FA Login (Resend.com OTP) */
import { NextResponse } from "next/server";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/database/supabase/server";
import { create_and_send_admin_otp, get_request_ip, record_audit_log } from "@/modules/admin/admin-auth.service";
import type { UserProfile } from "@/shared/types";

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: authData, error: authErr } = await supabase.auth.getUser();
    if (authErr || !authData.user) {
      return NextResponse.json({ error: "Please sign in with your admin email and password first." }, { status: 401 });
    }

    const db = createSupabaseAdminClient();
    const { data: profileData } = await db
      .from("user_profiles")
      .select("*")
      .eq("user_id", authData.user.id)
      .maybeSingle();

    const profile = profileData as UserProfile | null;
    if (!profile || profile.status !== "active" || (profile.role !== "admin" && profile.role !== "super_admin")) {
      return NextResponse.json({ error: "This account does not have admin access." }, { status: 403 });
    }

    const result = await create_and_send_admin_otp(profile, request);
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    await record_audit_log({
      actor_id: profile.user_id,
      actor_email: profile.email,
      actor_role: profile.role,
      action: "ADMIN_OTP_REQUESTED",
      target_type: "admin_auth",
      ip_address: get_request_ip(request),
    });

    return NextResponse.json({
      challenge_id: result.challenge_id,
      dev_mode: Boolean(result.dev_mode),
      message: result.dev_mode
        ? "A 6-digit verification code was printed to the local server console (add RESEND_API_KEY to send via email)."
        : "A 6-digit verification code has been sent to your email.",
    });
  } catch {
    return NextResponse.json({ error: "Could not start admin verification." }, { status: 500 });
  }
}
