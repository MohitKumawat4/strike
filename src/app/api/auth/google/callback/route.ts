import { NextResponse, after, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { createSupabaseServerClient, createSupabaseAdminClient } from "@/database/supabase/server";
import { exchangeCodeAndFetchProfile } from "@/modules/email/providers/gmail/gmail.client";
import { encryptToken } from "@/common/crypto/encryption";
import { GMAIL_READONLY_SCOPE } from "@/modules/email/providers/gmail/gmail.constants";
import { get_user_max_mailboxes } from "@/modules/billing/credits.service";

export async function GET(request: NextRequest) {
  const cookieStore = await cookies();
  const searchParams = request.nextUrl.searchParams;

  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const googleError = searchParams.get("error");

  const storedState = cookieStore.get("oauth_google_state")?.value;
  // Clean up state cookie
  cookieStore.delete("oauth_google_state");

  const dashboardUrl = new URL("/dashboard", request.url);

  // Handle Google rejection/error
  if (googleError) {
    dashboardUrl.searchParams.set("error", `Google connection was cancelled: ${googleError}`);
    return NextResponse.redirect(dashboardUrl);
  }

  // Verify CSRF state token
  if (!state || !storedState || state !== storedState) {
    dashboardUrl.searchParams.set("error", "OAuth security verification failed. Please try connecting again.");
    return NextResponse.redirect(dashboardUrl);
  }

  if (!code) {
    dashboardUrl.searchParams.set("error", "Authorization code missing from Google response.");
    return NextResponse.redirect(dashboardUrl);
  }

  // Verify authenticated Strike user session
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("error", "Session expired. Please sign in again.");
    return NextResponse.redirect(loginUrl);
  }

  try {
    // Exchange authorization code for tokens and mailbox details
    const { tokens, emailAddress } = await exchangeCodeAndFetchProfile(code);

    // Server-side mailbox cap check (allow reconnecting an existing mailbox, block adding beyond plan cap)
    const admin_db = createSupabaseAdminClient();
    const [max_mailboxes, existing_accounts_res] = await Promise.all([
      get_user_max_mailboxes(admin_db, user.id),
      admin_db
        .from("email_accounts")
        .select("id, email_address")
        .eq("user_id", user.id),
    ]);
    const existing_accounts = existing_accounts_res.data || [];
    const already_connected = existing_accounts.some(
      (acc) => acc.email_address.toLowerCase() === emailAddress.toLowerCase(),
    );
    if (!already_connected && existing_accounts.length >= max_mailboxes) {
      dashboardUrl.searchParams.set("tab", "accounts");
      dashboardUrl.searchParams.set(
        "error",
        `Your current plan supports up to ${max_mailboxes} connected Gmail accounts. Disconnect an existing mailbox before adding a new one.`,
      );
      return NextResponse.redirect(dashboardUrl);
    }

    if (!tokens.refresh_token) {
      dashboardUrl.searchParams.set("error", "Google did not provide a refresh token. Try disconnecting and reconnecting.");
      return NextResponse.redirect(dashboardUrl);
    }

    // Encrypt the refresh token with AES-256-GCM before database persistence
    const encryptedRefreshToken = encryptToken(tokens.refresh_token);

    const grantedScopes = tokens.scope ? tokens.scope.split(" ") : [GMAIL_READONLY_SCOPE];

    // Save connected account to PostgreSQL email_accounts table
    const { data: savedAccount, error: dbError } = await supabase
      .from("email_accounts")
      .upsert(
        {
          user_id: user.id,
          provider: "gmail",
          email_address: emailAddress,
          encrypted_refresh_token: encryptedRefreshToken,
          granted_scopes: grantedScopes,
          connection_status: "connected",
          updated_at: new Date().toISOString(),
        },
        {
          onConflict: "user_id,provider,email_address",
        }
      )
      .select("id")
      .single();

    if (dbError || !savedAccount) {
      console.error("Database error saving email_account:", dbError);
      dashboardUrl.searchParams.set("error", "Failed to save connected email account to database.");
      return NextResponse.redirect(dashboardUrl);
    }

    // Reconnection preserves the last committed cursor. Ingestion owns advancement.
    const { requestMailboxSync, runMailboxSyncPage } = await import("@/modules/email/ingestion/coordinator");
    await requestMailboxSync(admin_db, savedAccount.id);

    // Kick off the bounded initial sync (latest 20 emails + history_id checkpoint) immediately in background
    // so new mailboxes show a real Last Synced timestamp and receive real-time push emails right away.
    after(async () => {
      try {
        await runMailboxSyncPage(admin_db, user.id, savedAccount.id);
      } catch (syncErr) {
        console.error("Initial post-OAuth mailbox sync error:", syncErr);
      }
    });

    // Automatically set up Gmail Push Watch if Google Pub/Sub topic is configured
    const pubsubTopic = process.env.GOOGLE_PUBSUB_TOPIC;
    if (pubsubTopic) {
      try {
        const { setupGmailWatch } = await import("@/modules/email/providers/gmail/gmail.watch");
        const { getGoogleOAuthClient } = await import("@/modules/email/providers/gmail/gmail.client");
        const oauth2Client = getGoogleOAuthClient();
        oauth2Client.setCredentials(tokens);

        const { expiration } = await setupGmailWatch(oauth2Client, pubsubTopic);
        const expirationDate = new Date(parseInt(expiration, 10)).toISOString();

        await supabase
          .from("email_accounts")
          .update({
            watch_expiration: expirationDate,
            updated_at: new Date().toISOString(),
          })
          .eq("id", savedAccount.id);

        console.log(`Registered Gmail push watch for ${emailAddress} expiring at ${expirationDate}`);
      } catch (watchErr) {
        console.warn("Gmail watch subscription warning (non-fatal, manual sync remains available):", watchErr);
      }
    }

    // Successfully connected!
    dashboardUrl.searchParams.set("connected", "true");
    dashboardUrl.searchParams.set("account", emailAddress);
    return NextResponse.redirect(dashboardUrl);
  } catch (err: unknown) {
    console.error("Google OAuth callback error:", err);
    const message = err instanceof Error ? err.message : "Failed to exchange Google OAuth tokens.";
    dashboardUrl.searchParams.set("error", message);
    return NextResponse.redirect(dashboardUrl);
  }
}
