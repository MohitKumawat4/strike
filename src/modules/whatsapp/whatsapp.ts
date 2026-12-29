import { getPipelineControls } from "@/common/pipeline-controls";
import { saveUserSettings } from "@/database/user-settings";
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { decodeHtmlEntities } from '@/modules/email/ingestion/email-content';
import { build_webmail_open_url } from '@/modules/email/providers/email-provider';
import { format_email_timestamp, sanitize_plain_text, shorten_clean_text } from '@/shared/email-sanitizer';
import { sendGreetings24hTemplate } from './templates';

/**
 * WhatsApp Cloud Functions (2nd Gen) Client for Strike.
 * Dispatches outbound messages via the serverless GCP Cloud Function (whatsapp-send-mohit).
 */

function getSupabaseService() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is required.');
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

async function assertDeliveryEnabled(userId?: string | null) {
  if (!userId) return;
  const { data, error } = await getSupabaseService().from('user_settings').select('notification_preferences').eq('user_id', userId).maybeSingle();
  if (error) throw new Error('Could not verify WhatsApp controls.');
  if (!getPipelineControls(data?.notification_preferences).send_whatsapp) throw new Error('WHATSAPP_PAUSED');
}

function getCloudFunctionUrl(): string {
  return (
    process.env.GCP_WHATSAPP_SEND_URL ||
    'https://whatsapp-send-mohit-wqegdna3ra-uc.a.run.app'
  );
}

export type MessageType = 'text' | 'image' | 'video' | 'audio' | 'document' | 'template';

export interface SendMessageContent {
  body?: string;
  preview_url?: boolean;
  id?: string;
  link?: string;
  caption?: string;
  filename?: string;
}

export interface OutboundLogContext {
  user_id?: string | null;
  conversation_id?: string | null;
  text_body_override?: string | null;
  media_url_override?: string | null;
  extra?: Record<string, unknown>;
}

export class WhatsAppHttpError extends Error {
  constructor(public status: number, message: string, public metaCode?: string) { super(message); }
}

/**
 * Sends a WhatsApp message (Text, Media, or Template) via the GCP Cloud Function.
 */
export async function sendWhatsAppMessage(
  recipientPhone: string,
  messageType: MessageType,
  content: SendMessageContent,
  logCtx?: OutboundLogContext
) {
  await assertDeliveryEnabled(logCtx?.user_id);
  // Normalize phone number (strip whitespace and leading +)
  const cleanPhone = recipientPhone.replace(/[\s+-]/g, '');
  const functionUrl = getCloudFunctionUrl();

  const payload: Record<string, unknown> = {
    to: cleanPhone,
    type: messageType,
  };

  if (messageType === 'text') {
    if (!content.body) {
      throw new Error('Text messages require a body.');
    }
    payload.text = content.body;
  } else if (['image', 'video', 'audio', 'document'].includes(messageType)) {
    const mediaUrl = content.link || content.id;
    if (!mediaUrl) {
      throw new Error(`Either 'link' or 'id' must be provided for media type: ${messageType}`);
    }
    payload.media_url = mediaUrl;
    if (content.caption) payload.caption = content.caption;
  }

  const response = await fetch(functionUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(25000),
  });

  if (!response.ok) {
    const errorText = await response.text();
    let metaCode: string | undefined = undefined;
    try {
      const parsed = JSON.parse(errorText);
      if (parsed.error?.code) {
        metaCode = String(parsed.error.code);
      } else if (parsed.code) {
        metaCode = String(parsed.code);
      }
    } catch (e) {}

    console.error('❌ Cloud Function WhatsApp Send Error:', response.status, errorText);
    const { logLayerError } = await import("@/common/logging/layer-logger");
    await logLayerError({
      layer: "delivery",
      severity: "error",
      errorCode: metaCode ? `WHATSAPP_HTTP_${metaCode}` : `WHATSAPP_HTTP_${response.status}`,
      errorMessage: `WhatsApp Cloud Function failed (${response.status}): ${errorText}`,
      userId: logCtx?.user_id,
      messageId: logCtx?.extra?.message_id as string | undefined,
      technicalDetails: { operation: "send", status: response.status },
    });
    throw new WhatsAppHttpError(response.status, `WhatsApp request failed (${response.status})`, metaCode);
  }

  const result = await response.json();
  if (logCtx) {
    // Email sends are durably recorded by the delivery outbox.
  }

  return result;
}

/**
 * Sends a WhatsApp Template Message via GCP Cloud Function.
 */
export async function sendWhatsAppTemplate(
  recipientPhone: string,
  templateName: string,
  languageCode: string = 'en_US',
  components?: Array<Record<string, unknown>>,
  logCtx?: OutboundLogContext
) {
  await assertDeliveryEnabled(logCtx?.user_id);
  const cleanPhone = recipientPhone.replace(/[\s+-]/g, '');
  const functionUrl = getCloudFunctionUrl();

  const payload: Record<string, unknown> = {
    to: cleanPhone,
    type: 'template',
    template_name: templateName,
    template_language: languageCode,
    ...(components && components.length > 0 ? { template_components: components } : {}),
  };

  const response = await fetch(functionUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(25000),
  });

  if (!response.ok) {
    const errorText = await response.text();
    let metaCode: string | undefined = undefined;
    try {
      const parsed = JSON.parse(errorText);
      if (parsed.error?.code) {
        metaCode = String(parsed.error.code);
      } else if (parsed.code) {
        metaCode = String(parsed.code);
      }
    } catch (e) {}

    console.error('❌ Cloud Function WhatsApp Template Error:', response.status, errorText);
    const { logLayerError } = await import("@/common/logging/layer-logger");
    await logLayerError({
      layer: "delivery",
      severity: "error",
      errorCode: metaCode ? `WHATSAPP_TEMPLATE_HTTP_${metaCode}` : `WHATSAPP_TEMPLATE_HTTP_${response.status}`,
      errorMessage: `WhatsApp Template dispatch failed (${response.status}): ${errorText}`,
      userId: logCtx?.user_id,
      technicalDetails: { templateName, status: response.status, recipient: cleanPhone },
    });
    throw new WhatsAppHttpError(response.status, `Cloud Function WhatsApp Template Error (${response.status}): ${errorText}`, metaCode);
  }

  const result = await response.json();
  if (logCtx) {
    // Email sends are durably recorded by the delivery outbox.
  }

  return result;
}

/**
 * Reads Super Admin's global out-of-window template policy from `audit_logs`.
 * Defaults strictly to `false` (OFF) during the 7-day free trial phase so Strike
 * never incurs per-email Utility template charges when a user's 24h window is closed.
 */
export async function get_unlimited_template_delivery_policy(db: SupabaseClient): Promise<boolean> {
  try {
    const { data } = await db
      .from('audit_logs')
      .select('metadata')
      .eq('action', 'WHATSAPP_DELIVERY_POLICY_UPDATED')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    const meta = (data?.metadata || {}) as Record<string, unknown>;
    return meta.unlimited_template_delivery === true;
  } catch {
    return false;
  }
}

/**
 * Sends a native Meta Graph API Interactive message (Reply Buttons or List Drawer)
 * inside an open 24-hour window at ₹0 cost with ZERO images (preventing phone gallery spam).
 * Automatically falls back to plain text via sendWhatsAppMessage if direct Meta Graph
 * credentials are absent or if an interactive formatting constraint is hit.
 */
export async function send_meta_interactive_message(
  recipientPhone: string,
  interactivePayload: Record<string, unknown>,
  fallbackBodyText: string,
  logCtx?: OutboundLogContext
) {
  await assertDeliveryEnabled(logCtx?.user_id);
  const cleanPhone = recipientPhone.replace(/[\s+-]/g, '');
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (token && phoneNumberId) {
    try {
      const response = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: cleanPhone,
          type: 'interactive',
          interactive: interactivePayload,
        }),
        signal: AbortSignal.timeout(20000),
      });

      if (response.ok) {
        return await response.json();
      }

      const errText = await response.text();
      // If Meta rejected specifically due to 24h window closed (131047), surface it cleanly
      if (errText.includes('131047')) {
        throw new WhatsAppHttpError(response.status, `Meta 24h window closed: ${errText}`, '131047');
      }
      console.warn('Meta interactive message fallback to text:', response.status, errText);
    } catch (err) {
      if (err instanceof WhatsAppHttpError && err.metaCode === '131047') {
        throw err;
      }
      console.warn('Direct Meta interactive send failed, falling back to plain text:', err);
    }
  }

  return sendWhatsAppMessage(recipientPhone, 'text', { body: fallbackBodyText }, logCtx);
}

/**
 * Sends a zero-image native WhatsApp Interactive Reply Buttons message (up to 3 buttons).
 * Tapping any button sends an inbound webhook to Strike and silently refreshes the 24h window.
 */
export async function sendWhatsAppInteractiveButtons(
  recipientPhone: string,
  bodyText: string,
  buttons: Array<{ id: string; title: string }>,
  headerText?: string,
  footerText?: string,
  _imageUrl?: string,
  logCtx?: OutboundLogContext
) {
  const safeButtons = buttons.slice(0, 3).map((b, idx) => ({
    type: 'reply',
    reply: {
      id: String(b.id || `btn_${idx}`).slice(0, 200),
      // Meta strictly caps interactive reply button titles at 20 characters
      title: String(b.title || 'Select').trim().slice(0, 20),
    },
  }));

  if (safeButtons.length === 0) {
    return sendWhatsAppMessage(recipientPhone, 'text', { body: bodyText }, logCtx);
  }

  const interactivePayload: Record<string, unknown> = {
    type: 'button',
    ...(headerText ? { header: { type: 'text', text: headerText.slice(0, 60) } } : {}),
    body: { text: bodyText.slice(0, 1024) },
    ...(footerText ? { footer: { text: footerText.slice(0, 60) } } : {}),
    action: { buttons: safeButtons },
  };

  return send_meta_interactive_message(recipientPhone, interactivePayload, bodyText, logCtx);
}

/**
 * Sends a zero-image native WhatsApp Interactive List Drawer message (2 to 10 items).
 * Ideal for batched multi-email alerts and multi-day digests: zero gallery images, ₹0 in-window cost.
 */
export async function send_whatsapp_interactive_list(
  recipientPhone: string,
  bodyText: string,
  buttonLabel: string,
  rows: Array<{ id: string; title: string; description?: string }>,
  logCtx?: OutboundLogContext
) {
  const safeRows = rows.slice(0, 10).map((r, idx) => ({
    id: String(r.id || `row_${idx}`).slice(0, 200),
    // Meta caps list row title at 24 chars and description at 72 chars
    title: String(r.title || `Email #${idx + 1}`).trim().slice(0, 24),
    ...(r.description ? { description: String(r.description).trim().slice(0, 72) } : {}),
  }));

  if (safeRows.length === 0) {
    return sendWhatsAppMessage(recipientPhone, 'text', { body: bodyText }, logCtx);
  }

  const interactivePayload: Record<string, unknown> = {
    type: 'list',
    body: { text: bodyText.slice(0, 1024) },
    action: {
      button: String(buttonLabel || 'Expand Email').trim().slice(0, 20),
      sections: [
        {
          title: 'Tap to read full brief',
          rows: safeRows,
        },
      ],
    },
  };

  return send_meta_interactive_message(recipientPhone, interactivePayload, bodyText, logCtx);
}

/**
 * High-level Strike Email Alert Dispatcher.
 * Formats AI triage, summary, and action items, and sends via the GCP Cloud Function.
 */
export interface StrikeEmailAlertParams {
  recipientPhone: string;
  sender?: string;
  mailboxEmail?: string;
  receivedAt?: string;
  timezone?: string;
  providerMessageId?: string;
  subject: string;
  summaryText: string;
  rawPreviewText?: string;
  category?: string;
  importance?: number;
  actionItems?: Array<{ action: string; deadline?: string; assignee?: string }>;
  emailMessageId: string;
  userId?: string;
  isWindowClosed?: boolean;
  gmailLabels?: string[];
  includeActionItems?: boolean;
  includeGmailLabels?: boolean;
  fullBodyLength?: number;
  batch_started_at?: string;
  deliver_after?: string;
  bypass_hold?: boolean;
  delivery_mode?: string;
}

/**
 * Formats a raw email "From" header cleanly for compact WhatsApp readability:
 * prefers the clean display name (e.g. "Amit Saini via LinkedIn") so long
 * auto-generated addresses don't wrap onto multiple clickable lines, falling
 * back to the bare email address if no display name is present.
 */
function format_compact_sender(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = sanitize_plain_text(raw, { strip_markdown: true }).replace(/\n+/g, ' ').trim();
  if (!cleaned) return undefined;
  const match = cleaned.match(/^"?([^"<]+?)"?\s*<([^>]+)>$/);
  if (match) {
    const displayName = match[1].trim();
    const emailAddr = match[2].trim();
    return shorten_clean_text(displayName || emailAddr, 90);
  }
  return shorten_clean_text(cleaned.replace(/^<|>$/g, ''), 90);
}

export async function sendStrikeEmailAlert(params: StrikeEmailAlertParams) {
  // Reserve "Urgent Email" strictly for genuinely time-critical emergencies (>= 0.92)
  const isUrgent = (params.importance ?? 0) >= 0.92 || params.category?.toUpperCase() === 'URGENT';
  const headerBadge = isUrgent ? '🚨 *Urgent Email*' : '⚡ *New Email Summary*';

  // Sanitize sender, inbox, subject, and summary through shared V2 sanitizer (zero HTML tags or junk chars)
  const cleanSender = format_compact_sender(params.sender);
  const cleanMailbox = params.mailboxEmail
    ? shorten_clean_text(sanitize_plain_text(params.mailboxEmail, { strip_markdown: true }).replace(/\n+/g, ' '), 120)
    : undefined;
  const receivedLabel = format_email_timestamp(params.receivedAt, params.timezone || 'Asia/Kolkata');
  const cleanSubject = shorten_clean_text(
    sanitize_plain_text(params.subject || '(No Subject)', { strip_markdown: true }).replace(/\n+/g, ' '),
    180
  );
  let cleanSummary = sanitize_plain_text(params.summaryText || '', { strip_markdown: true });
  cleanSummary = cleanSummary.replace(/^(Executive\s+summary|Summary|Brief):\s*/i, '').trim();

  // If the 24-hour user messaging window is closed, free-form text messages will fail (Meta Error 131047).
  // We must fallback to using an approved WhatsApp template to deliver the notification.
  if (params.isWindowClosed) {
    const { formatTemplateComponents, WHATSAPP_TEMPLATES } = await import('./templates');
    const template = WHATSAPP_TEMPLATES.URGENT_EMAIL_ALERT;
    
    // URGENT_EMAIL_ALERT requires exactly 3 single-line variables: sender, subject, summary
    const singleLineSummary = cleanSummary
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim() || 'Important email received — open Strike to view details.';
    const components = formatTemplateComponents(template, [
      (cleanSender || 'Unknown').substring(0, 50),
      cleanSubject.substring(0, 50),
      singleLineSummary.substring(0, 150), // Keep concise & single-line for Meta template limits
    ]);
    
    return sendWhatsAppTemplate(
      params.recipientPhone,
      template.name,
      template.language,
      components,
      {
        user_id: params.userId,
        extra: { message_id: params.emailMessageId },
      }
    );
  }

  // Keep WhatsApp metadata clean and scannable: no noisy Category or Gmail Labels lines
  const metaLines: string[] = [
    cleanSender ? `*From:* ${cleanSender}` : '',
    cleanMailbox ? `*Inbox:* ${cleanMailbox}` : '',
    receivedLabel ? `*Received:* ${receivedLabel}` : '',
    `*Subject:* ${cleanSubject}`,
  ].filter(Boolean);

  // Sanitize optional action items list so they can either be appended or trigger the Expand button
  const valid_action_items = (params.actionItems || [])
    .map((item) => {
      const clean_action = sanitize_plain_text(item.action || '', { strip_markdown: true }).replace(/\n+/g, ' ').trim();
      if (!clean_action) return '';
      const clean_deadline = item.deadline
        ? sanitize_plain_text(item.deadline, { strip_markdown: true }).replace(/\n+/g, ' ').trim()
        : '';
      return clean_deadline ? `• ${clean_action} _(Due: ${clean_deadline})_` : `• ${clean_action}`;
    })
    .filter(Boolean);

  // Check whether this is a long email or carries hidden action items that benefit from a 1-tap "Expand Summary" button
  const isLongOrExpandable =
    !params.rawPreviewText &&
    Boolean(params.emailMessageId) &&
    (cleanSummary.length > 220 ||
      (params.fullBodyLength ?? 0) > 450 ||
      (params.includeActionItems !== true && valid_action_items.length > 0));

  const displaySummary =
    isLongOrExpandable && cleanSummary.length > 220
      ? shorten_clean_text(cleanSummary, 215)
      : cleanSummary;

  const sections: string[] = [
    headerBadge,
    metaLines.join('\n'),
    `*Summary:*\n${displaySummary}`,
  ];

  if (params.includeActionItems === true && valid_action_items.length > 0) {
    sections.push(`*Action Items:*\n${valid_action_items.join('\n')}`);
  }

  const openLink = build_webmail_open_url({
    providerMessageId: params.providerMessageId,
    mailboxEmail: params.mailboxEmail,
    subject: cleanSubject,
  });
  if (openLink) {
    sections.push(`${openLink.label}: ${openLink.url}`);
  }

  // Strict final typography normalization: trim line tails and collapse any 3+ newlines to exactly one blank line (\n\n)
  const messageText = (params.rawPreviewText
    ? sanitize_plain_text(params.rawPreviewText)
    : sections.join('\n\n')
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // For long emails inside the free 24h window, attach a zero-image 1-tap "Expand Summary" button
  // (tapping it delivers the complete summary + to-dos AND silently refreshes the user's 24h window)
  if (isLongOrExpandable && messageText.length <= 980) {
    return sendWhatsAppInteractiveButtons(
      params.recipientPhone,
      messageText,
      [{ id: `expand_${params.emailMessageId}`, title: 'Expand Summary' }],
      undefined,
      undefined,
      undefined,
      {
        user_id: params.userId,
        text_body_override: messageText,
        extra: { message_id: params.emailMessageId },
      }
    );
  }

  return sendWhatsAppMessage(
    params.recipientPhone,
    'text',
    { body: messageText },
    {
      user_id: params.userId,
      text_body_override: messageText,
      extra: { message_id: params.emailMessageId },
    }
  );
}

/**
 * Combines 2+ emails held during the 30-second (max 2-min) debounce window into ONE
 * zero-image WhatsApp summary digest with 1-tap Expand controls (₹0 inside 24h window,
 * or 1 single low-cost Utility template if outside 24h window when unlimited templates are ON).
 */
export async function send_strike_batched_digest(
  items: StrikeEmailAlertParams[],
  options: { isWindowClosed: boolean; userId?: string }
) {
  if (items.length === 0) {
    throw new Error('Cannot send empty batched digest.');
  }
  if (items.length === 1) {
    return sendStrikeEmailAlert({ ...items[0], isWindowClosed: options.isWindowClosed });
  }

  const recipientPhone = items[0].recipientPhone;

  // Out-of-window fallback: send 1 single low-cost Utility template covering the whole batch
  if (options.isWindowClosed) {
    const { formatTemplateComponents, WHATSAPP_TEMPLATES } = await import('./templates');
    const template = WHATSAPP_TEMPLATES.URGENT_EMAIL_ALERT;
    const sendersPreview = items
      .slice(0, 2)
      .map((it) => format_compact_sender(it.sender) || 'Sender')
      .join(', ');
    const senderLabel = items.length > 2 ? `${sendersPreview} +${items.length - 2}` : sendersPreview;
    const subjectLabel = `${items.length} new important emails`;
    const topGist = items
      .slice(0, 2)
      .map((it, idx) => `${idx + 1}) ${sanitize_plain_text(it.subject || '', { strip_markdown: true }).replace(/\n+/g, ' ').trim()}`)
      .join(' · ');

    const components = formatTemplateComponents(template, [
      senderLabel.slice(0, 50),
      subjectLabel.slice(0, 50),
      (topGist || 'Tap below to view your email summaries.').slice(0, 150),
    ]);

    return sendWhatsAppTemplate(recipientPhone, template.name, template.language, components, {
      user_id: options.userId,
    });
  }

  // Inside free 24-hour window: build 1 clean zero-image digest + native Expand selector
  const cardBlocks: string[] = [`📬 *${items.length} New Email Summaries*`];
  const listRows: Array<{ id: string; title: string; description: string }> = [];

  for (const [idx, it] of items.slice(0, 10).entries()) {
    const cleanSender = format_compact_sender(it.sender) || 'Unknown';
    const cleanSubject = shorten_clean_text(
      sanitize_plain_text(it.subject || '(No Subject)', { strip_markdown: true }).replace(/\n+/g, ' '),
      85
    );
    const cleanInbox = it.mailboxEmail ? ` · ${it.mailboxEmail}` : '';
    const timeLabel = format_email_timestamp(it.receivedAt, it.timezone || 'Asia/Kolkata');
    const shortGist = shorten_clean_text(
      sanitize_plain_text(it.summaryText || '', { strip_markdown: true })
        .replace(/^(Executive\s+summary|Summary|Brief):\s*/i, '')
        .replace(/\n+/g, ' ')
        .trim(),
      115
    );

    cardBlocks.push(
      `*${idx + 1}. ${cleanSubject}*\nFrom: ${cleanSender}${cleanInbox}${timeLabel ? `\nReceived: ${timeLabel}` : ''}\n${shortGist}`
    );

    listRows.push({
      id: `expand_${it.emailMessageId}`,
      title: `${idx + 1}. ${cleanSubject}`.slice(0, 24),
      description: `${cleanSender} — Tap for full summary`.slice(0, 72),
    });
  }

  let bodyText = cardBlocks.join('\n\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  // Meta caps interactive message body at 1,024 chars
  if (bodyText.length > 980) {
    bodyText = shorten_clean_text(bodyText, 975);
  }

  // 2–3 emails: 1-tap reply buttons right below message; 4–10 emails: sleek list drawer
  if (items.length <= 3) {
    return sendWhatsAppInteractiveButtons(
      recipientPhone,
      bodyText,
      items.map((it, idx) => ({
        id: `expand_${it.emailMessageId}`,
        title: `Expand #${idx + 1}`,
      })),
      undefined,
      undefined,
      undefined,
      { user_id: options.userId, text_body_override: bodyText }
    );
  }

  return send_whatsapp_interactive_list(
    recipientPhone,
    bodyText,
    'Expand Any Email',
    listRows,
    { user_id: options.userId, text_body_override: bodyText }
  );
}

/**
 * Re-opens or refreshes the 24-hour customer messaging window for a user upon receiving an inbound WhatsApp message.
 */
export async function openWhatsApp24hWindow(
  supabase: ReturnType<typeof getSupabaseService>,
  userId: string,
  fromPhone: string,
  inboundText?: string | null
): Promise<void> {
  try {
    const { data: userSettings, error: settingsError } = await supabase
      .from('user_settings')
      .select('id, notification_preferences')
      .eq('user_id', userId)
      .maybeSingle();

    if (settingsError) throw settingsError;
    if (!userSettings) return;

    const existingPrefs = (userSettings.notification_preferences as Record<string, unknown>) || {};
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);

    const { error: saveError } = await saveUserSettings(supabase, { user_id: userId, notification_preferences: {
      last_inbound_at: now.toISOString(), window_status: 'OPEN', window_expires_at: expiresAt.toISOString(),
      last_inbound_text: inboundText || existingPrefs.last_inbound_text || null,
    }});
    if (saveError) throw saveError;

    // Record system audit event
    await supabase.from('system_events').insert({
      user_id: userId,
      event_type: 'WHATSAPP_WINDOW_OPENED',
      entity_type: 'user_settings',
      entity_id: userSettings.id,
      severity: 'info',
      payload: {
        from_phone: fromPhone,
        inbound_text: inboundText,
        window_expires_at: expiresAt.toISOString(),
      },
      occurred_at: now.toISOString(),
    });
  } catch (err) {
    throw err;
  }
}

/**
 * Flushes and delivers all stacked / pending high-priority email alerts from the last 24 hours to the user on WhatsApp.
 */
export async function flushStackedEmailAlerts(
  supabase: ReturnType<typeof getSupabaseService>, userId: string, recipientPhone: string,
): Promise<{ flushedCount: number; messagesDelivered: string[] }> {
  // Only flush emails that actually reached delivery. Never generate AI work from a reply.
  const { data: settings, error: settingsError } = await supabase.from('user_settings').select('notification_preferences, whatsapp_destination').eq('user_id', userId).maybeSingle();
  if (settingsError || !getPipelineControls(settings?.notification_preferences).send_whatsapp || settings?.whatsapp_destination?.replace(/\D/g, '') !== recipientPhone.replace(/\D/g, '')) return { flushedCount: 0, messagesDelivered: [] };
  // Reply handling never sends inline; scheduled workers claim the durable outbox.
  await supabase.from('delivery_outbox').update({status:'pending',error_code:null,error_message:null})
    .eq('user_id',userId).eq('status','failed').eq('error_code','131047').throwOnError();
  return { flushedCount: 0, messagesDelivered: [] };
}

/**
 * Checks all users for 24-hour windows that are about to expire (within 1 hour)
 * and sends the GREETINGS_24H_WINDOW template to prompt a reply and reset the window.
 */
export async function checkAndRenew24hWindows(db: SupabaseClient): Promise<{ processed: number; sent: number }> {
  // Find users with an OPEN window expiring in less than 1 hour (but not already expired)
  const now = new Date();
  const oneHourFromNow = new Date(now.getTime() + 60 * 60 * 1000);

  const { data: users, error } = await db
    .from('user_settings')
    .select('user_id, whatsapp_destination, notification_preferences')
    .not('whatsapp_destination', 'is', null);

  if (error || !users) return { processed: 0, sent: 0 };

  let sent = 0;
  for (const user of users) {
    const prefs = (user.notification_preferences as Record<string, unknown>) || {};
    if (!prefs.window_expires_at || prefs.window_status !== 'OPEN') continue;

    const expiresAt = new Date(prefs.window_expires_at as string);
    // If it expires within the next 1 hour, and we haven't already marked it as PROMPTED
    if (expiresAt > now && expiresAt <= oneHourFromNow) {
      try {
        await sendGreetings24hTemplate(user.whatsapp_destination, "there");
        
        // Mark as prompted so we don't spam them every minute for the last hour
        await db.from('user_settings').update({
          notification_preferences: {
            ...prefs,
            window_status: 'PROMPTED'
          }
        }).eq('user_id', user.user_id);
        
        sent++;
      } catch (err) {
        console.error(`Failed to send 24h renewal template to ${user.user_id}:`, err);
      }
    } else if (expiresAt <= now) {
      // It has fully expired, mark as closed
      await db.from('user_settings').update({
        notification_preferences: {
          ...prefs,
          window_status: 'CLOSED'
        }
      }).eq('user_id', user.user_id);
    }
  }

  return { processed: users.length, sent };
}

/**
 * Dispatches a non-fatal Strike Intelligence lifecycle notice to a user's WhatsApp
 * (new WhatsApp connection, new mailbox connected, trial day reminders, quota alerts,
 * or admin +7d trial / suspension updates). Never throws into caller flows.
 */
export async function send_strike_lifecycle_whatsapp(
  db: SupabaseClient,
  userId: string,
  bodyText: string,
  options?: { phoneOverride?: string; fallbackToWelcomeTemplate?: boolean; displayName?: string }
): Promise<boolean> {
  try {
    let phone = options?.phoneOverride?.trim() || '';
    if (!phone) {
      const { data: settings } = await db
        .from('user_settings')
        .select('whatsapp_destination')
        .eq('user_id', userId)
        .maybeSingle();
      phone = (settings?.whatsapp_destination || '').trim();
    }
    if (!phone) return false;

    const cleanBody = bodyText.replace(/\n{3,}/g, '\n\n').trim();
    try {
      await sendWhatsAppMessage(phone, 'text', { body: cleanBody }, { user_id: userId });
      return true;
    } catch (textErr) {
      if (options?.fallbackToWelcomeTemplate) {
        try {
          const { sendWelcomeOnboardingTemplate } = await import('./templates');
          await sendWelcomeOnboardingTemplate(phone, options.displayName || 'there', { user_id: userId });
          return true;
        } catch (tplErr) {
          console.warn('Lifecycle WhatsApp template fallback skipped:', tplErr);
        }
      }
      console.warn('Lifecycle WhatsApp text skipped (window may be closed):', textErr);
      return false;
    }
  } catch (err) {
    console.warn('send_strike_lifecycle_whatsapp error:', err);
    return false;
  }
}

/**
 * Sends a WhatsApp confirmation whenever a user connects a new Gmail, Google Workspace,
 * Microsoft 365, or Business Domain (Hostinger/Zoho/Yahoo) mailbox to Strike.
 */
export async function notify_mailbox_connected_whatsapp(
  db: SupabaseClient,
  params: { userId: string; emailAddress: string; providerLabel: string; connectedAtIso?: string }
): Promise<boolean> {
  const timestampLabel =
    format_email_timestamp(params.connectedAtIso || new Date().toISOString(), 'Asia/Kolkata') ||
    new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  const body = [
    '📬 *New Mailbox Connected to Strike Intelligence*',
    '',
    `• *Mailbox:* ${params.emailAddress}`,
    `• *Provider:* ${params.providerLabel}`,
    `• *Connected at:* ${timestampLabel}`,
    '',
    'Strike is now watching this inbox and will send short summaries of important emails right here.',
  ].join('\n');

  return send_strike_lifecycle_whatsapp(db, params.userId, body);
}
