/* POST /api/v1/visitors/track — First-Party Privacy-Safe Visitor Telemetry & Session Ingestion */
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ADMIN_2FA_COOKIE_NAME } from "@/common/security/admin-session";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/database/supabase/server";
import {
  SESSION_INACTIVITY_WINDOW_MS,
  VISITOR_COOKIE_MAX_AGE_SECONDS,
  VISITOR_COOKIE_NAME,
  classify_crawler_user_agent,
  classify_traffic_source,
  extract_client_ip,
  get_ist_date_string,
  hash_ip_address,
  hash_visitor_cookie,
  is_generic_automated_ua,
  is_local_hostname,
  is_trackable_public_path,
  is_valid_visitor_cookie_id,
  normalize_tracked_path,
  parse_user_agent,
  resolve_visitor_geo,
} from "@/modules/analytics/visitor_tracking";

interface ClientTelemetryPayload {
  readonly visitor_local_time?: string;
  readonly architecture?: string;
  readonly bitness?: string;
  readonly platform?: string;
  readonly platform_version?: string;
  readonly device_model?: string;
  readonly screen_resolution?: string;
  readonly avail_screen?: string;
  readonly viewport_size?: string;
  readonly device_pixel_ratio?: number;
  readonly orientation?: string;
  readonly color_scheme?: string;
  readonly touch_points?: number;
  readonly cpu_cores?: number;
  readonly device_memory_gb?: number;
  readonly gpu_vendor?: string;
  readonly gpu_renderer?: string;
  readonly network_effective_type?: string;
  readonly network_downlink_mbps?: number;
  readonly network_rtt_ms?: number;
  readonly network_save_data?: boolean;
  readonly languages?: string;
  readonly client_timezone?: string;
}

interface TrackPayload {
  readonly path?: string;
  readonly visited_url?: string;
  readonly route_query?: string;
  readonly hostname?: string;
  readonly referrer?: string | null;
  readonly utm_source?: string | null;
  readonly utm_medium?: string | null;
  readonly utm_campaign?: string | null;
  readonly utm_term?: string | null;
  readonly utm_content?: string | null;
  readonly has_click_id?: boolean;
  readonly screen_resolution?: string | null;
  readonly viewport_size?: string | null;
  readonly language?: string | null;
  readonly client_timezone?: string | null;
  readonly device_type?: string;
  readonly telemetry?: ClientTelemetryPayload;
}

function clean_optional_text(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

function clean_optional_number(value: unknown, min: number, max: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (value < min || value > max) return null;
  return Math.round(value * 100) / 100;
}

function sanitize_telemetry(
  raw: ClientTelemetryPayload | undefined,
  extra: { readonly ip_timezone: string | null; readonly screen_resolution: string | null; readonly viewport_size: string | null }
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (raw) {
    const strFields: ReadonlyArray<readonly [keyof ClientTelemetryPayload, number]> = [
      ["visitor_local_time", 64],
      ["architecture", 32],
      ["bitness", 16],
      ["platform", 48],
      ["platform_version", 32],
      ["device_model", 64],
      ["screen_resolution", 32],
      ["avail_screen", 32],
      ["viewport_size", 32],
      ["orientation", 32],
      ["color_scheme", 16],
      ["gpu_vendor", 120],
      ["gpu_renderer", 200],
      ["network_effective_type", 24],
      ["languages", 120],
      ["client_timezone", 80],
    ];
    for (const [key, maxLen] of strFields) {
      const cleaned = clean_optional_text(raw[key], maxLen);
      if (cleaned) out[key] = cleaned;
    }

    const dpr = clean_optional_number(raw.device_pixel_ratio, 0.5, 8);
    if (dpr !== null) out.device_pixel_ratio = dpr;
    const touch = clean_optional_number(raw.touch_points, 0, 32);
    if (touch !== null) out.touch_points = Math.round(touch);
    const cores = clean_optional_number(raw.cpu_cores, 1, 256);
    if (cores !== null) out.cpu_cores = Math.round(cores);
    const mem = clean_optional_number(raw.device_memory_gb, 0.25, 256);
    if (mem !== null) out.device_memory_gb = mem;
    const dl = clean_optional_number(raw.network_downlink_mbps, 0, 10000);
    if (dl !== null) out.network_downlink_mbps = dl;
    const rtt = clean_optional_number(raw.network_rtt_ms, 0, 60000);
    if (rtt !== null) out.network_rtt_ms = Math.round(rtt);
    if (typeof raw.network_save_data === "boolean") {
      out.network_save_data = raw.network_save_data;
    }
  }

  if (extra.ip_timezone) out.ip_timezone = extra.ip_timezone.slice(0, 80);
  if (!out.screen_resolution && extra.screen_resolution) out.screen_resolution = extra.screen_resolution;
  if (!out.viewport_size && extra.viewport_size) out.viewport_size = extra.viewport_size;
  return out;
}

function is_same_origin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!host) return false;
  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

/**
 * First-party visitor beacon for Strike.
 * Intentionally does NOT drop DNT: 1 or Sec-GPC: 1 so Brave/Firefox visitors remain accurately counted.
 */
export async function POST(request: Request) {
  if (!is_same_origin(request)) {
    return new NextResponse(null, { status: 403, headers: { "Cache-Control": "no-store" } });
  }

  // Never count visits from localhost or local development hosts.
  const requestHost = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (is_local_hostname(requestHost)) {
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }

  const ua = request.headers.get("user-agent") ?? "";
  if (classify_crawler_user_agent(ua) || is_generic_automated_ua(ua)) {
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }

  const store = await cookies();
  // Exclude logged-in admins/super_admins from inflating public visitor counts.
  if (store.get(ADMIN_2FA_COOKIE_NAME)?.value) {
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }
  const hasAuthCookie = store.getAll().some((c) => c.name.startsWith("sb-"));
  if (hasAuthCookie) {
    try {
      const sb = await createSupabaseServerClient();
      const { data: { user } } = await sb.auth.getUser();
      if (user) {
        const adminDb = createSupabaseAdminClient();
        const { data: profile } = await adminDb
          .from("user_profiles")
          .select("role")
          .eq("user_id", user.id)
          .maybeSingle();
        if (profile?.role === "admin" || profile?.role === "super_admin") {
          return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
        }
      }
    } catch {
      // Never block anonymous/expired-session visitor beacons.
    }
  }

  let body: TrackPayload = {};
  try {
    body = (await request.json()) as TrackPayload;
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const path = normalize_tracked_path(body.path ?? "/");
  if (!is_trackable_public_path(path) || is_local_hostname(body.hostname)) {
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }

  const existingCookieId = store.get(VISITOR_COOKIE_NAME)?.value;
  const visitorCookieId = is_valid_visitor_cookie_id(existingCookieId)
    ? existingCookieId!.trim()
    : crypto.randomUUID();

  const now = new Date();
  const nowIso = now.toISOString();
  const visitDateIst = get_ist_date_string(now);
  const ipAddress = extract_client_ip(request.headers);

  const [ipHash, cookieHash] = await Promise.all([
    hash_ip_address(ipAddress ?? `anon:${ua || "unknown"}`),
    hash_visitor_cookie(visitorCookieId),
  ]);

  const hostname =
    clean_optional_text(body.hostname, 120) ??
    request.headers.get("host")?.split(":")[0] ??
    null;
  const visitedUrl = clean_optional_text(body.visited_url, 1200);
  const routeQuery = clean_optional_text(body.route_query, 500) ?? path;
  const referrerUrl = clean_optional_text(body.referrer, 1000);
  const utmSource = clean_optional_text(body.utm_source, 120);
  const utmMedium = clean_optional_text(body.utm_medium, 120);
  const utmCampaign = clean_optional_text(body.utm_campaign, 160);
  const utmTerm = clean_optional_text(body.utm_term, 160);
  const utmContent = clean_optional_text(body.utm_content, 160);
  const screenResolution = clean_optional_text(body.screen_resolution, 40);
  const viewportSize = clean_optional_text(body.viewport_size, 40);
  const language = clean_optional_text(body.language, 40);
  const clientTimezone = clean_optional_text(body.client_timezone, 80);

  try {
    const [geo, parsedUa] = await Promise.all([
      resolve_visitor_geo(request.headers, ipAddress, { allowFallbackLookup: true }),
      Promise.resolve(parse_user_agent(ua)),
    ]);

    const resolvedTimezone = geo.timezone ?? clientTimezone;
    const osVersion =
      clean_optional_text(body.telemetry?.platform_version, 40) ?? parsedUa.os_version;
    const deviceTelemetry = sanitize_telemetry(body.telemetry, {
      ip_timezone: geo.timezone,
      screen_resolution: screenResolution,
      viewport_size: viewportSize,
    });
    const safeUserAgent = ua ? ua.slice(0, 500) : null;

    const source = classify_traffic_source({
      referrerUrl,
      utmSource,
      utmMedium,
      currentHostname: hostname,
      hasClickId: Boolean(body.has_click_id),
    });

    const db = createSupabaseAdminClient();
    const { error } = await db.rpc("record_visitor_analytics_event", {
      p_ip_hash: ipHash,
      p_cookie_hash: cookieHash,
      p_ip_address: ipAddress,
      p_visit_date_ist: visitDateIst,
      p_now: nowIso,
      p_session_window_ms: SESSION_INACTIVITY_WINDOW_MS,
      p_path: path,
      p_visited_url: visitedUrl,
      p_route_query: routeQuery,
      p_hostname: hostname,
      p_referrer_url: referrerUrl,
      p_referrer_domain: source.referrer_domain,
      p_source_category: source.source_category,
      p_source_name: source.source_name,
      p_is_ai_referral: source.is_ai_referral,
      p_ai_provider: source.ai_provider,
      p_utm_source: utmSource,
      p_utm_medium: utmMedium,
      p_utm_campaign: utmCampaign,
      p_utm_term: utmTerm,
      p_utm_content: utmContent,
      p_country: geo.country,
      p_country_code: geo.country_code,
      p_region: geo.region,
      p_city: geo.city,
      p_postal_code: geo.postal_code,
      p_latitude: geo.latitude,
      p_longitude: geo.longitude,
      p_timezone: resolvedTimezone,
      p_device_type: parsedUa.device_type,
      p_os_name: parsedUa.os_name,
      p_os_version: osVersion,
      p_browser_name: parsedUa.browser_name,
      p_browser_version: parsedUa.browser_version,
      p_screen_resolution: screenResolution,
      p_viewport_size: viewportSize,
      p_language: language,
      p_user_agent: safeUserAgent,
      p_device_telemetry: deviceTelemetry,
    });

    if (error) {
      // Fallback to legacy `site_visitors` if RPC is temporarily unavailable.
      await db.from("site_visitors").insert({
        visitor_hash: ipHash.slice(0, 32),
        path,
        referrer: referrerUrl,
        device_type: parsedUa.device_type,
      });
    }
  } catch {
    // Analytics must never interrupt public browsing.
  }

  const response = NextResponse.json(
    { ok: true },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );

  if (existingCookieId !== visitorCookieId) {
    response.cookies.set(VISITOR_COOKIE_NAME, visitorCookieId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: VISITOR_COOKIE_MAX_AGE_SECONDS,
    });
  }

  return response;
}
