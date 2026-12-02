/* ═══════════════════════════════════════════════════════════════════════════
 * GET & PATCH /api/v1/notifications — Client App Inbox (Web + React Native)
 *
 * Lists notifications sent by Strike (maintenance updates, trial/plan
 * reminders, offers) and allows marking one or all notifications as read.
 * ═══════════════════════════════════════════════════════════════════════════ */

import { NextResponse } from "next/server";
import { z } from "zod";
import { authenticate_api_request } from "@/common/security/api-auth";
import { createSupabaseAdminClient } from "@/database/supabase/server";

const markReadSchema = z.object({
  mark_all: z.boolean().optional(),
  ids: z.array(z.string().uuid()).max(100).optional(),
});

export async function GET(request: Request) {
  const auth = await authenticate_api_request(request);
  if (!auth) {
    return NextResponse.json({ error: "Please sign in to view notifications." }, { status: 401 });
  }

  try {
    const db = createSupabaseAdminClient();
    const { data, error } = await db
      .from("user_notifications")
      .select("id, user_id, type, title, body, is_read, read_at, created_at")
      .eq("user_id", auth.user.id)
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      return NextResponse.json({ items: [], unread_count: 0 });
    }

    const items = data || [];
    const unread_count = items.filter((n) => !n.is_read).length;

    return NextResponse.json({ items, unread_count });
  } catch {
    return NextResponse.json({ items: [], unread_count: 0 });
  }
}

export async function PATCH(request: Request) {
  const auth = await authenticate_api_request(request);
  if (!auth) {
    return NextResponse.json({ error: "Please sign in to update notifications." }, { status: 401 });
  }

  try {
    const body = markReadSchema.parse(await request.json());
    const db = createSupabaseAdminClient();
    const nowIso = new Date().toISOString();

    let query = db
      .from("user_notifications")
      .update({ is_read: true, read_at: nowIso })
      .eq("user_id", auth.user.id)
      .eq("is_read", false);

    if (!body.mark_all && body.ids && body.ids.length > 0) {
      query = query.in("id", body.ids);
    }

    const { data, error } = await query.select("id");
    if (error) {
      return NextResponse.json({ error: "Could not update notifications." }, { status: 500 });
    }

    return NextResponse.json({ updated: (data || []).length });
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }
}
