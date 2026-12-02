import { NextResponse, type NextRequest } from "next/server";

import { isSupabaseConfigured } from "@/config/supabase";
import { refreshSupabaseSession } from "@/database/supabase/proxy";
import {
  ADMIN_2FA_COOKIE_NAME,
  sanitize_redirect_path,
} from "@/common/security/admin-session";

const clientAuthRoutes = new Set(["/login", "/signup"]);

export async function proxy(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.next();
  }

  const { response, isAuthenticated } = await refreshSupabaseSession(request);
  const { pathname } = request.nextUrl;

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
  matcher: ["/login", "/signup", "/dashboard/:path*", "/admin/:path*"],
};
