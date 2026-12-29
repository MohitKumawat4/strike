import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import { build_webmail_open_url } from '@/modules/email/providers/email-provider';
import { format_mailbox_display_name, get_mailbox_setting } from '@/shared/labels';

export const runtime = 'nodejs';
export const maxDuration = 60; // 60 seconds

/**
 * Validates the X-Hub-Signature-256 header sent by Meta to ensure the webhook payload
 * has not been tampered with and genuinely originates from Meta.
 */
function verifyMetaSignature(rawBody: string, signatureHeader: string | null, appSecret: string): boolean {
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const signature = signatureHeader.slice(7);
  const expectedSignature = crypto
    .createHmac('sha256', appSecret)
    .update(rawBody, 'utf8')
    .digest('hex');

  const signatureBuffer = Buffer.from(signature, 'hex');
  const expectedBuffer = Buffer.from(expectedSignature, 'hex');
  if (signatureBuffer.length !== expectedBuffer.length) {
    return false;
  }
  return crypto.timingSafeEqual(signatureBuffer, expectedBuffer);
}

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is required.');
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

// ─── Types ──────────────────────────────────────────────────────────────────

interface WhatsAppWebhookPayload {
  object: string;
  entry: Array<{
    id: string;
    changes: Array<{
      value: {
        messaging_product: string;
        metadata: {
          display_phone_number: string;
          phone_number_id: string;
        };
        contacts?: Array<{
          profile: { name: string };
          wa_id: string;
        }>;
        messages?: Array<{
          id: string;
          from: string;
          timestamp: string;
          type: string;
          text?: { body: string };
          button?: { payload: string; text: string };
          interactive?: {
            type: string;
            button_reply?: { id: string; title: string };
            list_reply?: { id: string; title: string; description?: string };
          };
        }>;
        statuses?: Array<{
          id: string;
          status: string;
          timestamp: string;
          recipient_id: string;
          errors?: Array<{ code: number; title: string; message: string }>;
        }>;
      };
      field: string;
    }>;
  }>;
}

// ─── GET: Meta Webhook Verification ──────────────────────────────────────────

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');

  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN;

  if (verifyToken && mode === 'subscribe' && token === verifyToken) {
    console.log('✅ WhatsApp webhook verified successfully');
    return new Response(challenge, { status: 200, headers: { 'Content-Type': 'text/plain' } });
  }

  console.warn('❌ WhatsApp webhook verification failed. Token mismatch or missing mode.');
  return NextResponse.json({ error: 'Verification failed' }, { status: 403 });
}

// ─── POST: Incoming Messages & Status Callbacks ──────────────────────────────

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const appSecret = process.env.META_APP_SECRET;

    // Verify Meta X-Hub-Signature-256 when META_APP_SECRET is configured
    if (!appSecret) return NextResponse.json({ error: "Webhook not configured" }, { status: 503 });
    {
      const signatureHeader = request.headers.get('x-hub-signature-256');
      if (!verifyMetaSignature(rawBody, signatureHeader, appSecret)) {
        console.warn('❌ WhatsApp webhook signature verification failed.');
        return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
      }
    }

    const body: WhatsAppWebhookPayload = JSON.parse(rawBody);

    if (body.object !== 'whatsapp_business_account') {
      return NextResponse.json({ status: 'ignored' }, { status: 200 });
    }

    const supabaseAdmin = getSupabaseAdmin();

    for (const entry of body.entry) {
      for (const change of entry.changes) {
        if (change.field !== 'messages') continue;

        const { value } = change;

        // Receipts can arrive before send acknowledgement; store and reconcile atomically.
        for (const status of value.statuses || []) {
          const { error } = await supabaseAdmin.rpc("strike_delivery_receipt", {
            p_provider: status.id, p_status: status.status,
            p_at: new Date(Number(status.timestamp) * 1000).toISOString(),
            p_error: status.errors?.[0]?.code?.toString() || null,
          });
          if (error) throw error;
        }

        // 2. Process Inbound Messages and Interactive Button Replies
        const messages = value.messages || [];
        for (const msg of messages) {
          const fromPhone = msg.from;
          const cleanFromDigits = fromPhone.replace(/\D/g, '');
          const msgId = msg.id;

          console.log(`📱 Inbound WhatsApp message from ${fromPhone}, type: ${msg.type}`);

          // 1. Locate user in user_settings matching phone number
          const { data: allSettings } = await supabaseAdmin
            .from('user_settings')
            .select('id, user_id, whatsapp_destination, notification_preferences')
            .not('whatsapp_destination', 'is', null);

          const matchedSettings = (allSettings || []).filter((s) => {
            const destDigits = (s.whatsapp_destination || '').replace(/\D/g, '');
            return (
              destDigits.length > 0 && destDigits === cleanFromDigits
            );
          });

          const matchedSetting = matchedSettings.length === 1 ? matchedSettings[0] : null;
          const userId = matchedSetting?.user_id;

          // 2. Open / Refresh 24-Hour Messaging Window, Send Activation Briefing & Flush Stacked Emails
          if (userId) {
            const buttonPayload =
              msg.button?.payload ||
              msg.interactive?.button_reply?.id ||
              msg.interactive?.list_reply?.id ||
              null;
            const inboundText =
              msg.text?.body ||
              msg.button?.text ||
              msg.interactive?.button_reply?.title ||
              msg.interactive?.list_reply?.title ||
              null;
            const { openWhatsApp24hWindow, flushStackedEmailAlerts, sendWhatsAppMessage } =
              await import('@/modules/whatsapp');
            const { runDeliveryOutbox } = await import('@/modules/whatsapp/outbox');

            // 1. Inspect existing 24-hour window state BEFORE refreshing it
            const existingPrefs = (matchedSetting.notification_preferences as Record<string, unknown>) || {};
            const existingExpiresAt =
              typeof existingPrefs.window_expires_at === 'string'
                ? Date.parse(existingPrefs.window_expires_at)
                : NaN;
            const wasWindowAlreadyOpen =
              existingPrefs.window_status === 'OPEN' &&
              Number.isFinite(existingExpiresAt) &&
              Date.now() < existingExpiresAt;

            // 2. Refresh 24-hour messaging window in database and system audit log
            await openWhatsApp24hWindow(supabaseAdmin, userId, fromPhone, inboundText);

            // 3. If the user had a pending requested multi-day digest (1d/2d/7d/important) waiting on interaction,
            //    deliver that exact digest immediately now that their 24h session is active!
            const pendingDigestPeriod =
              typeof existingPrefs.pending_digest_period === 'string'
                ? existingPrefs.pending_digest_period
                : null;

            const isExplicitActivationButton =
              buttonPayload === 'ACTIVATE_STREAM' ||
              buttonPayload === 'START_DAY' ||
              buttonPayload === 'VIEW_INBOX' ||
              buttonPayload === 'test_ack';

            const isExpandAction = Boolean(buttonPayload && buttonPayload.startsWith('expand_'));

            if (pendingDigestPeriod && !isExpandAction) {
              try {
                const { saveUserSettings } = await import('@/database/user-settings');
                await saveUserSettings(supabaseAdmin, {
                  user_id: userId,
                  notification_preferences: { pending_digest_period: null },
                });

                const hoursMap: Record<string, number> = { '1d': 24, '2d': 48, '7d': 168, important: 72 };
                const hoursBack = hoursMap[pendingDigestPeriod] || 24;
                const labelMap: Record<string, string> = {
                  '1d': "Today's Summary (Last 24 Hours)",
                  '2d': '2-Day Catch-Up Summary',
                  '7d': '7-Day Weekly Summary',
                  important: 'Most Important Emails Summary',
                };
                const sinceIso = new Date(Date.now() - hoursBack * 3600 * 1000).toISOString();

                let dq = supabaseAdmin
                  .from('email_messages')
                  .select('id, subject, snippet, received_at, sender, processing_status, summaries(summary_text), ai_results(category, importance)')
                  .eq('user_id', userId)
                  .neq('processing_status', 'DISCARDED')
                  .gte('received_at', sinceIso)
                  .order('received_at', { ascending: false })
                  .limit(10);

                const { data: digestRows } = await dq;
                const filteredRows = (digestRows || []).filter((r: Record<string, unknown>) => {
                  const ai = Array.isArray(r.ai_results) ? r.ai_results[0] : r.ai_results;
                  const cat = (ai as { category?: string } | null)?.category;
                  if (cat === 'spam' || cat === 'promotional') return false;
                  if (pendingDigestPeriod === 'important') {
                    return cat === 'important' || (((ai as { importance?: number } | null)?.importance ?? 0) >= 0.7);
                  }
                  return true;
                }).slice(0, 8);

                const { sanitize_plain_text, shorten_clean_text } = await import('@/shared/email-sanitizer');
                const { send_whatsapp_interactive_list } = await import('@/modules/whatsapp');

                if (filteredRows.length === 0) {
                  await sendWhatsAppMessage(
                    fromPhone,
                    'text',
                    { body: `📬 *${labelMap[pendingDigestPeriod] || 'Inbox Summary'}*\n\nNo important emails found in this period — you are completely caught up!` },
                    { user_id: userId }
                  );
                } else {
                  const dLines: string[] = [`📬 *${labelMap[pendingDigestPeriod] || 'Inbox Summary'} (${filteredRows.length})*`];
                  const lRows: Array<{ id: string; title: string; description: string }> = [];
                  for (const [idx, r] of filteredRows.entries()) {
                    const senderObj = r.sender as { raw?: string } | null;
                    const cleanSnd = shorten_clean_text(sanitize_plain_text(senderObj?.raw || 'Sender', { strip_markdown: true }).replace(/\n+/g, ' '), 55);
                    const cleanSub = shorten_clean_text(sanitize_plain_text(String(r.subject || '(No Subject)'), { strip_markdown: true }).replace(/\n+/g, ' '), 80);
                    const sumObj = Array.isArray(r.summaries) ? r.summaries[0] : r.summaries;
                    const sumTxt = shorten_clean_text(
                      sanitize_plain_text((sumObj as { summary_text?: string } | null)?.summary_text || String(r.snippet || ''), { strip_markdown: true }).replace(/\n+/g, ' '),
                      115
                    );
                    dLines.push(`*${idx + 1}. ${cleanSub}*\nFrom: ${cleanSnd}\n${sumTxt}`);
                    lRows.push({
                      id: `expand_${String(r.id)}`,
                      title: `${idx + 1}. ${cleanSub}`.slice(0, 24),
                      description: `${cleanSnd} — Tap for full brief`.slice(0, 72),
                    });
                  }
                  const dBody = shorten_clean_text(dLines.join('\n\n'), 975);
                  await send_whatsapp_interactive_list(fromPhone, dBody, 'Expand Any Email', lRows, { user_id: userId });
                }
              } catch (digestErr) {
                console.error('Error delivering pending digest:', digestErr);
              }
            }

            // Only send a catch-up briefing when reopening an inactive chat (without pending digest)
            // or when the user taps an explicit activation button — never on every "Hi" or Expand tap
            const shouldSendCatchupBriefing =
              !pendingDigestPeriod &&
              !isExpandAction &&
              (isExplicitActivationButton || (!wasWindowAlreadyOpen && msg.type === 'text'));

            if (shouldSendCatchupBriefing) {
              try {
                const { sanitize_plain_text, shorten_clean_text } = await import('@/shared/email-sanitizer');

                // Fetch non-discarded emails from the last 24 hours
                const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
                const { data: recentEmails } = await supabaseAdmin
                  .from('email_messages')
                  .select('id, subject, snippet, body_text, received_at, sender, processing_status')
                  .eq('user_id', userId)
                  .neq('processing_status', 'DISCARDED')
                  .gte('received_at', since)
                  .order('received_at', { ascending: false })
                  .limit(15);

                // Cross-check delivery_outbox so already-sent emails are NEVER sent again
                const candidateIds = (recentEmails || []).map((e) => e.id);
                let alreadySentIds = new Set<string>();
                if (candidateIds.length > 0) {
                  const { data: sentRows } = await supabaseAdmin
                    .from('delivery_outbox')
                    .select('message_id')
                    .eq('user_id', userId)
                    .in('message_id', candidateIds)
                    .in('status', ['accepted', 'delivered', 'sent']);
                  alreadySentIds = new Set((sentRows || []).map((r) => r.message_id));
                }

                const unsentEmails = (recentEmails || [])
                  .filter((e) => !alreadySentIds.has(e.id))
                  .slice(0, 5);

                // Plain, everyday language — never mention "24-hour window" to the user
                const lines: string[] = [
                  '⚡ *Strike Updates Connected*',
                  '',
                ];

                if (unsentEmails.length > 0) {
                  lines.push(`📬 *Unread Catch-Up (${unsentEmails.length} new email${unsentEmails.length === 1 ? '' : 's'}):*`);
                  lines.push('');
                  for (const [idx, em] of unsentEmails.entries()) {
                    const senderRaw =
                      typeof em.sender === 'object' && em.sender?.raw
                        ? em.sender.raw
                        : String(em.sender || 'Unknown');
                    const cleanSender = shorten_clean_text(
                      sanitize_plain_text(senderRaw, { strip_markdown: true }).replace(/\n+/g, ' '),
                      80
                    );
                    const cleanSubject = shorten_clean_text(
                      sanitize_plain_text(em.subject || '(No Subject)', { strip_markdown: true }).replace(/\n+/g, ' '),
                      120
                    );
                    const cleanSnippet = shorten_clean_text(
                      sanitize_plain_text(em.snippet || em.body_text || '', { strip_markdown: true }).replace(/\n+/g, ' '),
                      150
                    ) || 'Open in Gmail to read.';

                    lines.push(`*${idx + 1}. ${cleanSubject}*`);
                    lines.push(`From: ${cleanSender}`);
                    lines.push(cleanSnippet);
                    lines.push('');
                  }
                } else {
                  lines.push('You are all caught up! We will notify you as soon as a new important email arrives.');
                  lines.push('');
                }

                // Deliver clean catch-up briefing in WhatsApp
                await sendWhatsAppMessage(
                  fromPhone,
                  'text',
                  { body: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() },
                  { user_id: userId }
                );

                // Record each included email in delivery_outbox so it is never sent again
                if (unsentEmails.length > 0) {
                  const nowIso = new Date().toISOString();
                  const destPhone = matchedSetting.whatsapp_destination || fromPhone;
                  await supabaseAdmin.from('delivery_outbox').upsert(
                    unsentEmails.map((em) => ({
                      user_id: userId,
                      message_id: em.id,
                      destination: destPhone,
                      payload: { digest: true, emailMessageId: em.id },
                      status: 'delivered',
                      accepted_at: nowIso,
                      delivered_at: nowIso,
                      updated_at: nowIso,
                    })),
                    { onConflict: 'message_id' }
                  );
                }
              } catch (briefingErr) {
                console.error('Error sending catch-up briefing via WhatsApp:', briefingErr);
              }
            }

            // Handle Interactive Button & List Replies (e.g. "Expand Summary", "Mark Read", "Archive")
            if (msg.type === 'interactive' && (msg.interactive?.button_reply || msg.interactive?.list_reply)) {
              const buttonId = msg.interactive.button_reply?.id || msg.interactive.list_reply?.id || '';
              const buttonTitle = msg.interactive.button_reply?.title || msg.interactive.list_reply?.title || '';
              console.log(`🔘 Interactive action tapped: "${buttonTitle}" (ID: ${buttonId})`);

              // 1-Tap "Expand Summary": deliver full summary + extracted to-dos + Gmail link (₹0 free, zero images)
              if (buttonId.startsWith('expand_')) {
                const expandMsgId = buttonId.slice('expand_'.length);
                if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(expandMsgId)) {
                  const { data: fullMsg } = await supabaseAdmin
                    .from('email_messages')
                    .select('id, account_id, provider_message_id, subject, sender, snippet, body_text, body_html, received_at, summaries(summary_text, extracted_items)')
                    .eq('id', expandMsgId)
                    .eq('user_id', userId)
                    .maybeSingle();

                  if (fullMsg) {
                    const { extract_readable_email_body, format_email_timestamp, sanitize_plain_text, shorten_clean_text } =
                      await import('@/shared/email-sanitizer');
                    const [{ data: accRow }, { data: ownerSettings }] = await Promise.all([
                      supabaseAdmin
                        .from('email_accounts')
                        .select('email_address')
                        .eq('id', fullMsg.account_id)
                        .maybeSingle(),
                      supabaseAdmin
                        .from('user_settings')
                        .select('notification_preferences')
                        .eq('user_id', userId)
                        .maybeSingle(),
                    ]);
                    const mailboxSetting = get_mailbox_setting(
                      ownerSettings?.notification_preferences,
                      fullMsg.account_id,
                    );
                    const inboxDisplay = accRow?.email_address
                      ? format_mailbox_display_name(accRow.email_address, mailboxSetting, {
                          include_email: true,
                        })
                      : '';

                    const sumRec = Array.isArray(fullMsg.summaries) ? fullMsg.summaries[0] : fullMsg.summaries;
                    const fullSummary = sanitize_plain_text(
                      (sumRec as { summary_text?: string } | null)?.summary_text ||
                        extract_readable_email_body({
                          body_text: fullMsg.body_text,
                          body_html: fullMsg.body_html,
                          snippet: fullMsg.snippet,
                          strip_markdown: true,
                        }),
                      { strip_markdown: true }
                    );

                    const rawItems = (sumRec as { extracted_items?: unknown } | null)?.extracted_items;
                    const itemsArr = (Array.isArray(rawItems) ? rawItems : []) as Array<{ action?: string; deadline?: string }>;
                    const actionLines = itemsArr
                      .map((it) => {
                        const act = sanitize_plain_text(it.action || '', { strip_markdown: true }).replace(/\n+/g, ' ').trim();
                        if (!act) return '';
                        const due = it.deadline && it.deadline.toLowerCase() !== 'none' ? ` _(Due: ${it.deadline})_` : '';
                        return `• ${act}${due}`;
                      })
                      .filter(Boolean);

                    const senderRaw = (fullMsg.sender as { raw?: string } | null)?.raw || 'Unknown';
                    const cleanSnd = shorten_clean_text(sanitize_plain_text(senderRaw, { strip_markdown: true }).replace(/\n+/g, ' '), 90);
                    const cleanSub = shorten_clean_text(sanitize_plain_text(fullMsg.subject || '(No Subject)', { strip_markdown: true }).replace(/\n+/g, ' '), 160);
                    const timeStr = format_email_timestamp(fullMsg.received_at, 'Asia/Kolkata');

                    const expandedParts: string[] = [
                      '📖 *Full Email Summary*',
                      [
                        `*From:* ${cleanSnd}`,
                        inboxDisplay ? `*Inbox:* ${inboxDisplay}` : '',
                        timeStr ? `*Received:* ${timeStr}` : '',
                        `*Subject:* ${cleanSub}`,
                      ].filter(Boolean).join('\n'),
                      `*Detailed Summary:*\n${shorten_clean_text(fullSummary, 1600)}`,
                    ];

                    if (actionLines.length > 0) {
                      expandedParts.push(`*To-Do List:*\n${actionLines.join('\n')}`);
                    }
                    const openLink = build_webmail_open_url({
                      providerMessageId: fullMsg.provider_message_id,
                      mailboxEmail: accRow?.email_address,
                      subject: cleanSub,
                    });
                    if (openLink) {
                      expandedParts.push(`${openLink.label}: ${openLink.url}`);
                    }

                    await sendWhatsAppMessage(
                      fromPhone,
                      'text',
                      { body: expandedParts.join('\n\n').replace(/\n{3,}/g, '\n\n').trim() },
                      { user_id: userId }
                    );
                  }
                }
              }

              // Check for message action (read_, archive_, handled_)
              if (
                buttonId.startsWith('read_') ||
                buttonId.startsWith('archive_') ||
                buttonId.startsWith('handled_')
              ) {
                const msgIdPrefix = buttonId.replace(/^(read_|archive_|handled_)/, '');

                if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(msgIdPrefix)) continue;
                // 1. Locate the exact message owned by this recipient
                const { data: emailMsg } = await supabaseAdmin
                  .from('email_messages')
                  .select('id, account_id, provider_message_id')
                  .eq('id', msgIdPrefix)
                  .eq('user_id', userId)
                  .limit(1)
                  .maybeSingle();

                if (emailMsg) {
                  // 3. Perform 2-Way Sync to Gmail if account token exists
                  try {
                    const { data: account } = await supabaseAdmin
                      .from('email_accounts')
                      .select('encrypted_refresh_token')
                      .eq('id', emailMsg.account_id)
                      .single();

                    if (account?.encrypted_refresh_token && emailMsg.provider_message_id) {
                      const { modifyGmailMessage } = await import(
                        '@/modules/email/providers/gmail/gmail.client'
                      );

                      const isArchive =
                        buttonId.startsWith('archive_') || buttonId.startsWith('handled_');
                      await modifyGmailMessage(
                        account.encrypted_refresh_token,
                        emailMsg.provider_message_id,
                        {
                          removeLabelIds: isArchive ? ['UNREAD', 'INBOX'] : ['UNREAD'],
                        }
                      );
                      console.log(
                        `✅ Synced action to Gmail for message ${emailMsg.provider_message_id}`
                      );
                    }
                  } catch (gmailSyncErr) {
                    console.warn(
                      'Could not sync action to Gmail directly (may have readonly scope):',
                      gmailSyncErr
                    );
                  }

                  console.log(
                    `✅ Marked email message ${emailMsg.id} as processed via WhatsApp action`
                  );
                }
              }
            }

            // Flush stacked email alerts from last 24 hours and trigger outbox send
            const destinationPhone = matchedSetting.whatsapp_destination || fromPhone;
            const flushResult = await flushStackedEmailAlerts(
              supabaseAdmin,
              userId,
              destinationPhone
            );

            console.log(
              `🚀 Flushed ${flushResult.flushedCount} stacked email alert(s) for user ${userId}`
            );

            // Immediately drain outbox now that window is active
            await runDeliveryOutbox(supabaseAdmin, userId);
          }

          // Optional: Store inbound message in whatsapp_messages if table exists
          try {
            await supabaseAdmin.from('whatsapp_messages').insert([
              {
                wa_message_id: msgId,
                phone_number: fromPhone,
                direction: 'inbound',
                message_type: msg.type,
                text_body: msg.text?.body || msg.interactive?.button_reply?.title || null,
              },
            ]);
          } catch {
            // Table may not exist yet — non-fatal
          }
        }
      }
    }

    return NextResponse.json({ status: 'received' }, { status: 200 });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error('❌ Webhook error:', errorMsg);
    return NextResponse.json({ error: errorMsg }, { status: 500 });
  }
}
