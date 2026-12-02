/* POST /api/v1/visitors/track — Real Privacy-Safe Visitor Tracking */
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/database/supabase/server";
import { visitor_track_schema } from "@/shared/schemas";
import { get_request_ip } from "@/modules/admin/admin-auth.service";

export async function POST(request: Request) {
  try {
    const parsed = visitor_track_schema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const ip = get_request_ip(request);
    const ua = request.headers.get("user-agent") || "unknown";
    const salt = process.env.ENCRYPTION_KEY || "strike-visitor-salt";
    const visitor_hash = crypto
      .createHash("sha256")
      .update(`${salt}:${ip}:${ua}`)
      .digest("hex")
      .slice(0, 32);

    const db = createSupabaseAdminClient();
    await db.from("site_visitors").insert({
      visitor_hash,
      path: parsed.data.path,
      referrer: parsed.data.referrer ?? null,
      device_type: parsed.data.device_type,
    });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false });
  }
}
