import { NextResponse, after, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { createSupabaseServerClient, createSupabaseAdminClient } from "@/database/supabase/server";
import { exchangeCodeAndFetchProfile } from "@/modules/email/providers/gmail/gmail.client";
import {
  exchange_microsoft_code_and_profile,
  upsert_connected_email_account,
} from "@/modules/email/providers/email-provider";
import { encryptToken } from "@/common/crypto/encryption";
import { GMAIL_READONLY_SCOPE } from "@/modules/email/providers/gmail/gmail.constants";
import { get_user_max_mailboxes } from "@/modules/billing/credits.service";

export async function GET(request: NextRequest) {
  const cookieStore = await cookies();
  const searchParams = request.nextUrl.searchParams;

  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const oauthError = searchParams.get("error");
  const oauthErrorDesc = searchParams.get("error_description");
  const isMicrosoftFlow = Boolean(state?.startsWith("ms_") || storedStateIsMicrosoft(cookieStore.get("oauth_google_state")?.value));

  function storedStateIsMicrosoft(val?: string) {
    return Boolean(val?.startsWith("ms_"));
  }

  const storedState = cookieStore.get("oauth_google_state")?.value;
  // Clean up state cookie
  cookieStore.delete("oauth_google_state");

  const dashboardUrl = new URL("/dashboard", request.url);

  // Handle Google or Microsoft rejection/error
  if (oauthError) {
    const providerLabel = isMicrosoftFlow ? "Microsoft" : "Google";
    dashboardUrl.searchParams.set(
      "error",
      `${providerLabel} connection was cancelled: ${oauthErrorDesc || oauthError}`,
    );
    return NextResponse.redirect(dashboardUrl);
  }

  // Verify CSRF state token
  if (!state || !storedState || state !== storedState) {
    dashboardUrl.searchParams.set("error", "Security verification failed. Please try connecting your mailbox again.");
    return NextResponse.redirect(dashboardUrl);
  }

  if (!code) {
    dashboardUrl.searchParams.set("error", "Authorization code missing from sign-in response.");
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
    const admin_db = createSupabaseAdminClient();

    // ══════ BRANCH A: Microsoft 365 & Outlook OAuth ══════
    if (isMicrosoftFlow) {
      const msProfile = await exchange_microsoft_code_and_profile(code, request.nextUrl.origin);

      const [max_mailboxes, existing_accounts_res] = await Promise.all([
        get_user_max_mailboxes(admin_db, user.id),
        admin_db.from("email_accounts").select("id, email_address").eq("user_id", user.id),
      ]);
      const existing_accounts = existing_accounts_res.data || [];
      const already_connected = existing_accounts.some(
        (acc) => acc.email_address.toLowerCase() === msProfile.emailAddress.toLowerCase(),
      );
      if (!already_connected && existing_accounts.length >= max_mailboxes) {
        dashboardUrl.searchParams.set("tab", "accounts");
        dashboardUrl.searchParams.set(
          "error",
          `Your current plan supports up to ${max_mailboxes} connected mailboxes. Disconnect an existing mailbox before adding a new one.`,
        );
        return NextResponse.redirect(dashboardUrl);
      }

      const encryptedRefreshToken = encryptToken(msProfile.refreshToken);
      const savedAccount = await upsert_connected_email_account(admin_db, {
        userId: user.id,
        provider: "outlook",
        emailAddress: msProfile.emailAddress,
        encryptedCredentials: encryptedRefreshToken,
        grantedScopes: msProfile.grantedScopes,
        providerUserId: msProfile.providerUserId,
      });

      const { requestMailboxSync, runMailboxSyncPage } = await import("@/modules/email/ingestion/coordinator");
      await requestMailboxSync(admin_db, savedAccount.id);

      after(async () => {
        try {
          await runMailboxSyncPage(admin_db, user.id, savedAccount.id);
          const { notify_mailbox_connected_whatsapp } = await import("@/modules/whatsapp/whatsapp");
          await notify_mailbox_connected_whatsapp(admin_db, {
            userId: user.id,
            emailAddress: msProfile.emailAddress,
            providerLabel: /@(outlook|hotmail|live|msn)\./i.test(msProfile.emailAddress)
              ? "Outlook Mail"
              : "Microsoft 365",
          });
        } catch (syncErr) {
          console.error("Initial post-OAuth Microsoft mailbox sync error:", syncErr);
        }
      });

      dashboardUrl.searchParams.set("connected", "true");
      dashboardUrl.searchParams.set("account", msProfile.emailAddress);
      return NextResponse.redirect(dashboardUrl);
    }

    // ══════ BRANCH B: Google Gmail & Google Workspace OAuth ══════
    // Exchange authorization code for tokens and mailbox details
    const { tokens, emailAddress } = await exchangeCodeAndFetchProfile(code);

    // Server-side mailbox cap check (allow reconnecting an existing mailbox, block adding beyond plan cap)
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
        `Your current plan supports up to ${max_mailboxes} connected mailboxes. Disconnect an existing mailbox before adding a new one.`,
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
        const { notify_mailbox_connected_whatsapp } = await import("@/modules/whatsapp/whatsapp");
        const { notify_owner_activity_via_smtp, record_audit_log } = await import("@/modules/admin/admin-auth.service");
        const providerLabel = emailAddress.toLowerCase().endsWith("@gmail.com")
          ? "Gmail"
          : "Google Workspace";
        await notify_mailbox_connected_whatsapp(admin_db, {
          userId: user.id,
          emailAddress,
          providerLabel,
        });
        await record_audit_log({
          actor_id: user.id,
          actor_email: user.email || emailAddress,
          actor_role: "user",
          action: "MAILBOX_CONNECTED",
          target_type: "email_account",
          target_id: savedAccount.id,
          metadata: { mailbox_email: emailAddress, provider: providerLabel },
        });
        await notify_owner_activity_via_smtp({
          event_type: "mailbox_connected",
          user_email: user.email || emailAddress,
          headline: `New mailbox connected: ${emailAddress}`,
          details: [
            { label: "Connected Mailbox", value: emailAddress },
            { label: "Provider", value: providerLabel },
          ],
        });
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
