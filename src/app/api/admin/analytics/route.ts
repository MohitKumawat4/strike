import { NextResponse } from "next/server";
import { require_admin_session } from "@/modules/admin/admin-auth.service";
import { load_admin_analytics_data } from "@/modules/analytics/admin_analytics.service";

/** 2FA-protected Admin & Super Admin Traffic & AI analytics endpoint. */
export async function GET(request: Request) {
  const session = await require_admin_session("admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  const url = new URL(request.url);
  const daysRaw = url.searchParams.get("days");
  const days = daysRaw ? Number(daysRaw) : null;
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");

  try {
    const data = await load_admin_analytics_data({
      from,
      to,
      days: days && Number.isFinite(days) ? days : null,
    });
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[api/admin/analytics] failed:", error);
    return NextResponse.json(
      { error: "Unable to load Traffic & AI analytics right now." },
      { status: 500 }
    );
  }
}
