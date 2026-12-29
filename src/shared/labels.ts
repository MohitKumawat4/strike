/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Plain-English User Labels (Zero Developer Leakage)
 *
 * Maps internal technical codes/categories into simple everyday English for
 * both Web and future React Native screens.
 * ═══════════════════════════════════════════════════════════════════════════ */

/** Maps internal email categories to simple everyday labels. */
export function get_category_label(category?: string | null): string {
  switch ((category || "").toLowerCase()) {
    case "important":
      return "Important";
    case "normal":
      return "Regular";
    case "promotional":
      return "Offers & Promos";
    case "spam":
      return "Spam";
    default:
      return "New";
  }
}

/** Maps internal WhatsApp delivery status to plain English. */
export function get_delivery_label(status?: string | null): string {
  switch ((status || "").toLowerCase()) {
    case "delivered":
    case "accepted":
    case "sent":
      return "Sent to WhatsApp";
    case "pending":
    case "sending":
      return "Sending soon";
    case "skipped":
      return "Not sent (paused)";
    case "failed":
    case "unknown":
      return "Could not send";
    default:
      return "In your inbox";
  }
}

/** Maps technical error codes to a plain-English summary for Admin dual-view logs. */
export function get_plain_error_summary(error_code?: string | null, layer?: string | null): string {
  const code = (error_code || "").toUpperCase();
  if (code.includes("WHATSAPP_DELIVERY_FAILED") || code.includes("PROVIDER_ACCEPTANCE")) {
    return "A WhatsApp alert could not be confirmed as delivered (the 24-hour chat window may have expired).";
  }
  if (code.includes("GMAIL_MESSAGES_UNAVAILABLE")) {
    return "One or more emails were deleted or moved in Gmail before sync completed.";
  }
  if (code.includes("CHECKPOINT_BYPASSED")) {
    return "A step was skipped based on the user's active filter or automation switches.";
  }
  if (code.includes("CREDITS_EXHAUSTED")) {
    return "Smart Summary paused because the user reached their plan's AI credit limit.";
  }
  if (code.includes("WHATSAPP_LIMIT")) {
    return "WhatsApp alerts paused because the user reached their plan's alert limit.";
  }
  if (layer === "ingestion") return "There was a temporary issue syncing new emails from Gmail.";
  if (layer === "delivery") return "There was an issue sending a WhatsApp alert.";
  if (layer === "triage" || layer === "summarization") {
    return "Smart Summary could not finish for this email, so the regular email text was kept.";
  }
  return "A background task ran into an unexpected problem.";
}

/* ═══════════════════════════════════════════════════════════════════════════
 * Multi-Provider Mailbox Presets, Plain-English Labels & Webmail Deep Links
 * (Pure TypeScript — safe for Server, Web Client, and React Native)
 * ═══════════════════════════════════════════════════════════════════════════ */

export type StrikeMailProvider = "gmail" | "outlook" | "imap";
export type ImapPresetKey = "hostinger" | "zoho" | "yahoo" | "godaddy" | "custom";

export interface ImapPresetMeta {
  key: ImapPresetKey;
  label: string;
  shortLabel: string;
  host: string;
  fallbackHosts?: string[];
  port: number;
  webmailUrl?: string;
  hint: string;
}

export const IMAP_PRESETS: Record<ImapPresetKey, ImapPresetMeta> = {
  hostinger: {
    key: "hostinger",
    label: "Hostinger / Titan Mail",
    shortLabel: "Hostinger",
    host: "imap.hostinger.com",
    fallbackHosts: ["imap.titan.email"],
    port: 993,
    webmailUrl: "https://mail.hostinger.com/",
    hint: "Enter your full company email (such as hr@yourdomain.in) and your Hostinger mailbox password.",
  },
  zoho: {
    key: "zoho",
    label: "Zoho Mail",
    shortLabel: "Zoho Mail",
    host: "imappro.zoho.in",
    fallbackHosts: ["imappro.zoho.com", "imap.zoho.in", "imap.zoho.com", "imappro.zoho.eu"],
    port: 993,
    webmailUrl: "https://mail.zoho.com/",
    hint: "Ensure IMAP Access is enabled in Zoho Mail Settings -> Mail Accounts -> IMAP. If 2-Step Verification is active, use a Zoho App Password.",
  },
  yahoo: {
    key: "yahoo",
    label: "Yahoo Mail",
    shortLabel: "Yahoo",
    host: "imap.mail.yahoo.com",
    port: 993,
    webmailUrl: "https://mail.yahoo.com/",
    hint: "Yahoo requires a 16-letter App Password from Yahoo Account Info -> Account Security -> Generate app password.",
  },
  godaddy: {
    key: "godaddy",
    label: "GoDaddy / Workspace Mail",
    shortLabel: "GoDaddy",
    host: "imap.secureserver.net",
    port: 993,
    hint: "For GoDaddy Workspace Email. If your GoDaddy mailbox opens inside Outlook, choose Microsoft 365 instead.",
  },
  custom: {
    key: "custom",
    label: "Other Company Domain",
    shortLabel: "Other Company",
    host: "",
    port: 993,
    hint: "Enter your company mail server (such as imap.yourcompany.com or mail.yourcompany.com) on port 993.",
  },
};

export function resolve_account_provider(account: {
  provider?: string | null;
  granted_scopes?: string[] | null;
}): StrikeMailProvider {
  if (account.provider === "outlook") return "outlook";
  if (account.provider === "imap") return "imap";
  const scopes = account.granted_scopes || [];
  if (scopes.some((s) => s === "strike_provider:outlook")) return "outlook";
  if (scopes.some((s) => s.startsWith("strike_provider:imap"))) return "imap";
  return "gmail";
}

export function resolve_imap_preset_from_scopes(grantedScopes?: string[] | null): ImapPresetKey | null {
  for (const s of grantedScopes || []) {
    if (s.startsWith("strike_provider:imap:")) {
      const key = s.split(":")[2] as ImapPresetKey;
      if (key in IMAP_PRESETS) return key;
    }
  }
  return null;
}

export function resolve_account_provider_label(account: {
  provider?: string | null;
  granted_scopes?: string[] | null;
  email_address?: string | null;
}): string {
  const kind = resolve_account_provider(account);
  const email = (account.email_address || "").toLowerCase();
  if (kind === "outlook") {
    return /@(outlook|hotmail|live|msn)\./i.test(email) ? "Outlook Mail" : "Microsoft 365";
  }
  if (kind === "imap") {
    const preset = resolve_imap_preset_from_scopes(account.granted_scopes);
    if (preset === "hostinger") return "Hostinger Mail";
    if (preset === "zoho") return "Zoho Mail";
    if (preset === "yahoo") return "Yahoo Mail";
    if (preset === "godaddy") return "GoDaddy Mail";
    return "Business Domain Mail";
  }
  return email.endsWith("@gmail.com") || email.endsWith("@googlemail.com")
    ? "Gmail"
    : "Google Workspace";
}

export function build_webmail_open_url(params: {
  providerMessageId?: string | null;
  threadId?: string | null;
  mailboxEmail?: string | null;
  provider?: string | null;
  grantedScopes?: string[] | null;
  subject?: string | null;
}): { label: string; url: string } | null {
  const msgId = params.providerMessageId || "";
  const mailbox = (params.mailboxEmail || "").trim();
  const detectedKind =
    msgId.startsWith("ms-")
      ? "outlook"
      : msgId.startsWith("imap-uid-")
        ? "imap"
        : resolve_account_provider({ provider: params.provider, granted_scopes: params.grantedScopes });

  if (detectedKind === "outlook") {
    const isPersonal = /@(outlook|hotmail|live|msn)\./i.test(mailbox);
    return {
      label: "Open in Outlook",
      url: isPersonal ? "https://outlook.live.com/mail/" : "https://outlook.office.com/mail/",
    };
  }

  if (detectedKind === "imap") {
    const preset = resolve_imap_preset_from_scopes(params.grantedScopes);
    if (preset && IMAP_PRESETS[preset]?.webmailUrl) {
      return {
        label: `Open ${IMAP_PRESETS[preset].shortLabel}`,
        url: IMAP_PRESETS[preset].webmailUrl!,
      };
    }
    if (mailbox.endsWith("@yahoo.com") || mailbox.includes("@yahoo.")) {
      return { label: "Open Yahoo Mail", url: "https://mail.yahoo.com/" };
    }
    return null;
  }

  const targetRef = params.threadId || msgId;
  const authBase = mailbox
    ? `https://mail.google.com/mail/?authuser=${encodeURIComponent(mailbox)}`
    : "https://mail.google.com/mail/u/0/";

  if (targetRef) {
    return {
      label: "Open in Gmail",
      url: `${authBase}#all/${encodeURIComponent(targetRef)}`,
    };
  }
  if (params.subject) {
    return {
      label: "Open in Gmail",
      url: `${authBase}#search/${encodeURIComponent(params.subject)}`,
    };
  }
  return null;
}
