/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Shared Email & WhatsApp Typography Sanitizer
 *
 * Pure TypeScript (Web + React Native + Server). Fixes:
 * 1. Invisible Unicode spacers (\u034f, \u200b, \ufeff, \u00ad, etc.) that
 *    previously created 10+ empty lines in WhatsApp alerts.
 * 2. Long raw tracking URLs (utm_, al_imp=, lipi=, click., etc.) and image
 *    placeholders ([image: ...], [cid: ...], base64 URIs).
 * 3. Divider spam (-----, =====), repeated consecutive lines, and stray
 *    markdown control characters inside raw email bodies.
 * ═══════════════════════════════════════════════════════════════════════════ */

/** Invisible zero-width & filler characters commonly injected by marketing emails. */
const INVISIBLE_UNICODE_REGEX =
  /[\u034f\u00ad\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\u2800\u3164\ufeff\uffa0]/g;

/** Long URLs or known email click-tracking URLs that clutter WhatsApp readability. */
const TRACKING_OR_LONG_URL_REGEX =
  /https?:\/\/[^\s)>]+/gi;

/** Boilerplate footer lines that add noise without meaning. */
const FOOTER_NOISE_REGEX =
  /^(?:view (?:this )?(?:email )?in (?:your )?browser|unsubscribe|manage (?:your )?(?:email )?preferences|update preferences|sent from my (?:iphone|ipad|android)|read more:?\s*)$/i;

/**
 * Decodes common HTML named, decimal, and hex entities into clean UTF-8.
 */
export function decode_html_entities(input?: string | null): string {
  if (!input) return "";
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;|&#x27;|&lsquo;|&rsquo;|&#8216;|&#8217;/gi, "'")
    .replace(/&ldquo;|&rdquo;|&#8220;|&#8221;/gi, '"')
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&ndash;|&#8211;/gi, "–")
    .replace(/&mdash;|&#8212;/gi, "—")
    .replace(/&hellip;|&#8230;/gi, "…")
    .replace(/&bull;|&#8226;/gi, "•")
    .replace(/&copy;|&#169;/gi, "©")
    .replace(/&reg;|&#174;/gi, "®")
    .replace(/&trade;|&#8482;/gi, "™")
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : "";
    });
}

/**
 * Converts raw HTML email content into clean readable plain text.
 */
export function html_to_clean_text(html?: string | null): string {
  if (!html) return "";
  let text = html;

  // Strip non-visible HTML sections completely
  text = text.replace(/<(style|script|head|svg|noscript|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, "");
  text = text.replace(/<!--[\s\S]*?-->/g, "");
  // Strip quoted reply blockquotes so alerts focus on the newest message
  text = text.replace(/<blockquote\b[^>]*>[\s\S]*?<\/blockquote>/gi, "");

  // Convert structural breaks to newlines
  text = text.replace(/<\/(p|div|tr|h[1-6]|table|section|header|footer|article)>/gi, "\n");
  text = text.replace(/<(?:br|hr)\b[^>]*\/?>/gi, "\n");
  text = text.replace(/<li\b[^>]*>/gi, "\n• ");
  text = text.replace(/<\/li>/gi, "");

  // Strip all remaining HTML tags including empty fragment tags (<>, </>)
  text = text.replace(/<\/?[^>]*>/g, " ");

  return sanitize_plain_text(decode_html_entities(text));
}

/**
 * Formats an ISO email arrival timestamp into a crisp human-readable string
 * (e.g. "24 Dec 2026, 1:18 pm IST") in the user's preferred timezone.
 * Pure JS/Intl — safe for Web, Server, and React Native.
 */
export function format_email_timestamp(iso?: string | null, time_zone = "Asia/Kolkata"): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZone: time_zone,
      timeZoneName: "short",
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZone: "UTC",
      timeZoneName: "short",
    }).format(date);
  }
}

/**
 * Strips stray HTML tags (<br>, <hr>, <>, </>, <div>, <span>, etc.) that appear
 * inside plain-text email bodies or after entity decoding, while preserving
 * email addresses inside angle brackets like <name@example.com>.
 */
function strip_stray_html_tags(input: string): string {
  let out = input;
  // Remove hidden blocks and HTML comments if present
  out = out.replace(/<(style|script|head|svg|noscript|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, "");
  out = out.replace(/<!--[\s\S]*?-->/g, "");
  // Convert <br>, <hr>, and closing block tags into clean newlines
  out = out.replace(/<(?:br|hr)\b[^>]*\/?>/gi, "\n");
  out = out.replace(/<\/(?:p|div|tr|h[1-6]|table|section|header|footer|article|li)>/gi, "\n");
  out = out.replace(/<li\b[^>]*>/gi, "\n• ");
  // Remove empty React/HTML fragment tags (<>, </>)
  out = out.replace(/<\/?\s*>/g, "");
  // Remove standard HTML open/close/self-closing tags without touching <user@domain.com>
  out = out.replace(/<\/?[a-z][a-z0-9]*(?:\s+[^<>]*)?\/?>/gi, (match) =>
    match.includes("@") ? match : " ",
  );
  return out;
}

/**
 * Cleans plain email text by removing invisible spacers, stray HTML tags,
 * image artifacts, long tracking links, divider spam, duplicate consecutive
 * lines, and collapsing any multi-line gap strictly to at most one blank line (\n\n).
 */
export function sanitize_plain_text(raw?: string | null, options?: { strip_markdown?: boolean }): string {
  if (!raw) return "";

  let cleaned = decode_html_entities(raw);

  // 1. Cut off quoted email thread replies
  cleaned = cleaned.split(/\n(?:On .{1,200}wrote:|[- ]*Original Message[- ]*)/i)[0] || cleaned;

  // 2. Remove invisible Unicode spacers BEFORE tag/whitespace normalization
  cleaned = cleaned.replace(INVISIBLE_UNICODE_REGEX, "");

  // 2b. Strip stray HTML tags (<hr>, <br>, <>, </>, <div>, etc.) cleanly
  cleaned = strip_stray_html_tags(cleaned);

  // 3. Remove markdown images, image/CID placeholders, and inline base64 data URIs
  cleaned = cleaned.replace(/!\[[^\]]*\]\([^)]*\)/g, "");
  cleaned = cleaned.replace(/\[(?:image|cid|attachment):[^\]]*\]/gi, "");
  cleaned = cleaned.replace(/data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+/gi, "");

  // 4. Remove long tracking URLs and image URLs; keep short human-readable links only
  cleaned = cleaned.replace(TRACKING_OR_LONG_URL_REGEX, (url) => {
    const isImage = /\.(?:png|jpe?g|gif|webp|svg|ico)(\?|$)/i.test(url);
    const isTracking =
      url.length > 60 ||
      /[?&](?:utm_|al_imp|lipi|midToken|trk|mc_cid|mc_eid|fbclid|gclid)=/i.test(url) ||
      /\/(?:unsubscribe|track|click|qemail\/tc)\b/i.test(url);
    return isImage || isTracking ? "" : url;
  });

  // 5. Remove ASCII divider spam (-----, =====, _____, *****)
  cleaned = cleaned.replace(/^[\s\-=_*~•·]{4,}$/gm, "");

  // 6. Optional: strip stray markdown formatting chars when embedding inside WhatsApp messages
  if (options?.strip_markdown) {
    cleaned = cleaned.replace(/[*_`~]+/g, "");
  }

  // 7. Normalize line endings, trim every line, drop footer noise & consecutive duplicates
  const rawLines = cleaned.replace(/\r\n?/g, "\n").split("\n");
  const normalizedLines: string[] = [];
  let previousNonEmpty = "";

  for (const rawLine of rawLines) {
    const line = rawLine.replace(/[ \t]+/g, " ").trim();
    if (!line) {
      // Allow at most one blank line between paragraphs
      if (normalizedLines.length > 0 && normalizedLines[normalizedLines.length - 1] !== "") {
        normalizedLines.push("");
      }
      continue;
    }

    if (FOOTER_NOISE_REGEX.test(line)) continue;

    // Skip consecutive identical lines (prevents repetitive marketing link/alt-text loops)
    const fingerprint = line.toLowerCase();
    if (fingerprint === previousNonEmpty) continue;
    previousNonEmpty = fingerprint;

    normalizedLines.push(line);
  }

  // Remove trailing blank line if any
  while (normalizedLines.length > 0 && normalizedLines[normalizedLines.length - 1] === "") {
    normalizedLines.pop();
  }

  return normalizedLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Shortens text cleanly at a sentence or word boundary without breaking words mid-token.
 */
export function shorten_clean_text(text: string, max_length: number): string {
  if (text.length <= max_length) return text;
  const slice = text.slice(0, max_length - 1);
  const sentenceEnd = Math.max(slice.lastIndexOf(". "), slice.lastIndexOf("! "), slice.lastIndexOf("? "));
  if (sentenceEnd > max_length * 0.5) {
    return `${slice.slice(0, sentenceEnd + 1).trimEnd()}…`;
  }
  const wordEnd = slice.lastIndexOf(" ");
  return `${slice.slice(0, wordEnd > max_length * 0.5 ? wordEnd : max_length - 1).trimEnd()}…`;
}

/**
 * Produces clean, readable email text from either plain text, HTML, or snippet.
 */
export function extract_readable_email_body(input: {
  body_text?: string | null;
  body_html?: string | null;
  snippet?: string | null;
  strip_markdown?: boolean;
}): string {
  const plain = input.body_text?.trim() || "";
  if (plain.length > 0) {
    const looksLikeHtml = /<\/?(?:html|body|div|table|p|br|hr|style|span|td|tr|ul|ol|li|strong|a)\b/i.test(plain);
    const cleaned = looksLikeHtml
      ? html_to_clean_text(plain)
      : sanitize_plain_text(plain, { strip_markdown: input.strip_markdown });
    if (cleaned.length > 0) return cleaned;
  }
  if (input.body_html && input.body_html.trim().length > 0) {
    const cleanedHtml = html_to_clean_text(input.body_html);
    if (cleanedHtml.length > 0) return cleanedHtml;
  }
  return sanitize_plain_text(input.snippet || "", { strip_markdown: input.strip_markdown });
}
