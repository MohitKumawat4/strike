/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Multi-Provider Email Connectors (Google, Microsoft 365, IMAP)
 *
 * Powers mailbox onboarding and incremental read-only email ingestion across:
 *   1. Google Gmail & Google Workspace (via gmail.client.ts)
 *   2. Microsoft Outlook & Microsoft 365 Company Domains (Graph OAuth v2.0)
 *   3. Business Hosting & Webmail via TLS IMAP (Hostinger, Zoho, Yahoo,
 *      GoDaddy, cPanel, and any custom company domain like hr@company.com)
 *
 * Security & Privacy Guarantees:
 *   - Strictly READ-ONLY: Microsoft uses Mail.Read; IMAP opens INBOX with
 *     readOnly: true so unread states and labels are never altered.
 *   - All refresh tokens and IMAP app passwords are encrypted with AES-256-GCM
 *     via encryptToken() before touching PostgreSQL.
 * ═══════════════════════════════════════════════════════════════════════════ */

import { promises as dns } from "node:dns";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { EmailAddress } from "@/common/types/domain";
import { convertHtmlToCleanText, decodeHtmlEntities } from "@/common/types/domain";
import { decryptToken, encryptToken } from "@/common/crypto/encryption";

export type NormalizedEmail = {
  providerMessageId: string;
  threadId?: string;
  sender: EmailAddress;
  recipients: EmailAddress[];
  subject: string;
  bodyText?: string;
  bodyHtml?: string;
  receivedAt: Date;
  hasAttachments: boolean;
};

export interface EmailProvider {
  getProfile(): Promise<{ providerUserId: string; emailAddress: string }>;
  listChanges(historyId: string): Promise<{ messageIds: string[]; historyId: string }>;
  getMessage(messageId: string): Promise<NormalizedEmail>;
  startWatch(): Promise<{ historyId: string; expiration: Date }>;
  stopWatch(): Promise<void>;
}

/** Normalized message payload expected by the strike_commit_sync_page PostgreSQL RPC. */
export interface NormalizedSyncMessage {
  provider_message_id: string;
  thread_id: string | null;
  sender: { raw: string };
  recipients: Array<{ raw: string }>;
  subject: string;
  snippet: string;
  body_text: string;
  body_html: string | null;
  received_at: string;
  has_attachments: boolean;
  labels: string[];
}

import {
  build_webmail_open_url,
  IMAP_PRESETS,
  type ImapPresetKey,
  type ImapPresetMeta,
  resolve_account_provider,
  resolve_account_provider_label,
  resolve_imap_preset_from_scopes,
  type StrikeMailProvider,
} from "@/shared/labels";

export {
  build_webmail_open_url,
  IMAP_PRESETS,
  type ImapPresetKey,
  type ImapPresetMeta,
  resolve_account_provider,
  resolve_account_provider_label,
  resolve_imap_preset_from_scopes,
  type StrikeMailProvider,
};

export interface ImapStoredCredentials {
  kind: "imap_v1";
  preset: ImapPresetKey;
  host: string;
  port: number;
  secure: boolean;
  email: string;
  password: string;
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 2. Fault-Tolerant DB Persistence for Multi-Provider Accounts
 * ═══════════════════════════════════════════════════════════════════════════ */

/**
 * Upserts a connected mailbox into email_accounts.
 * If the hosted database still enforces the legacy `provider in ('gmail')` check
 * constraint before the SQL migration is executed, transparently stores the row
 * with `provider = 'gmail'` plus an explicit `strike_provider:<kind>` scope marker
 * and a far-future watch_expiration so Gmail Pub/Sub watch renewal ignores it.
 */
export async function upsert_connected_email_account(
  db: SupabaseClient,
  params: {
    userId: string;
    provider: StrikeMailProvider;
    emailAddress: string;
    encryptedCredentials: string;
    grantedScopes: string[];
    providerUserId?: string | null;
  }
): Promise<{ id: string }> {
  const normalizedEmail = params.emailAddress.trim().toLowerCase();
  const nonGmailSentinelExpiry =
    params.provider === "gmail" ? undefined : "2099-12-31T00:00:00.000Z";
  const nowIso = new Date().toISOString();

  // Check if this user already connected this email address under any provider tag
  const { data: existing } = await db
    .from("email_accounts")
    .select("id, provider")
    .eq("user_id", params.userId)
    .ilike("email_address", normalizedEmail)
    .maybeSingle();

  const writeAttempt = async (providerColumnValue: string) => {
    if (existing?.id) {
      return db
        .from("email_accounts")
        .update({
          provider: providerColumnValue,
          email_address: normalizedEmail,
          provider_user_id: params.providerUserId ?? null,
          encrypted_refresh_token: params.encryptedCredentials,
          granted_scopes: params.grantedScopes,
          connection_status: "connected",
          last_error_code: null,
          last_error_at: null,
          ...(nonGmailSentinelExpiry ? { watch_expiration: nonGmailSentinelExpiry } : {}),
          updated_at: nowIso,
        })
        .eq("id", existing.id)
        .select("id")
        .single();
    }

    return db
      .from("email_accounts")
      .upsert(
        {
          user_id: params.userId,
          provider: providerColumnValue,
          email_address: normalizedEmail,
          provider_user_id: params.providerUserId ?? null,
          encrypted_refresh_token: params.encryptedCredentials,
          granted_scopes: params.grantedScopes,
          connection_status: "connected",
          ...(nonGmailSentinelExpiry ? { watch_expiration: nonGmailSentinelExpiry } : {}),
          updated_at: nowIso,
        },
        { onConflict: "user_id,provider,email_address" }
      )
      .select("id")
      .single();
  };

  const primary = await writeAttempt(params.provider);
  if (!primary.error && primary.data?.id) {
    return { id: primary.data.id };
  }

  // Fallback for pre-migration databases where check(provider in ('gmail')) is still active
  const errCode = primary.error?.code || "";
  const errMsg = primary.error?.message || "";
  if (
    params.provider !== "gmail" &&
    (errCode === "23514" || /provider_check|check constraint/i.test(errMsg))
  ) {
    const fallback = await writeAttempt("gmail");
    if (!fallback.error && fallback.data?.id) {
      return { id: fallback.data.id };
    }
    throw new Error(fallback.error?.message || "Failed to save mailbox account.");
  }

  throw new Error(primary.error?.message || "Failed to save mailbox account.");
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 3. Microsoft 365 & Outlook OAuth + Graph Mail Connector
 * ═══════════════════════════════════════════════════════════════════════════ */

const MICROSOFT_SCOPES = [
  "openid",
  "profile",
  "email",
  "offline_access",
  "User.Read",
  "Mail.Read",
];

export function is_microsoft_oauth_configured(): boolean {
  return Boolean(
    process.env.MICROSOFT_CLIENT_ID?.trim() &&
      process.env.MICROSOFT_CLIENT_SECRET?.trim()
  );
}

export function get_microsoft_redirect_uri(originFallback?: string): string {
  return (
    process.env.MICROSOFT_OAUTH_REDIRECT_URI?.trim() ||
    process.env.GOOGLE_OAUTH_REDIRECT_URI?.trim() ||
    `${(originFallback || "http://localhost:3000").replace(/\/$/, "")}/api/auth/google/callback`
  );
}

/**
 * Builds the Microsoft Identity Platform v2.0 OAuth URL using the `/common` tenant
 * so BOTH personal Outlook/Hotmail accounts AND corporate Microsoft 365 custom domains
 * (e.g. hr@company.com, info@company.com) can authenticate with 1 click.
 */
export function get_microsoft_auth_url(state: string, originFallback?: string): string {
  const clientId = process.env.MICROSOFT_CLIENT_ID?.trim();
  if (!clientId) {
    throw new Error("Microsoft sign-in is not configured on this server yet.");
  }
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: get_microsoft_redirect_uri(originFallback),
    response_mode: "query",
    scope: MICROSOFT_SCOPES.join(" "),
    state,
    prompt: "select_account",
  });
  return `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?${params.toString()}`;
}

interface MicrosoftTokenResponse {
  access_token?: string;
  refresh_token?: string;
  scope?: string;
  error?: string;
  error_description?: string;
}

/** Exchanges an authorization code for Microsoft Graph tokens and resolves the user's mailbox address. */
export async function exchange_microsoft_code_and_profile(
  code: string,
  originFallback?: string
): Promise<{
  accessToken: string;
  refreshToken: string;
  grantedScopes: string[];
  emailAddress: string;
  providerUserId: string | null;
}> {
  const clientId = process.env.MICROSOFT_CLIENT_ID?.trim();
  const clientSecret = process.env.MICROSOFT_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("Microsoft OAuth credentials are missing.");
  }

  const tokenRes = await fetch(
    "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: get_microsoft_redirect_uri(originFallback),
        grant_type: "authorization_code",
        scope: MICROSOFT_SCOPES.join(" "),
      }).toString(),
    }
  );

  const tokenJson = (await tokenRes.json()) as MicrosoftTokenResponse;
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(
      tokenJson.error_description || tokenJson.error || "Failed to exchange Microsoft authorization code."
    );
  }
  if (!tokenJson.refresh_token) {
    throw new Error("Microsoft did not return a refresh token. Please approve offline access and try again.");
  }

  const meRes = await fetch(
    "https://graph.microsoft.com/v1.0/me?$select=id,mail,userPrincipalName,otherMails",
    {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    }
  );
  if (!meRes.ok) {
    throw new Error("Connected to Microsoft, but could not read your mailbox profile.");
  }
  const me = (await meRes.json()) as {
    id?: string;
    mail?: string | null;
    userPrincipalName?: string | null;
    otherMails?: string[];
  };

  const emailAddress = (
    me.mail ||
    me.otherMails?.[0] ||
    me.userPrincipalName ||
    ""
  )
    .trim()
    .toLowerCase();

  if (!emailAddress || !emailAddress.includes("@")) {
    throw new Error("Could not determine a valid email address from your Microsoft account.");
  }

  const rawScopes = tokenJson.scope ? tokenJson.scope.split(" ").filter(Boolean) : MICROSOFT_SCOPES;
  const grantedScopes = ["strike_provider:outlook", ...rawScopes];

  return {
    accessToken: tokenJson.access_token,
    refreshToken: tokenJson.refresh_token,
    grantedScopes,
    emailAddress,
    providerUserId: me.id ?? null,
  };
}

async function refresh_microsoft_access_token(encryptedRefreshToken: string): Promise<{
  accessToken: string;
  rotatedEncryptedRefreshToken?: string;
}> {
  const clientId = process.env.MICROSOFT_CLIENT_ID?.trim();
  const clientSecret = process.env.MICROSOFT_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("MICROSOFT_OAUTH_NOT_CONFIGURED");
  }
  const refreshToken = decryptToken(encryptedRefreshToken);

  const res = await fetch("https://login.microsoftonline.com/common/oauth2/v2.0/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
      scope: MICROSOFT_SCOPES.join(" "),
    }).toString(),
  });

  const data = (await res.json()) as MicrosoftTokenResponse;
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || "MICROSOFT_TOKEN_REFRESH_FAILED");
  }

  return {
    accessToken: data.access_token,
    rotatedEncryptedRefreshToken:
      data.refresh_token && data.refresh_token !== refreshToken
        ? encryptToken(data.refresh_token)
        : undefined,
  };
}

interface GraphEmailAddress {
  emailAddress?: { name?: string; address?: string };
}

interface GraphMessage {
  id: string;
  conversationId?: string;
  subject?: string;
  bodyPreview?: string;
  body?: { contentType?: string; content?: string };
  from?: GraphEmailAddress;
  toRecipients?: GraphEmailAddress[];
  receivedDateTime?: string;
  hasAttachments?: boolean;
}

function format_graph_party(party?: GraphEmailAddress): string {
  const name = (party?.emailAddress?.name || "").trim();
  const addr = (party?.emailAddress?.address || "").trim();
  if (name && addr && name.toLowerCase() !== addr.toLowerCase()) {
    return `${name} <${addr}>`;
  }
  return addr || name || "Unknown Sender";
}

/**
 * Fetches latest or incremental Inbox messages from Microsoft Graph (Outlook / Microsoft 365).
 * Uses `cursorIso` (stored in email_accounts.history_id) to pull only messages newer than the last sync.
 */
export async function fetch_outlook_messages_page(params: {
  encryptedRefreshToken: string;
  cursorIso: string | null;
  maxMessages: number;
}): Promise<{
  messages: NormalizedSyncMessage[];
  checkpoint: string;
  rotatedEncryptedRefreshToken?: string;
}> {
  const { accessToken, rotatedEncryptedRefreshToken } = await refresh_microsoft_access_token(
    params.encryptedRefreshToken
  );

  const query = new URLSearchParams({
    $top: String(params.maxMessages),
    $orderby: "receivedDateTime desc",
    $select:
      "id,conversationId,subject,bodyPreview,body,from,toRecipients,receivedDateTime,hasAttachments",
  });

  // Incremental sync: fetch strictly emails received after our last committed ISO cursor
  if (params.cursorIso && Number.isFinite(Date.parse(params.cursorIso))) {
    const iso = new Date(Date.parse(params.cursorIso)).toISOString();
    query.set("$filter", `receivedDateTime gt ${iso}`);
  }

  const url = `https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?${query.toString()}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`MICROSOFT_GRAPH_FETCH_FAILED (${res.status}): ${errText.slice(0, 180)}`);
  }

  const json = (await res.json()) as { value?: GraphMessage[] };
  const items = json.value || [];

  let newestMs = params.cursorIso && Number.isFinite(Date.parse(params.cursorIso))
    ? Date.parse(params.cursorIso)
    : Date.now();

  const normalized: NormalizedSyncMessage[] = items.map((m) => {
    const receivedMs = m.receivedDateTime && Number.isFinite(Date.parse(m.receivedDateTime))
      ? Date.parse(m.receivedDateTime)
      : Date.now();
    if (receivedMs > newestMs) newestMs = receivedMs;

    const rawContent = m.body?.content || "";
    const isHtml = (m.body?.contentType || "").toLowerCase() === "html";
    const bodyText = isHtml
      ? convertHtmlToCleanText(rawContent)
      : decodeHtmlEntities(rawContent || m.bodyPreview || "").trim();
    const snippet = decodeHtmlEntities(m.bodyPreview || bodyText.slice(0, 220)).trim();

    return {
      provider_message_id: `ms-${m.id}`,
      thread_id: m.conversationId || null,
      sender: { raw: decodeHtmlEntities(format_graph_party(m.from)) },
      recipients: (m.toRecipients || []).map((r) => ({ raw: format_graph_party(r) })),
      subject: decodeHtmlEntities(m.subject || "(No Subject)"),
      snippet,
      body_text: bodyText || snippet,
      body_html: isHtml ? rawContent : null,
      received_at: new Date(receivedMs).toISOString(),
      has_attachments: Boolean(m.hasAttachments),
      labels: ["INBOX"],
    };
  });

  return {
    messages: normalized,
    checkpoint: new Date(newestMs).toISOString(),
    rotatedEncryptedRefreshToken,
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 4. Business Hosting & Webmail IMAP Connector (Hostinger, Zoho, Yahoo, etc.)
 * ═══════════════════════════════════════════════════════════════════════════ */

export function serialize_encrypted_imap_credentials(creds: ImapStoredCredentials): string {
  return encryptToken(JSON.stringify(creds));
}

export function parse_encrypted_imap_credentials(encrypted: string): ImapStoredCredentials {
  const parsed = JSON.parse(decryptToken(encrypted)) as ImapStoredCredentials;
  if (!parsed || parsed.kind !== "imap_v1" || !parsed.host || !parsed.email || !parsed.password) {
    throw new Error("INVALID_STORED_IMAP_CREDENTIALS");
  }
  return parsed;
}

/**
 * Auto-discovers a domain's real incoming mail servers from public DNS MX records
 * so users never have to know or type server hostnames or ports.
 */
export async function discover_mail_hosts_from_dns(domain: string): Promise<{
  detectedPreset: ImapPresetKey | null;
  oauthProviderHint: "google" | "microsoft" | null;
  hosts: string[];
}> {
  const cleanDomain = domain.trim().toLowerCase();
  if (!cleanDomain) {
    return { detectedPreset: null, oauthProviderHint: null, hosts: [] };
  }

  // Fast-path known consumer/webmail domains before DNS lookup
  if (/^(yahoo|ymail|rocketmail)\./i.test(cleanDomain) || cleanDomain === "aol.com") {
    return {
      detectedPreset: "yahoo",
      oauthProviderHint: null,
      hosts: cleanDomain === "aol.com" ? ["imap.aol.com"] : ["imap.mail.yahoo.com"],
    };
  }
  if (/^zoho(mail)?\.(in|com|eu|com\.au)$/i.test(cleanDomain)) {
    const tld = cleanDomain.replace(/^zoho(mail)?\./i, "");
    return {
      detectedPreset: "zoho",
      oauthProviderHint: null,
      hosts: [`imap.zoho.${tld}`, `imappro.zoho.${tld}`, "imap.zoho.in", "imap.zoho.com"],
    };
  }
  if (cleanDomain === "gmail.com" || cleanDomain === "googlemail.com") {
    return { detectedPreset: null, oauthProviderHint: "google", hosts: ["imap.gmail.com"] };
  }
  if (/^(outlook|hotmail|live|msn)\./i.test(cleanDomain)) {
    return { detectedPreset: null, oauthProviderHint: "microsoft", hosts: ["outlook.office365.com"] };
  }
  if (cleanDomain === "icloud.com" || cleanDomain === "me.com" || cleanDomain === "mac.com") {
    return { detectedPreset: "custom", oauthProviderHint: null, hosts: ["imap.mail.me.com"] };
  }

  let mxExchanges: string[] = [];
  try {
    const records = await Promise.race([
      dns.resolveMx(cleanDomain),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("DNS_TIMEOUT")), 2800)),
    ]);
    mxExchanges = [...records]
      .sort((a, b) => a.priority - b.priority)
      .map((r) => r.exchange.trim().toLowerCase().replace(/\.$/, ""))
      .filter(Boolean);
  } catch {
    // DNS lookup timed out or domain has no MX; fall back to standard imap.<domain> / mail.<domain>
  }

  const joined = mxExchanges.join(" ");

  if (/google\.com|googlemail\.com/i.test(joined)) {
    return {
      detectedPreset: null,
      oauthProviderHint: "google",
      hosts: ["imap.gmail.com"],
    };
  }
  if (/protection\.outlook\.com|mail\.eo\.outlook\.com|office365\.com/i.test(joined)) {
    return {
      detectedPreset: null,
      oauthProviderHint: "microsoft",
      hosts: ["outlook.office365.com"],
    };
  }
  if (/zoho\.in/i.test(joined)) {
    return {
      detectedPreset: "zoho",
      oauthProviderHint: null,
      hosts: ["imappro.zoho.in", "imap.zoho.in", "imappro.zoho.com", "imap.zoho.com"],
    };
  }
  if (/zoho\.eu/i.test(joined)) {
    return {
      detectedPreset: "zoho",
      oauthProviderHint: null,
      hosts: ["imappro.zoho.eu", "imap.zoho.eu", "imappro.zoho.com"],
    };
  }
  if (/zoho\.com\.au/i.test(joined)) {
    return {
      detectedPreset: "zoho",
      oauthProviderHint: null,
      hosts: ["imappro.zoho.com.au", "imap.zoho.com.au", "imappro.zoho.com"],
    };
  }
  if (/zoho\./i.test(joined)) {
    return {
      detectedPreset: "zoho",
      oauthProviderHint: null,
      hosts: ["imappro.zoho.com", "imap.zoho.com", "imappro.zoho.in", "imap.zoho.in"],
    };
  }
  if (/hostinger\./i.test(joined)) {
    return {
      detectedPreset: "hostinger",
      oauthProviderHint: null,
      hosts: ["imap.hostinger.com", "imap.titan.email"],
    };
  }
  if (/titan\.email/i.test(joined)) {
    return {
      detectedPreset: "hostinger",
      oauthProviderHint: null,
      hosts: ["imap.titan.email", "imap.hostinger.com"],
    };
  }
  if (/secureserver\.net/i.test(joined)) {
    return {
      detectedPreset: "godaddy",
      oauthProviderHint: null,
      hosts: ["imap.secureserver.net"],
    };
  }
  if (/yahoodns\.net|yahoo\.com/i.test(joined)) {
    return {
      detectedPreset: "yahoo",
      oauthProviderHint: null,
      hosts: ["imap.mail.yahoo.com"],
    };
  }
  if (/privateemail\.com/i.test(joined)) {
    return {
      detectedPreset: "custom",
      oauthProviderHint: null,
      hosts: ["mail.privateemail.com"],
    };
  }
  if (/messagingengine\.com/i.test(joined)) {
    return {
      detectedPreset: "custom",
      oauthProviderHint: null,
      hosts: ["imap.fastmail.com"],
    };
  }
  if (/icloud\.com/i.test(joined)) {
    return {
      detectedPreset: "custom",
      oauthProviderHint: null,
      hosts: ["imap.mail.me.com"],
    };
  }
  if (/rediffmailpro\.com/i.test(joined)) {
    return {
      detectedPreset: "custom",
      oauthProviderHint: null,
      hosts: ["imap.rediffmailpro.com"],
    };
  }

  // Generic cPanel / Plesk / self-hosted business domain
  const genericHosts: string[] = [`imap.${cleanDomain}`, `mail.${cleanDomain}`];
  for (const mx of mxExchanges.slice(0, 2)) {
    if (!genericHosts.includes(mx)) genericHosts.push(mx);
  }
  return {
    detectedPreset: "custom",
    oauthProviderHint: null,
    hosts: genericHosts,
  };
}

/** Translates low-level connection errors into clear, actionable everyday English (zero technical jargon). */
function humanize_imap_error(
  err: unknown,
  preset: ImapPresetKey,
  oauthProviderHint?: "google" | "microsoft" | null,
): string {
  const raw = err instanceof Error ? err.message : String(err);
  const responseText =
    typeof err === "object" && err !== null && "responseText" in err
      ? String((err as { responseText?: unknown }).responseText || "")
      : "";
  const combined = `${raw} ${responseText}`;

  if (oauthProviderHint === "google") {
    return "This email is hosted on Google Workspace / Gmail. Go back one step and tap 'Google / Gmail & Google Workspace' to connect it in 1 click without needing a password.";
  }
  if (oauthProviderHint === "microsoft") {
    return "This company email is hosted on Microsoft 365 / Outlook, which uses Microsoft sign-in instead of normal passwords. Go back one step and choose 'Microsoft Outlook & Microsoft 365'.";
  }

  if (/Application-specific password|app[- ]?password|WEBALERT/i.test(combined)) {
    return "Your email provider requires an App Password instead of your regular login password. Create an App Password in your email account's Security settings and paste it here.";
  }
  if (/IMAP.*disabled|enable IMAP/i.test(combined)) {
    return "Mail client access is turned off in your email account. Turn it on in your webmail settings (for Zoho Mail: Settings -> Mail Accounts -> IMAP Access) and try again.";
  }
  if (/AUTHENTICATIONFAILED|Invalid credentials|LOGIN failed|auth/i.test(combined)) {
    if (preset === "yahoo") {
      return "Yahoo rejected the password. Yahoo requires a 16-letter App Password from Yahoo Account Security -> Generate app password (your normal Yahoo password won't work).";
    }
    if (preset === "zoho") {
      return "Zoho Mail rejected the login. Double-check your email and password — if Two-Factor Authentication is active on Zoho, generate an App Password in Zoho Account -> Security -> App Passwords, and ensure Mail Client Access is enabled in Zoho Mail Settings.";
    }
    return "Your email provider rejected this email or password. Double-check both fields (if 2-Step Verification is active on your mailbox, paste an App Password instead).";
  }
  if (/ENOTFOUND|getaddrinfo/i.test(combined)) {
    return "We couldn't locate an active mail server for this email domain. Please check that the email address is spelled correctly.";
  }
  if (/ETIMEDOUT|ECONNREFUSED|timeout/i.test(combined)) {
    return "Your company's mail server took too long to respond. Please check your email address and try again in a moment.";
  }
  return "Could not connect to your mailbox. Please double-check your email address and password.";
}

async function try_single_imap_handshake(params: {
  host: string;
  port: number;
  secure: boolean;
  email: string;
  password: string;
}): Promise<void> {
  const client = new ImapFlow({
    host: params.host,
    port: params.port,
    secure: params.secure,
    ...(params.secure ? {} : { doSTARTTLS: true }),
    auth: {
      user: params.email,
      pass: params.password,
    },
    logger: false,
    connectionTimeout: 11_000,
    greetingTimeout: 8_000,
    socketTimeout: 16_000,
  });

  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX", { readOnly: true });
    lock.release();
    await client.logout().catch(() => {});
  } finally {
    client.close();
  }
}

/**
 * Verifies live read-only mailbox login before persisting an account.
 * Automatically discovers the exact provider & regional host via DNS MX records
 * (Zoho .in/.com/.eu/.au, Hostinger/Titan, GoDaddy, Yahoo, PrivateEmail, Fastmail,
 * cPanel imap.<domain>/mail.<domain>) and tries encrypted TLS (993, then 143 STARTTLS)
 * so users never have to configure server names or ports.
 */
export async function verify_and_resolve_imap_credentials(input: {
  preset: ImapPresetKey;
  email: string;
  password: string;
  host?: string;
  port?: number;
}): Promise<ImapStoredCredentials> {
  const cleanEmail = input.email.trim().toLowerCase();
  const cleanPassword = input.password.trim();

  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error("Please enter a valid email address (for example, hr@yourcompany.com).");
  }
  if (!cleanPassword) {
    throw new Error("Please enter your mailbox password or App Password.");
  }

  const domain = cleanEmail.split("@")[1] || "";
  const mxDiscovery = await discover_mail_hosts_from_dns(domain);
  const effectivePreset: ImapPresetKey =
    mxDiscovery.detectedPreset && mxDiscovery.detectedPreset !== "custom"
      ? mxDiscovery.detectedPreset
      : input.preset;
  const presetMeta = IMAP_PRESETS[effectivePreset] || IMAP_PRESETS.custom;

  // Prioritize DNS MX-discovered hosts first (most accurate for custom domains),
  // followed by explicit input host (if any) and preset regional fallbacks.
  const candidateHosts: string[] = [];
  const pushUnique = (h?: string) => {
    const clean = (h || "").trim().toLowerCase();
    if (clean && !candidateHosts.includes(clean)) candidateHosts.push(clean);
  };

  for (const h of mxDiscovery.hosts) pushUnique(h);
  if (input.host && input.host.trim()) pushUnique(input.host);
  pushUnique(presetMeta.host);
  for (const fb of presetMeta.fallbackHosts || []) pushUnique(fb);
  if (domain) {
    pushUnique(`imap.${domain}`);
    pushUnique(`mail.${domain}`);
  }

  let lastError: unknown = null;
  const isAuthFailure = (e: unknown) => {
    const msg = e instanceof Error ? e.message : String(e);
    const resp =
      typeof e === "object" && e !== null && "responseText" in e
        ? String((e as { responseText?: unknown }).responseText || "")
        : "";
    return /AUTHENTICATIONFAILED|Invalid credentials|LOGIN failed|app[- ]?password|WEBALERT|IMAP.*disabled/i.test(
      `${msg} ${resp}`,
    );
  };

  // Pass 1: Standard implicit SSL/TLS (993) across candidate hosts
  for (const candidateHost of candidateHosts.slice(0, 6)) {
    try {
      await try_single_imap_handshake({
        host: candidateHost,
        port: 993,
        secure: true,
        email: cleanEmail,
        password: cleanPassword,
      });
      return {
        kind: "imap_v1",
        preset: effectivePreset,
        host: candidateHost,
        port: 993,
        secure: true,
        email: cleanEmail,
        password: cleanPassword,
      };
    } catch (err) {
      lastError = err;
      // Note: for Zoho, wrong region (e.g. .com vs .in) returns AUTHENTICATIONFAILED,
      // so keep trying remaining regional Zoho hosts; stop early on single-host providers like Yahoo/Google
      if (isAuthFailure(err) && effectivePreset !== "zoho" && mxDiscovery.hosts.includes(candidateHost)) {
        break;
      }
    }
  }

  // Pass 2: STARTTLS (143) automatic fallback ONLY when 993 timed out / refused on a custom self-hosted server
  if (lastError && !isAuthFailure(lastError) && effectivePreset === "custom") {
    for (const candidateHost of candidateHosts.slice(0, 2)) {
      try {
        await try_single_imap_handshake({
          host: candidateHost,
          port: 143,
          secure: false,
          email: cleanEmail,
          password: cleanPassword,
        });
        return {
          kind: "imap_v1",
          preset: effectivePreset,
          host: candidateHost,
          port: 143,
          secure: false,
          email: cleanEmail,
          password: cleanPassword,
        };
      } catch (err) {
        lastError = err;
      }
    }
  }

  throw new Error(humanize_imap_error(lastError, effectivePreset, mxDiscovery.oauthProviderHint));
}

/**
 * Connects read-only via TLS IMAP, downloads either the latest 20 emails (initial connect)
 * or strictly new UIDs > lastUidCursor (incremental sync), parses RFC822 MIME bodies cleanly,
 * and returns normalized messages plus the updated highest-UID checkpoint.
 */
export async function fetch_imap_messages_page(params: {
  encryptedCredentials: string;
  lastUidCursor: string | null;
  maxMessages: number;
}): Promise<{
  messages: NormalizedSyncMessage[];
  checkpoint: string;
}> {
  const creds = parse_encrypted_imap_credentials(params.encryptedCredentials);
  const client = new ImapFlow({
    host: creds.host,
    port: creds.port,
    secure: creds.secure,
    ...(creds.secure ? {} : { doSTARTTLS: true }),
    auth: {
      user: creds.email,
      pass: creds.password,
    },
    logger: false,
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 25_000,
  });

  type RawFetchedRow = {
    uid: number;
    internalDate?: Date | string;
    source: Buffer;
  };

  const rawRows: RawFetchedRow[] = [];
  let highestSeenUid = Number(params.lastUidCursor);
  if (!Number.isFinite(highestSeenUid) || highestSeenUid < 0) {
    highestSeenUid = 0;
  }

  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX", { readOnly: true });
    try {
      const mailboxInfo = client.mailbox;
      const totalExists = typeof mailboxInfo === "object" && mailboxInfo ? mailboxInfo.exists : 0;
      const uidNext = typeof mailboxInfo === "object" && mailboxInfo && mailboxInfo.uidNext ? mailboxInfo.uidNext : 1;

      if (totalExists === 0) {
        const emptyCheckpoint = String(Math.max(highestSeenUid, uidNext - 1, 0));
        return { messages: [], checkpoint: emptyCheckpoint };
      }

      // Step 1: Collect target UIDs without issuing nested commands inside fetch()
      let targetUids: number[] = [];
      if (highestSeenUid > 0) {
        // Incremental sync: fetch UIDs strictly greater than our committed cursor
        for await (const item of client.fetch(
          `${highestSeenUid + 1}:*`,
          { uid: true },
          { uid: true }
        )) {
          if (typeof item.uid === "number" && item.uid > highestSeenUid) {
            targetUids.push(item.uid);
          }
        }
        targetUids.sort((a, b) => a - b);
        targetUids = targetUids.slice(0, params.maxMessages);
      } else {
        // Bounded initial sync: grab only the latest maxMessages (20) emails by sequence number
        const startSeq = Math.max(1, totalExists - params.maxMessages + 1);
        for await (const item of client.fetch(`${startSeq}:*`, { uid: true })) {
          if (typeof item.uid === "number") {
            targetUids.push(item.uid);
          }
        }
        targetUids.sort((a, b) => a - b);
      }

      if (targetUids.length === 0) {
        return {
          messages: [],
          checkpoint: String(Math.max(highestSeenUid, uidNext - 1, 0)),
        };
      }

      // Step 2: Stream raw RFC822 MIME source (capped at 512 KB per message so large attachments never spike RAM)
      const uidCsv = targetUids.join(",");
      for await (const msg of client.fetch(
        uidCsv,
        { uid: true, internalDate: true, source: { maxLength: 524_288 } },
        { uid: true }
      )) {
        if (typeof msg.uid === "number" && msg.uid > highestSeenUid) {
          highestSeenUid = msg.uid;
        }
        if (msg.source && Buffer.isBuffer(msg.source)) {
          rawRows.push({
            uid: msg.uid,
            internalDate: msg.internalDate,
            source: msg.source,
          });
        }
      }
    } finally {
      lock.release();
    }
    await client.logout().catch(() => {});
  } finally {
    client.close();
  }

  // Step 3: Parse collected RFC822 messages outside the IMAP lock using mailparser
  const normalized: NormalizedSyncMessage[] = [];
  for (const row of rawRows) {
    try {
      const parsed = await simpleParser(row.source, { skipImageLinks: true });
      const fromText = parsed.from?.text?.trim() || "Unknown Sender";
      const toList = Array.isArray(parsed.to)
        ? parsed.to.map((t) => ({ raw: t.text || "" }))
        : parsed.to?.text
          ? [{ raw: parsed.to.text }]
          : [{ raw: creds.email }];

      const htmlStr = typeof parsed.html === "string" ? parsed.html : "";
      const plainText = (parsed.text || "").trim();
      const bodyText = plainText
        ? decodeHtmlEntities(plainText)
        : htmlStr
          ? convertHtmlToCleanText(htmlStr)
          : "";
      const snippet = bodyText.replace(/\s+/g, " ").trim().slice(0, 220);

      const dateCandidate = parsed.date || (row.internalDate ? new Date(row.internalDate) : new Date());
      const receivedIso = Number.isFinite(dateCandidate.getTime())
        ? dateCandidate.toISOString()
        : new Date().toISOString();

      normalized.push({
        provider_message_id: `imap-uid-${row.uid}`,
        thread_id: parsed.inReplyTo || parsed.messageId || null,
        sender: { raw: decodeHtmlEntities(fromText) },
        recipients: toList,
        subject: decodeHtmlEntities(parsed.subject || "(No Subject)"),
        snippet,
        body_text: bodyText || snippet,
        body_html: htmlStr || null,
        received_at: receivedIso,
        has_attachments: (parsed.attachments?.length || 0) > 0,
        labels: ["INBOX"],
      });
    } catch (parseErr) {
      console.warn(`Skipping malformed IMAP MIME message UID ${row.uid}:`, parseErr);
    }
  }

  return {
    messages: normalized,
    checkpoint: String(highestSeenUid),
  };
}
