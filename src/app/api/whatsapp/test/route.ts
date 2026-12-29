import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient, createSupabaseAdminClient } from "@/database/supabase/server";
import { saveUserSettings } from "@/database/user-settings";
import { get_user_subscription } from "@/modules/billing/credits.service";
import { sanitize_plain_text, shorten_clean_text } from "@/shared/email-sanitizer";
import {
  sendGreetings24hTemplate,
  sendWelcomeOnboardingTemplate,
  sendWhatsAppInteractiveButtons,
  sendWhatsAppMessage,
  send_whatsapp_interactive_list,
} from "@/modules/whatsapp";

export const runtime = "nodejs";

const SUMMARY_DIGEST_COOLDOWN_MS = 24 * 60 * 60 * 1000; // Strict 1-per-24h anti-abuse cap
const WELCOME_TEMPLATE_COOLDOWN_MS = 24 * 60 * 60 * 1000; // Strict 1-per-24h cap on paid welcome templates
const inFlightTemplateLocks = new Set<string>();

function format_wait_label(remainingMs: number): string {
  const hrs = Math.floor(remainingMs / 3_600_000);
  const mins = Math.max(1, Math.ceil((remainingMs % 3_600_000) / 60_000));
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      action?: string;
      period?: "1d" | "2d" | "7d" | "important";
      schedule?: "manual" | "daily" | "every_2d" | "weekly";
      destinationPhone?: string;
    };

    const adminDb = createSupabaseAdminClient();

    // Account Status & Trial Quota Gate for any action that dispatches WhatsApp messages
    let activeSubscription: Awaited<ReturnType<typeof get_user_subscription>>["subscription"] = null;
    if (body.action !== "save_digest_schedule") {
      const [{ data: profile }, subInfo] = await Promise.all([
        adminDb.from("user_profiles").select("status").eq("user_id", user.id).maybeSingle(),
        get_user_subscription(adminDb, user.id),
      ]);
      activeSubscription = subInfo.subscription;

      if (profile?.status === "suspended") {
        return NextResponse.json(
          { error: "Your account is currently paused." },
          { status: 403 }
        );
      }
      if (subInfo.usage?.is_trial_expired) {
        return NextResponse.json(
          { error: "Your free trial has ended. Summary alerts are paused." },
          { status: 403 }
        );
      }
      if (
        activeSubscription &&
        activeSubscription.whatsapp_alerts_used >= activeSubscription.whatsapp_alerts_allocated
      ) {
        return NextResponse.json(
          { error: "You have reached your free trial WhatsApp alert limit." },
          { status: 403 }
        );
      }
    }

    // On-demand or scheduled Summary Digest dispatcher (1-day, 2-day, 7-day, or Most Important)
    if (body.action === "send_digest" || body.action === "save_digest_schedule") {
      const { data: settingsRow } = await adminDb
        .from("user_settings")
        .select("whatsapp_destination, notification_preferences, updated_at")
        .eq("user_id", user.id)
        .maybeSingle();

      const prefs = (settingsRow?.notification_preferences || {}) as Record<string, unknown>;
      const phone = (body.destinationPhone || settingsRow?.whatsapp_destination || "").trim();

      if (body.schedule) {
        await saveUserSettings(adminDb, {
          user_id: user.id,
          notification_preferences: {
            digest_schedule: body.schedule,
            digest_default_period: body.period || "1d",
          },
          updated_at: new Date().toISOString(),
        });
        if (body.action === "save_digest_schedule") {
          return NextResponse.json({
            success: true,
            message: "Saved your automatic summary digest schedule.",
          });
        }
      }

      if (!phone) {
        return NextResponse.json(
          { error: "Add your WhatsApp number in Settings first so Strike knows where to send your summary." },
          { status: 400 }
        );
      }

      // In-process burst guard blocks rapid double-clicks / scripted parallel requests
      if (inFlightTemplateLocks.has(user.id)) {
        return NextResponse.json(
          { error: "A summary request is already being sent. Please wait a moment." },
          { status: 429 }
        );
      }

      inFlightTemplateLocks.add(user.id);
      try {
        const lastDigestIso =
          typeof prefs.last_digest_sent_at === "string" ? prefs.last_digest_sent_at : null;
        const lastDigestMs = lastDigestIso ? Date.parse(lastDigestIso) : NaN;
        if (Number.isFinite(lastDigestMs) && Date.now() - lastDigestMs < SUMMARY_DIGEST_COOLDOWN_MS) {
          const remainingMs = SUMMARY_DIGEST_COOLDOWN_MS - (Date.now() - lastDigestMs);
          return NextResponse.json(
            {
              error: `Summary Digests can only be sent once per 24 hours. Your next summary unlocks in ${format_wait_label(remainingMs)}.`,
              last_digest_sent_at: lastDigestIso,
              next_available_at: new Date(lastDigestMs + SUMMARY_DIGEST_COOLDOWN_MS).toISOString(),
            },
            { status: 429 }
          );
        }

        const period = body.period || "1d";
        const windowExpiresMs =
          typeof prefs.window_expires_at === "string" ? Date.parse(prefs.window_expires_at) : NaN;
        const isWindowOpen =
          prefs.window_status === "OPEN" &&
          Number.isFinite(windowExpiresMs) &&
          Date.now() < windowExpiresMs;

        // Atomic Compare-And-Swap claim BEFORE calling Meta (prevents cross-container spam races)
        const nowIso = new Date().toISOString();
        const claimedPrefs: Record<string, unknown> = {
          ...prefs,
          last_digest_sent_at: nowIso,
          last_digest_period: period,
          ...(!isWindowOpen ? { pending_digest_period: period } : {}),
        };

        let claimQuery = adminDb
          .from("user_settings")
          .update({
            notification_preferences: claimedPrefs,
            updated_at: nowIso,
          })
          .eq("user_id", user.id);

        if (settingsRow?.updated_at) {
          claimQuery = claimQuery.eq("updated_at", settingsRow.updated_at);
        }

        const { data: claimedRows, error: claimErr } = await claimQuery.select("user_id");
        if (claimErr || !claimedRows || claimedRows.length === 0) {
          return NextResponse.json(
            { error: "Summary Digest already triggered for today." },
            { status: 429 }
          );
        }

        const nextAvailableAt = new Date(Date.parse(nowIso) + SUMMARY_DIGEST_COOLDOWN_MS).toISOString();

        try {
          // If the chat session isn't currently active, send a single Utility prompt template whose 1-tap button
          // silently activates the free session and delivers the requested multi-day digest!
          if (!isWindowOpen) {
            const firstName = user.email ? user.email.split("@")[0] : "there";
            await sendGreetings24hTemplate(phone, firstName, { user_id: user.id });

            if (activeSubscription) {
              await adminDb
                .from("user_subscriptions")
                .update({
                  whatsapp_alerts_used: activeSubscription.whatsapp_alerts_used + 1,
                  updated_at: new Date().toISOString(),
                })
                .eq("id", activeSubscription.id);
            }

            return NextResponse.json({
              success: true,
              mode: "prompt_sent",
              last_digest_sent_at: nowIso,
              next_available_at: nextAvailableAt,
              message: "Summary card sent to your WhatsApp — tap 'Ready for Briefing' in WhatsApp to expand the full list!",
            });
          }

          // Active session: deliver the zero-image multi-email digest directly for ₹0
          const hoursMap: Record<string, number> = { "1d": 24, "2d": 48, "7d": 168, important: 72 };
          const labelMap: Record<string, string> = {
            "1d": "Today's Summary (Last 24 Hours)",
            "2d": "2-Day Catch-Up Summary",
            "7d": "7-Day Weekly Summary",
            important: "Most Important Emails Summary",
          };
          const sinceIso = new Date(Date.now() - (hoursMap[period] || 24) * 3600 * 1000).toISOString();

          const { data: digestRows } = await adminDb
            .from("email_messages")
            .select("id, subject, snippet, received_at, sender, processing_status, summaries(summary_text), ai_results(category, importance)")
            .eq("user_id", user.id)
            .neq("processing_status", "DISCARDED")
            .gte("received_at", sinceIso)
            .order("received_at", { ascending: false })
            .limit(12);

          const filteredRows = (digestRows || [])
            .filter((r: Record<string, unknown>) => {
              const ai = Array.isArray(r.ai_results) ? r.ai_results[0] : r.ai_results;
              const cat = (ai as { category?: string } | null)?.category;
              if (cat === "spam" || cat === "promotional") return false;
              if (period === "important") {
                return cat === "important" || (((ai as { importance?: number } | null)?.importance ?? 0) >= 0.7);
              }
              return true;
            })
            .slice(0, 8);

          if (filteredRows.length === 0) {
            await sendWhatsAppMessage(
              phone,
              "text",
              {
                body: `📬 *${labelMap[period]}*\n\nNo important emails found in this time range — your inbox is all clear!`,
              },
              { user_id: user.id }
            );
          } else {
            const dLines: string[] = [`📬 *${labelMap[period]} (${filteredRows.length})*`];
            const lRows: Array<{ id: string; title: string; description: string }> = [];
            for (const [idx, r] of filteredRows.entries()) {
              const senderObj = r.sender as { raw?: string } | null;
              const cleanSnd = shorten_clean_text(
                sanitize_plain_text(senderObj?.raw || "Sender", { strip_markdown: true }).replace(/\n+/g, " "),
                55
              );
              const cleanSub = shorten_clean_text(
                sanitize_plain_text(String(r.subject || "(No Subject)"), { strip_markdown: true }).replace(/\n+/g, " "),
                80
              );
              const sumObj = Array.isArray(r.summaries) ? r.summaries[0] : r.summaries;
              const sumTxt = shorten_clean_text(
                sanitize_plain_text(
                  (sumObj as { summary_text?: string } | null)?.summary_text || String(r.snippet || ""),
                  { strip_markdown: true }
                ).replace(/\n+/g, " "),
                115
              );
              dLines.push(`*${idx + 1}. ${cleanSub}*\nFrom: ${cleanSnd}\n${sumTxt}`);
              lRows.push({
                id: `expand_${String(r.id)}`,
                title: `${idx + 1}. ${cleanSub}`.slice(0, 24),
                description: `${cleanSenderLabel(cleanSnd)} — Tap for full brief`.slice(0, 72),
              });
            }
            const dBody = shorten_clean_text(dLines.join("\n\n"), 975);
            await send_whatsapp_interactive_list(phone, dBody, "Expand Any Email", lRows, { user_id: user.id });
          }

          if (activeSubscription) {
            await adminDb
              .from("user_subscriptions")
              .update({
                whatsapp_alerts_used: activeSubscription.whatsapp_alerts_used + 1,
                updated_at: new Date().toISOString(),
              })
              .eq("id", activeSubscription.id);
          }

          return NextResponse.json({
            success: true,
            mode: "sent_direct",
            count: filteredRows.length,
            last_digest_sent_at: nowIso,
            next_available_at: nextAvailableAt,
            message: `Sent your ${labelMap[period]} (${filteredRows.length} email${filteredRows.length === 1 ? "" : "s"}) to WhatsApp!`,
          });
        } catch (sendErr) {
          // Roll back the claim if Meta dispatch failed so transient errors don't lock the user out
          await saveUserSettings(adminDb, {
            user_id: user.id,
            notification_preferences: {
              last_digest_sent_at: prefs.last_digest_sent_at ?? null,
            },
            updated_at: new Date().toISOString(),
          });
          throw sendErr;
        }
      } finally {
        inFlightTemplateLocks.delete(user.id);
      }
    }

    // Default Welcome / "Send Test WhatsApp" flow (anti-abuse protected)
    const { destinationPhone } = body;

    if (!destinationPhone || typeof destinationPhone !== "string") {
      return NextResponse.json(
        { error: "Please provide a valid destination phone number with country code (e.g. +919876543210)" },
        { status: 400 }
      );
    }

    const cleanPhone = destinationPhone.trim();
    const displayName = user.email ? user.email.split("@")[0] : "there";

    const { data: settingsRow } = await adminDb
      .from("user_settings")
      .select("whatsapp_destination, notification_preferences")
      .eq("user_id", user.id)
      .maybeSingle();

    const prefs = (settingsRow?.notification_preferences || {}) as Record<string, unknown>;
    const windowExpiresMs =
      typeof prefs.window_expires_at === "string" ? Date.parse(prefs.window_expires_at) : NaN;
    const isWindowOpen =
      prefs.window_status === "OPEN" &&
      Number.isFinite(windowExpiresMs) &&
      Date.now() < windowExpiresMs;

    const freeConfirmationText = [
      "🎉 *Yay! You are successfully connected to Strike Intelligence through WhatsApp.*",
      "",
      `Your number (*${cleanPhone}*) is now active!`,
      "",
      "📌 *What to expect:*",
      "• Short, clear summaries of important emails delivered right here.",
      "• Instant alerts for OTPs and urgent messages.",
      "• Spam and promotions automatically skipped for free.",
    ].join("\n");

    let result;
    if (isWindowOpen) {
      // Active session: send ₹0 free interactive confirmation instead of a paid Meta template
      try {
        result = await sendWhatsAppInteractiveButtons(
          cleanPhone,
          freeConfirmationText,
          [
            { id: "test_ack", title: "Activate Stream" },
            { id: "test_dash", title: "Open Dashboard" },
          ],
          undefined,
          undefined,
          undefined,
          { user_id: user.id, text_body_override: freeConfirmationText }
        );
      } catch {
        result = await sendWhatsAppMessage(
          cleanPhone,
          "text",
          { body: freeConfirmationText },
          { user_id: user.id }
        );
      }
    } else {
      // Closed session requires a paid Meta template — strictly cap at 1 per 24 hours
      const lastWelcomeMs =
        typeof prefs.last_welcome_template_at === "string"
          ? Date.parse(prefs.last_welcome_template_at)
          : NaN;
      if (Number.isFinite(lastWelcomeMs) && Date.now() - lastWelcomeMs < WELCOME_TEMPLATE_COOLDOWN_MS) {
        if (settingsRow?.whatsapp_destination !== cleanPhone) {
          await saveUserSettings(adminDb, {
            user_id: user.id,
            whatsapp_destination: cleanPhone,
            updated_at: new Date().toISOString(),
          });
        }
        return NextResponse.json(
          {
            error:
              "A WhatsApp activation template was already sent within the last 24 hours. Open WhatsApp and tap 'Activate Stream' (or send 'Hi') to test for free anytime.",
          },
          { status: 429 }
        );
      }

      await saveUserSettings(adminDb, {
        user_id: user.id,
        whatsapp_destination: cleanPhone,
        notification_preferences: { last_welcome_template_at: new Date().toISOString() },
        updated_at: new Date().toISOString(),
      });

      try {
        result = await sendWelcomeOnboardingTemplate(
          cleanPhone,
          displayName,
          { user_id: user.id }
        );
      } catch (templateErr) {
        console.warn("Template delivery fallback to interactive/text:", templateErr);
        try {
          result = await sendWhatsAppInteractiveButtons(
            cleanPhone,
            freeConfirmationText,
            [
              { id: "test_ack", title: "Activate Stream" },
              { id: "test_dash", title: "Open Dashboard" },
            ],
            undefined,
            undefined,
            undefined,
            { user_id: user.id, text_body_override: freeConfirmationText }
          );
        } catch {
          result = await sendWhatsAppMessage(
            cleanPhone,
            "text",
            { body: freeConfirmationText },
            { user_id: user.id }
          );
        }
      }
    }

    // Persist verified recipient number (and stamp forward-only ai_after on first link via saveUserSettings)
    await saveUserSettings(adminDb, {
      user_id: user.id,
      whatsapp_destination: cleanPhone,
      updated_at: new Date().toISOString(),
    });

    return NextResponse.json({
      success: true,
      message: "Welcome Brief dispatched directly to your WhatsApp!",
      result,
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error("Failed to send welcome WhatsApp message:", errorMsg);
    return NextResponse.json({ error: errorMsg }, { status: 500 });
  }
}

function cleanSenderLabel(raw: string): string {
  return raw.trim() || "Sender";
}
