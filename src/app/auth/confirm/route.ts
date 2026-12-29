import { NextResponse, after, type NextRequest } from "next/server";

import { isSupabaseConfigured } from "@/config/supabase";
import { createSupabaseServerClient } from "@/database/supabase/server";
import {
  get_request_ip,
  notify_owner_activity_via_smtp,
  record_audit_log,
} from "@/modules/admin/admin-auth.service";

function safeNextPath(value: string | null) {
  return value?.startsWith("/") && !value.startsWith("//")
    ? value
    : "/dashboard";
}

export async function GET(request: NextRequest) {
  const redirectUrl = new URL("/login", request.url);

  if (!isSupabaseConfigured()) {
    redirectUrl.searchParams.set("error", "Supabase is not configured yet.");
    return NextResponse.redirect(redirectUrl);
  }

  const code = request.nextUrl.searchParams.get("code");
  const next = safeNextPath(request.nextUrl.searchParams.get("next"));

  if (!code) {
    redirectUrl.searchParams.set("error", "Your confirmation link is incomplete.");
    return NextResponse.redirect(redirectUrl);
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    redirectUrl.searchParams.set("error", error.message);
    return NextResponse.redirect(redirectUrl);
  }

  const confirmedUser = data?.user;
  if (confirmedUser?.email) {
    const email = confirmedUser.email.toLowerCase();
    const fullName =
      typeof confirmedUser.user_metadata?.full_name === "string" &&
      confirmedUser.user_metadata.full_name.trim()
        ? confirmedUser.user_metadata.full_name.trim()
        : email.split("@")[0];
    const nowIso = new Date().toISOString();
    const ip = get_request_ip(request);

    after(async () => {
      try {
        await record_audit_log({
          actor_id: confirmedUser.id,
          actor_email: email,
          actor_role: "user",
          action: "USER_ONBOARDED",
          target_type: "user",
          target_id: confirmedUser.id,
          metadata: { full_name: fullName, method: "email_confirm", occurred_at: nowIso },
          ip_address: ip,
        });
        await notify_owner_activity_via_smtp({
          event_type: "onboarded",
          user_email: email,
          user_name: fullName,
          headline: `New user confirmed onboarding: ${email}`,
          details: [
            { label: "Event", value: "Email Confirmed & Onboarded" },
            ...(ip ? [{ label: "IP Address", value: ip }] : []),
          ],
          timestamp_iso: nowIso,
        });
      } catch (err) {
        console.error("Onboarding confirmation alert error:", err);
      }
    });
  }

  return NextResponse.redirect(new URL(next, request.url));
}
