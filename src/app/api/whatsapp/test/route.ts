import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient, createSupabaseAdminClient } from "@/database/supabase/server";
import { saveUserSettings } from "@/database/user-settings";
import { sanitize_plain_text, shorten_clean_text } from "@/shared/email-sanitizer";
import {
  sendGreetings24hTemplate,
  sendWelcomeOnboardingTemplate,
  sendWhatsAppInteractiveButtons,
  sendWhatsAppMessage,
  send_whatsapp_interactive_list,
} from "@/modules/whatsapp";

export const runtime = "nodejs";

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

    // On-demand or scheduled Summary Digest dispatcher (1-day, 2-day, 7-day, or Most Important)
    if (body.action === "send_digest" || body.action === "save_digest_schedule") {
      const adminDb = createSupabaseAdminClient();
      const { data: settingsRow } = await adminDb
        .from("user_settings")
        .select("whatsapp_destination, notification_preferences")
        .eq("user_id", user.id)
        .maybeSingle();

      const prefs = ((settingsRow?.notification_preferences || {}) as Record<string, unknown>);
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

      const period = body.period || "1d";
      const windowExpiresMs = typeof prefs.window_expires_at === "string" ? Date.parse(prefs.window_expires_at) : NaN;
      const isWindowOpen = prefs.window_status === "OPEN" && Number.isFinite(windowExpiresMs) && Date.now() < windowExpiresMs;

      // If the chat session isn't currently active, send a low-cost Utility prompt template whose 1-tap button
      // silently activates the free session and automatically delivers the requested multi-day digest!
      if (!isWindowOpen) {
        await saveUserSettings(adminDb, {
          user_id: user.id,
          notification_preferences: { pending_digest_period: period },
          updated_at: new Date().toISOString(),
        });
        const firstName = user.email ? user.email.split("@")[0] : "there";
        await sendGreetings24hTemplate(phone, firstName, { user_id: user.id });
        return NextResponse.json({
          success: true,
          mode: "prompt_sent",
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
            description: `${cleanSnd} — Tap for full brief`.slice(0, 72),
          });
        }
        const dBody = shorten_clean_text(dLines.join("\n\n"), 975);
        await send_whatsapp_interactive_list(phone, dBody, "Expand Any Email", lRows, { user_id: user.id });
      }

      return NextResponse.json({
        success: true,
        mode: "sent_direct",
        count: filteredRows.length,
        message: `Sent your ${labelMap[period]} (${filteredRows.length} email${filteredRows.length === 1 ? "" : "s"}) to WhatsApp!`,
      });
    }

    const { destinationPhone } = body;

    if (!destinationPhone || typeof destinationPhone !== "string") {
      return NextResponse.json(
        { error: "Please provide a valid destination phone number with country code (e.g. +919876543210)" },
        { status: 400 }
      );
    }

    const cleanPhone = destinationPhone.trim();
    const displayName = user.email ? user.email.split("@")[0] : "there";

    let result;
    try {
      // 1. Primary Dispatcher: Meta Utility Template (delivers 24/7 without requiring prior 'Hi' message)
      result = await sendWelcomeOnboardingTemplate(
        cleanPhone,
        displayName,
        { user_id: user.id }
      );
    } catch (templateErr) {
      console.warn("Template delivery fallback to interactive/text:", templateErr);
      
      const messageText = [
        "⚡ *Strike WhatsApp Integration Active*",
        "",
        `Your WhatsApp number (*${cleanPhone}*) is successfully connected to Strike!`,
        "",
        "📌 *What to expect:*",
        "• Automated AI summaries for high-priority & urgent emails.",
        "• Action items and deadline extraction delivered in real-time.",
        "• Interactive quick-actions directly from WhatsApp.",
        "",
        "🚀 _Strike Email Intelligence Dashboard_",
      ].join("\n");

      try {
        result = await sendWhatsAppInteractiveButtons(
          cleanPhone,
          messageText,
          [
            { id: "test_ack", title: "Activate Stream" },
            { id: "test_dash", title: "Open Dashboard" },
          ],
          undefined,
          undefined,
          undefined,
          { user_id: user.id, text_body_override: messageText }
        );
      } catch {
        result = await sendWhatsAppMessage(
          cleanPhone,
          "text",
          { body: messageText },
          { user_id: user.id }
        );
      }
    }

    // 2. Persist verified recipient number to database
    await supabase.from("user_settings").upsert(
      {
        user_id: user.id,
        whatsapp_destination: cleanPhone,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );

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
