/* ═══════════════════════════════════════════════════════════════════════════
 * GET /api/v1/notices/active — Active Top Navbar Bulletin Notice
 *
 * Returns the latest active notice managed by Super Admin / Admin.
 * Returns { notice: null } cleanly when no notice is scheduled.
 * ═══════════════════════════════════════════════════════════════════════════ */

import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/database/supabase/server";

export async function GET() {
  try {
    const db = createSupabaseAdminClient();
    const nowIso = new Date().toISOString();

    const { data, error } = await db
      .from("site_notices")
      .select("id, title, message, level, cta_label, cta_url, starts_at, ends_at, is_active, created_at")
      .eq("is_active", true)
      .lte("starts_at", nowIso)
      .order("starts_at", { ascending: false })
      .limit(5);

    if (error || !data || data.length === 0) {
      return NextResponse.json({ notice: null });
    }

    // Pick the first notice whose end window hasn't elapsed
    const active = data.find((n) => !n.ends_at || Date.parse(n.ends_at) >= Date.now()) || null;
    return NextResponse.json({ notice: active });
  } catch {
    return NextResponse.json({ notice: null });
  }
}
