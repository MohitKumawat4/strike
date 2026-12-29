import { match_sender_priority_rules } from "@/shared/labels";

export type PreFilterDecision = {
  shouldTriage: boolean;
  reason: string;
};

/** Fast, deterministic checks run before any model call to save AI tokens. */
export function preFilterEmail(input: {
  senderDomain?: string;
  sender?: string;
  subject: string;
  labels?: string[];
  vipSenders?: string[];
  ignoreKeywords?: string[];
}): PreFilterDecision {
  const labels = (input.labels || []).map((l) => l.toUpperCase());

  // 1. Always skip explicit Trash
  if (labels.includes("TRASH")) {
    return { shouldTriage: false, reason: "gmail_spam_or_trash_label" };
  }

  // 2. Evaluate user-defined VIP Senders & Ignore rules (sender email + subject)
  const rule_match = match_sender_priority_rules({
    sender_raw: input.sender,
    subject: input.subject,
    vip_senders: input.vipSenders,
    ignore_keywords: input.ignoreKeywords,
  });

  // VIP senders rescue trusted contacts even if Gmail falsely placed them in SPAM or Promotions
  if (rule_match.is_vip) {
    return { shouldTriage: true, reason: "vip_sender_override" };
  }

  // Ignore rules drop matching sender emails, domains, or subject keywords before any AI call
  if (rule_match.is_ignored_sender || rule_match.is_ignored_subject) {
    return {
      shouldTriage: false,
      reason: `user_ignore_keyword:${(rule_match.matched_ignore_entry || "sender").trim().toLowerCase()}`,
    };
  }

  // 3. Native Gmail Spam & Category Filtration (Zero AI tokens used)
  if (labels.includes("SPAM")) {
    return { shouldTriage: false, reason: "gmail_spam_or_trash_label" };
  }
  if (labels.includes("CATEGORY_PROMOTIONS")) {
    return { shouldTriage: false, reason: "gmail_promotions_label" };
  }
  if (labels.includes("CATEGORY_SOCIAL")) {
    return { shouldTriage: false, reason: "gmail_social_label" };
  }

  // 4. Unsubscribe / promotional pattern heuristics in subject
  if (/unsubscribe|view in browser/i.test(input.subject)) {
    return { shouldTriage: false, reason: "promotional_subject_pattern" };
  }

  // 5. Bulk marketing / newsletter sender heuristics
  // Intentionally allow noreply@, alerts@, notifications@, updates@ into AI triage so real
  // bank/UPI alerts, OTPs, flight/train tickets, order deliveries, and interview updates are never dropped blindly.
  if (input.sender && /(newsletter|marketing|promo|promotions|digest|deals|offers|mailer)@/i.test(input.sender)) {
    return { shouldTriage: false, reason: "bulk_marketing_sender_pattern" };
  }

  return { shouldTriage: true, reason: "requires_triage" };
}
