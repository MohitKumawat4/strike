/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Clean Email Preview Formatter for WhatsApp
 *
 * Uses the portable src/shared/email-sanitizer.ts to guarantee zero invisible
 * Unicode spacers, zero tracking URL walls, zero image placeholders, and at
 * most one blank line (\n\n) between paragraphs.
 * ═══════════════════════════════════════════════════════════════════════════ */

import {
  extract_readable_email_body,
  format_email_timestamp,
  sanitize_plain_text,
  shorten_clean_text,
} from "@/shared/email-sanitizer";

export function formatEmailPreview(message: {
  sender?: { raw?: string };
  subject?: string;
  body_text?: string;
  body_html?: string;
  snippet?: string;
  has_attachments?: boolean;
  provider_message_id: string;
  mailbox_email?: string;
  received_at?: string;
  timezone?: string;
}): string {
  const cleanBody = extract_readable_email_body({
    body_text: message.body_text,
    body_html: message.body_html,
    snippet: message.snippet,
    strip_markdown: true,
  });

  const oneLine = (text: string, limit: number) =>
    shorten_clean_text(
      sanitize_plain_text(text, { strip_markdown: true }).replace(/\n+/g, " ").trim(),
      limit,
    );

  const senderLine = oneLine(message.sender?.raw || "Unknown sender", 120);
  const subjectLine = oneLine(message.subject || "(No subject)", 180);
  const receivedLabel = format_email_timestamp(message.received_at, message.timezone || "Asia/Kolkata");
  const bodyBlock =
    shorten_clean_text(cleanBody, 2400) || "No readable text. Open the email in Gmail.";

  const sections: string[] = [
    "📩 *New Email*",
    `👤 *From:* ${senderLine}`,
    ...(message.mailbox_email ? [`📬 *Inbox:* ${oneLine(message.mailbox_email, 120)}`] : []),
    ...(receivedLabel ? [`🕒 *Received:* ${receivedLabel}`] : []),
    `📌 *Subject:* ${subjectLine}`,
    "",
    bodyBlock,
  ];

  if (message.has_attachments) {
    sections.push("", "📎 Attachments are available in Gmail.");
  }

  sections.push(
    "",
    `🔗 Open in Gmail: https://mail.google.com/mail/u/0/#all/${encodeURIComponent(message.provider_message_id)}`,
  );

  // Guarantee at most one consecutive blank line across the entire WhatsApp message
  return sections
    .join("\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
