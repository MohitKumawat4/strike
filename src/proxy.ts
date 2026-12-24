import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";

import { isSupabaseConfigured } from "@/config/supabase";
import { refreshSupabaseSession } from "@/database/supabase/proxy";
import { createSupabaseAdminClient } from "@/database/supabase/server";
import {
  ADMIN_2FA_COOKIE_NAME,
  sanitize_redirect_path,
} from "@/common/security/admin-session";
import {
  classify_crawler_user_agent,
  extract_client_ip,
  get_ist_date_string,
  hash_ip_address,
  is_local_hostname,
  is_prefetch_or_rsc_request,
  is_trackable_public_path,
  normalize_tracked_path,
  resolve_visitor_geo,
} from "@/modules/analytics/visitor_tracking";

const clientAuthRoutes = new Set(["/login", "/signup"]);
const MACHINE_READABLE_FAST_PATH = new Set(["/llms.txt", "/robots.txt", "/sitemap.xml"]);

/** Non-blocking crawler hit logger writing directly to `public.ai_crawler_hits`. */
async function record_crawler_hit_async(request: NextRequest, pathname: string) {
  if (!isSupabaseConfigured()) return;
  const userAgent = request.headers.get("user-agent") ?? "";
  const crawler = classify_crawler_user_agent(userAgent);
  if (!crawler) return;

  const ipAddress = extract_client_ip(request.headers);
  const [ipHash, geo] = await Promise.all([
    ipAddress ? hash_ip_address(ipAddress) : Promise.resolve(null),
    resolve_visitor_geo(request.headers, ipAddress, { allowFallbackLookup: false }),
  ]);

  const now = new Date();
  const visitDateIst = get_ist_date_string(now);
  const cleanPath = normalize_tracked_path(pathname);
  const hostname = request.headers.get("host")?.split(":")[0] ?? null;

  try {
    const db = createSupabaseAdminClient();
    await db.from("ai_crawler_hits").insert({
      bot_name: crawler.bot_name,
      bot_category: crawler.bot_category,
      is_live_user_fetch: crawler.is_live_user_fetch,
      user_agent: userAgent.slice(0, 500),
      path: cleanPath,
      hostname,
      ip_hash: ipHash,
      ip_address: ipAddress,
      country: geo.country,
      country_code: geo.country_code,
      region: geo.region,
      city: geo.city,
      visited_at: now.toISOString(),
      visit_date_ist: visitDateIst,
    });
  } catch {
    // Analytics must never interrupt crawler or visitor responses.
  }
}

export async function proxy(request: NextRequest, event: NextFetchEvent) {
  const { pathname } = request.nextUrl;
  const isProtectedOrAuth =
    clientAuthRoutes.has(pathname) ||
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/admin");

  // Non-blocking AI/search/social crawler tracking on public GET document fetches (including /llms.txt, /robots.txt, /sitemap.xml).
  const requestHost = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (
    request.method === "GET" &&
    !isProtectedOrAuth &&
    !is_local_hostname(requestHost) &&
    !is_prefetch_or_rsc_request(request.headers, request.nextUrl.searchParams) &&
    is_trackable_public_path(pathname, { includeMachineReadable: true })
  ) {
    const crawler = classify_crawler_user_agent(request.headers.get("user-agent"));
    if (crawler) {
      event.waitUntil(record_crawler_hit_async(request, pathname));
    }
  }

  // Fast-path public pages & GEO files without initializing Supabase auth cookies.
  if (!isProtectedOrAuth || MACHINE_READABLE_FAST_PATH.has(pathname)) {
    return NextResponse.next();
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.next();
  }

  const { response, isAuthenticated } = await refreshSupabaseSession(request);

  // 1. Public error-logs route is retired from Client Dashboard (Admin-only)
  if (pathname === "/dashboard/error-logs" || pathname.startsWith("/dashboard/error-logs/")) {
    return NextResponse.redirect(
      new URL(isAuthenticated ? "/dashboard" : "/login", request.url),
    );
  }

  // 2. Protect Client Dashboard routes with safe one-way redirect
  if (!isAuthenticated && pathname.startsWith("/dashboard")) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", sanitize_redirect_path(pathname, "/dashboard"));
    return NextResponse.redirect(loginUrl);
  }

  // 3. Prevent authenticated users from looping on /login or /signup
  if (isAuthenticated && clientAuthRoutes.has(pathname)) {
    const safeNext = sanitize_redirect_path(request.nextUrl.searchParams.get("next"), "/dashboard");
    return NextResponse.redirect(new URL(safeNext, request.url));
  }

  // 4. Protect /admin/* routes (require both auth session AND 2FA cookie; full DB/role verification runs server-side)
  if (pathname.startsWith("/admin") && pathname !== "/admin/login" && pathname !== "/admin/verify-otp") {
    const hasAdmin2faCookie = Boolean(request.cookies.get(ADMIN_2FA_COOKIE_NAME)?.value);
    if (!isAuthenticated || !hasAdmin2faCookie) {
      return NextResponse.redirect(new URL("/admin/login", request.url));
    }
  }

  return response;
}

export const config = {
  // Next.js 16 strips FLIGHT_HEADERS (`rsc`, `next-router-prefetch`, `next-router-segment-prefetch`)
  // and `?_rsc` before invoking `proxy()`. Excluding them via `missing` on public routes prevents
  // JS-rendering bots and link prefetches from inflating crawler counts while keeping auth intact.
  matcher: [
    "/login",
    "/signup",
    "/dashboard/:path*",
    "/admin/:path*",
    "/llms.txt",
    "/robots.txt",
    "/sitemap.xml",
    {
      source:
        "/((?!_next/static|_next/image|favicon.ico|api/|auth/|login|signup|dashboard|admin|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|css|js|mjs|map|txt|xml|woff|woff2|ttf|otf|eot|json)$).*)",
      missing: [
        { type: "header", key: "rsc" },
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "next-router-segment-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
        { type: "header", key: "sec-purpose", value: "prefetch" },
        { type: "query", key: "_rsc" },
      ],
    },
  ],
};
