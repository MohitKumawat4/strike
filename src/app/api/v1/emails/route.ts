/* ═══════════════════════════════════════════════════════════════════════════
 * GET /api/v1/emails — Unlimited Date-Range & Cursor Paginated Emails API
 *
 * Dual-auth (Web Cookies + React Native Bearer JWT). Replaces the old
 * hardcoded 100-message cap with server-side date filtering, search, and
 * cursor pagination so users can browse emails from any date.
 * ═══════════════════════════════════════════════════════════════════════════ */

import { NextResponse } from "next/server";
import { authenticate_api_request } from "@/common/security/api-auth";
import { createSupabaseAdminClient } from "@/database/supabase/server";
import { email_query_schema } from "@/shared/schemas";
import {
  extract_readable_email_body,
  sanitize_plain_text,
  shorten_clean_text,
} from "@/shared/email-sanitizer";
import type { ClientEmailItem } from "@/shared/types";
import {
  format_mailbox_display_name,
  sanitize_mailbox_settings_map,
} from "@/shared/labels";

const first = <T,>(v: T | T[] | null | undefined): T | undefined =>
  Array.isArray(v) ? v[0] : v ?? undefined;

export async function GET(request: Request) {
  const auth = await authenticate_api_request(request);
  if (!auth) {
    return NextResponse.json({ error: "Please sign in to view your emails." }, { status: 401 });
  }

  // Enforce global Maintenance Mode on client email browsing API (admins retain access)
  const db_check = createSupabaseAdminClient();
  const [company_res, profile_res] = await Promise.all([
    db_check.from("company_settings").select("maintenance_mode").eq("id", "default").maybeSingle(),
    db_check.from("user_profiles").select("role").eq("user_id", auth.user.id).maybeSingle(),
  ]);
  const is_admin_role =
    profile_res.data?.role === "admin" || profile_res.data?.role === "super_admin";
  if (company_res.data?.maintenance_mode === true && !is_admin_role) {
    return NextResponse.json(
      { error: "Strike is currently undergoing scheduled maintenance. Please check back shortly." },
      { status: 503 },
    );
  }

  const { searchParams } = new URL(request.url);
  const parsed = email_query_schema.safeParse({
    from: searchParams.get("from") || undefined,
    to: searchParams.get("to") || undefined,
    cursor: searchParams.get("cursor") || undefined,
    limit: searchParams.get("limit") || 30,
    account_id: searchParams.get("account_id") || undefined,
    category: searchParams.get("category") || "all",
    q: searchParams.get("q") || undefined,
  });

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid filter parameters." }, { status: 400 });
  }

  const { from, to, cursor, limit, account_id, category, q } = parsed.data;

  try {
    const db = createSupabaseAdminClient();

    // Fetch user's mailbox map + custom display labels (emoji, number, name)
    const [{ data: accounts }, { data: settings_row }] = await Promise.all([
      db.from("email_accounts").select("id, email_address").eq("user_id", auth.user.id),
      db
        .from("user_settings")
        .select("notification_preferences")
        .eq("user_id", auth.user.id)
        .maybeSingle(),
    ]);
    const mailbox_settings = sanitize_mailbox_settings_map(
      (settings_row?.notification_preferences as Record<string, unknown> | null)?.mailbox_settings,
    );
    const accountMap = new Map(
      (accounts || []).map((a) => [
        a.id,
        format_mailbox_display_name(a.email_address, mailbox_settings[a.id], {
          include_email: true,
        }),
      ]),
    );

    let query = db
      .from("email_messages")
      .select(
        "id, account_id, provider_message_id, thread_id, sender, subject, snippet, body_text, body_html, received_at, has_attachments, ai_results(category, importance), summaries(summary_text, extracted_items), delivery_outbox(status)",
        { count: "exact" },
      )
      .eq("user_id", auth.user.id)
      .order("received_at", { ascending: false })
      .limit(limit + 1); // Fetch 1 extra row to know if more pages exist

    if (from) query = query.gte("received_at", from);
    if (to) query = query.lte("received_at", to);
    if (cursor) query = query.lt("received_at", cursor);
    if (account_id) query = query.eq("account_id", account_id);
    if (q) {
      const escaped = q.replace(/[%_,]/g, "");
      query = query.or(`subject.ilike.%${escaped}%,snippet.ilike.%${escaped}%`);
    }

    const { data, count, error } = await query;
    if (error) {
      return NextResponse.json({ error: "Could not load your emails right now." }, { status: 500 });
    }

    const rows = data || [];
    const has_more = rows.length > limit;
    const pageRows = has_more ? rows.slice(0, limit) : rows;

    let items: ClientEmailItem[] = pageRows.map((row) => {
      const ai = first(row.ai_results as Array<{ category?: string; importance?: number }> | null);
      const summary = first(
        row.summaries as Array<{
          summary_text?: string;
          extracted_items?: Array<{ action: string; deadline?: string; assignee?: string }>;
        }> | null,
      );
      const delivery = first(row.delivery_outbox as Array<{ status?: string }> | null);

      const senderRaw =
        typeof row.sender === "object" && row.sender && "raw" in row.sender
          ? String((row.sender as { raw?: string }).raw || "Unknown Sender")
          : "Unknown Sender";
      const cleanSenderRaw = sanitize_plain_text(senderRaw).replace(/\n+/g, " ");
      const senderName = cleanSenderRaw.split("<")[0]?.trim() || cleanSenderRaw;

      const cleanBody = extract_readable_email_body({
        body_text: row.body_text,
        body_html: row.body_html,
        snippet: row.snippet,
      });

      const catRaw = (ai?.category || "uncategorized").toLowerCase();
      const normalizedCategory: ClientEmailItem["category"] =
        catRaw === "important" || catRaw === "normal" || catRaw === "promotional" || catRaw === "spam"
          ? catRaw
          : "uncategorized";

      const actionItems = Array.isArray(summary?.extracted_items)
        ? summary.extracted_items
        : [];

      return {
        id: row.id,
        account_id: row.account_id,
        mailbox_email: accountMap.get(row.account_id),
        provider_message_id: row.provider_message_id,
        thread_id: row.thread_id,
        sender_name: senderName,
        sender_raw: cleanSenderRaw,
        subject: sanitize_plain_text(row.subject || "(No Subject)").replace(/\n+/g, " "),
        preview_text: shorten_clean_text(cleanBody || row.snippet || "", 160),
        clean_body: cleanBody,
        received_at: row.received_at,
        has_attachments: Boolean(row.has_attachments),
        category: normalizedCategory,
        importance_percent:
          typeof ai?.importance === "number" ? Math.round(ai.importance * 100) : null,
        summary_text: summary?.summary_text
          ? sanitize_plain_text(summary.summary_text)
          : null,
        action_items: actionItems,
        whatsapp_sent:
          delivery?.status === "delivered" ||
          delivery?.status === "accepted" ||
          delivery?.status === "sent",
      };
    });

    if (category !== "all") {
      items = items.filter((item) => item.category === category);
    }

    const next_cursor =
      has_more && pageRows.length > 0 ? pageRows[pageRows.length - 1].received_at : null;

    return NextResponse.json({
      items,
      next_cursor,
      total_matching: count ?? items.length,
      has_more,
    });
  } catch {
    return NextResponse.json({ error: "Could not load your emails right now." }, { status: 500 });
  }
}
