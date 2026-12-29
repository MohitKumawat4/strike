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
    hint: "Enter your full company email (such as hr@yourdomain.in) and your Hostinger mailbox password. Server settings are detected automatically.",
  },
  zoho: {
    key: "zoho",
    label: "Zoho Mail",
    shortLabel: "Zoho Mail",
    host: "imappro.zoho.in",
    fallbackHosts: [
      "imap.zoho.in",
      "imappro.zoho.com",
      "imap.zoho.com",
      "imappro.zoho.eu",
      "imap.zoho.eu",
      "imappro.zoho.com.au",
      "imap.zoho.com.au",
    ],
    port: 993,
    webmailUrl: "https://mail.zoho.com/",
    hint: "Make sure Mail Client Access is turned on in Zoho Mail Settings -> Mail Accounts. If you use 2-Step Verification on Zoho, paste a Zoho App Password.",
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
    hint: "Enter your GoDaddy email and password. (If your GoDaddy email opens inside Microsoft Outlook, go back one step and pick Microsoft Outlook & 365.)",
  },
  custom: {
    key: "custom",
    label: "Other Company Domain",
    shortLabel: "Other Company",
    host: "",
    port: 993,
    hint: "Just enter your company email (like hr@yourcompany.com or info@yourcompany.com) and password — Strike finds your company's mail server automatically.",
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
  // Extract the bare email address so custom mailbox display labels like
  // "💼 #1 Company (hello@softmorphic.com)" never break ?authuser= deep links
  const raw_mailbox = (params.mailboxEmail || "").trim();
  const mailbox = raw_mailbox.includes("@") ? extract_sender_email(raw_mailbox) : raw_mailbox;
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

/* ═══════════════════════════════════════════════════════════════════════════
 * Shared Sender Priority Rule Matching (VIP & Ignore)
 * Pure TypeScript — safe for Server, Web Client, and React Native
 * ═══════════════════════════════════════════════════════════════════════════ */

/** Normalizes any raw From header (`<a@b.com>`, `Name <a@b.com>`, `a@b.com`) to a lowercase email address. */
export function extract_sender_email(sender_raw?: string | null): string {
  if (!sender_raw) return "";
  // Decode common HTML entities around angle brackets before parsing
  const decoded = sender_raw
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"');
  const bracket_match = decoded.match(/<([^>]+)>/);
  const candidate = (bracket_match?.[1] || decoded).trim().toLowerCase();
  const email_match = candidate.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i);
  if (email_match) return email_match[0].toLowerCase();
  return sender_raw.replace(/[<>"]/g, "").trim().toLowerCase();
}

function normalize_rule_entry(entry: string): string {
  return entry.trim().toLowerCase().replace(/^<|>$/g, "");
}

/**
 * Evaluates a message's sender and subject against user VIP and Ignore lists.
 * VIP always takes precedence over Ignore rules if both somehow match.
 */
export function match_sender_priority_rules(params: {
  sender_raw?: string | null;
  subject?: string | null;
  vip_senders?: string[] | null;
  ignore_keywords?: string[] | null;
}): {
  sender_email: string;
  is_vip: boolean;
  is_ignored_sender: boolean;
  is_ignored_subject: boolean;
  matched_vip_entry: string | null;
  matched_ignore_entry: string | null;
} {
  const sender_email = extract_sender_email(params.sender_raw);
  const sender_domain = sender_email.includes("@")
    ? sender_email.split("@")[1] || ""
    : "";
  const raw_lower = (params.sender_raw || "").toLowerCase();
  const subject_lower = (params.subject || "").toLowerCase();

  let matched_vip_entry: string | null = null;
  for (const entry of params.vip_senders || []) {
    const norm = normalize_rule_entry(entry);
    if (!norm) continue;
    const without_at = norm.replace(/^@/, "");
    const exact_match = sender_email === without_at;
    const domain_match =
      !without_at.includes("@") &&
      sender_domain.length > 0 &&
      (sender_domain === without_at || sender_domain.endsWith(`.${without_at}`));
    const raw_match = norm.length >= 3 && raw_lower.includes(norm);
    if (exact_match || domain_match || raw_match) {
      matched_vip_entry = entry;
      break;
    }
  }

  const is_vip = matched_vip_entry !== null;
  let is_ignored_sender = false;
  let is_ignored_subject = false;
  let matched_ignore_entry: string | null = null;

  // VIP always overrides Ignore so critical contacts are never silenced
  if (!is_vip) {
    for (const entry of params.ignore_keywords || []) {
      const norm = normalize_rule_entry(entry);
      if (!norm) continue;
      const without_at = norm.replace(/^@/, "");
      const exact_sender = sender_email === without_at;
      const domain_or_addr_match =
        (norm.includes("@") || norm.includes(".")) &&
        ((sender_domain.length > 0 && sender_domain === without_at) ||
          sender_email.includes(norm));
      const raw_sender_match = norm.length >= 3 && raw_lower.includes(norm);
      const subject_match = subject_lower.includes(norm);

      if (exact_sender || domain_or_addr_match || raw_sender_match) {
        is_ignored_sender = true;
        if (!matched_ignore_entry) matched_ignore_entry = entry;
      }
      if (subject_match) {
        is_ignored_subject = true;
        if (!matched_ignore_entry) matched_ignore_entry = entry;
      }
      if (is_ignored_sender && is_ignored_subject) break;
    }
  }

  return {
    sender_email,
    is_vip,
    is_ignored_sender,
    is_ignored_subject,
    matched_vip_entry,
    matched_ignore_entry,
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * Per-Mailbox Custom Settings (Names, Numbers, Emojis & Delivery Modes)
 * Pure TypeScript — safe for Server, Web Client, and React Native
 * ═══════════════════════════════════════════════════════════════════════════ */

export type MailboxDeliveryMode = "all_non_spam" | "strict_important" | "mute_whatsapp";

export interface MailboxCustomSetting {
  label?: string;
  emoji?: string;
  number_tag?: string;
  delivery_mode?: MailboxDeliveryMode;
  updated_at?: string;
}

export type MailboxSettingsMap = Record<string, MailboxCustomSetting>;

export const MAILBOX_NAME_PRESETS = ["Primary", "Company", "Work", "Personal", "Secondary"] as const;
export const MAILBOX_NUMBER_PRESETS = ["1", "2", "3", "4", "5"] as const;
export const MAILBOX_EMOJI_PRESETS = ["⭐", "💼", "🏢", "🏠", "📬", "🔥", "📌", "💎", "🚀", "🛡️"] as const;

export function sanitize_mailbox_setting(raw: unknown): MailboxCustomSetting {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const label = typeof obj.label === "string" ? obj.label.trim().slice(0, 40) : "";
  const emoji = typeof obj.emoji === "string" ? obj.emoji.trim().slice(0, 16) : "";
  const number_tag =
    typeof obj.number_tag === "string"
      ? obj.number_tag.trim().replace(/^#+/, "").slice(0, 8)
      : "";
  const mode_raw = typeof obj.delivery_mode === "string" ? obj.delivery_mode : "";
  const delivery_mode: MailboxDeliveryMode =
    mode_raw === "strict_important" || mode_raw === "mute_whatsapp"
      ? mode_raw
      : "all_non_spam";
  const updated_at = typeof obj.updated_at === "string" ? obj.updated_at : undefined;

  return {
    ...(label ? { label } : {}),
    ...(emoji ? { emoji } : {}),
    ...(number_tag ? { number_tag } : {}),
    delivery_mode,
    ...(updated_at ? { updated_at } : {}),
  };
}

export function sanitize_mailbox_settings_map(raw: unknown): MailboxSettingsMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: MailboxSettingsMap = {};
  for (const [account_id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!account_id || !value || typeof value !== "object") continue;
    result[account_id] = sanitize_mailbox_setting(value);
  }
  return result;
}

export function get_mailbox_setting(
  notification_preferences: unknown,
  account_id?: string | null,
): MailboxCustomSetting {
  if (!account_id || !notification_preferences || typeof notification_preferences !== "object") {
    return { delivery_mode: "all_non_spam" };
  }
  const prefs = notification_preferences as Record<string, unknown>;
  const map = sanitize_mailbox_settings_map(prefs.mailbox_settings);
  return map[account_id] || { delivery_mode: "all_non_spam" };
}

/**
 * Formats a mailbox with its optional emoji, number tag, and custom label for display
 * across dashboard cards, email filters, reader headers, and WhatsApp alerts.
 */
export function format_mailbox_display_name(
  email_address?: string | null,
  setting?: MailboxCustomSetting | null,
  options?: { include_email?: boolean },
): string {
  const email = (email_address || "").trim();
  const emoji = setting?.emoji?.trim() || "";
  const number_tag = setting?.number_tag?.trim().replace(/^#+/, "") || "";
  const label = setting?.label?.trim() || "";

  const parts: string[] = [];
  if (emoji) parts.push(emoji);
  if (number_tag) parts.push(`#${number_tag}`);
  if (label) parts.push(label);

  if (parts.length === 0) {
    return email || "Connected mailbox";
  }

  const base = parts.join(" ");
  if (options?.include_email && email) {
    return `${base} (${email})`;
  }
  // If only emoji or number tag was added without a label, keep the email visible for clarity
  if (!label && email) {
    return `${base} · ${email}`;
  }
  return base;
}
