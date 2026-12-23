import { NextResponse, type NextRequest } from "next/server";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/database/supabase/server";
import { getGoogleAuthUrl } from "@/modules/email/providers/gmail/gmail.client";
import { get_user_max_mailboxes } from "@/modules/billing/credits.service";

export async function GET(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  // Ensure user is signed into Strike before connecting an account
  if (authError || !user) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("error", "Please sign in to Strike before connecting a Gmail account.");
    return NextResponse.redirect(loginUrl);
  }

  // Enforce plan max_mailboxes limit before launching Google OAuth (unless explicitly reconnecting)
  const is_reconnect = request.nextUrl.searchParams.get("reconnect") === "true";
  if (!is_reconnect) {
    const admin_db = createSupabaseAdminClient();
    const [max_mailboxes, count_res] = await Promise.all([
      get_user_max_mailboxes(admin_db, user.id),
      admin_db
        .from("email_accounts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id),
    ]);

    const connected_count = count_res.count ?? 0;
    if (connected_count >= max_mailboxes) {
      const dash_url = new URL("/dashboard", request.url);
      dash_url.searchParams.set("tab", "accounts");
      dash_url.searchParams.set(
        "error",
        `Your current plan supports up to ${max_mailboxes} connected Gmail accounts. Disconnect an existing mailbox before adding a new one.`,
      );
      return NextResponse.redirect(dash_url);
    }
  }

  // Generate a cryptographically secure random state to protect against CSRF
  const state = crypto.randomBytes(32).toString("hex");

  // Store state in a secure, HTTP-only cookie with short expiration (10 minutes)
  const cookieStore = await cookies();
  cookieStore.set("oauth_google_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600, // 10 minutes
  });

  const authUrl = getGoogleAuthUrl(state);
  return NextResponse.redirect(authUrl);
}
