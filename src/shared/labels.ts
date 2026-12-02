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
