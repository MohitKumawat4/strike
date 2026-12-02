/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Dual-Auth API Helper (Web Cookies + React Native Bearer JWT)
 *
 * Authenticates incoming /api/v1/* requests from either:
 *   1. Authorization: Bearer <supabase_access_token> (React Native / Mobile)
 *   2. Supabase SSR Session Cookies (Next.js Web)
 * ═══════════════════════════════════════════════════════════════════════════ */

import { createClient } from "@supabase/supabase-js";
import type { User } from "@supabase/supabase-js";
import { getSupabasePublicConfig } from "@/config/supabase";
import { createSupabaseServerClient, createSupabaseAdminClient } from "@/database/supabase/server";
import type { UserProfile, UserRole } from "@/shared/types";

export interface AuthenticatedApiContext {
  user: User;
  profile: UserProfile | null;
  auth_mode: "bearer" | "cookie";
}

/**
 * Resolves the authenticated user for any /api/v1/* endpoint.
 * Returns null if unauthenticated or if the account is suspended.
 */
export async function authenticate_api_request(
  request: Request,
): Promise<AuthenticatedApiContext | null> {
  const authHeader = request.headers.get("authorization");
  const bearerToken = authHeader?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();

  let user: User | null = null;
  let auth_mode: "bearer" | "cookie" = "cookie";

  if (bearerToken) {
    // React Native / Mobile JWT path
    const { url, publishableKey } = getSupabasePublicConfig();
    const tokenClient = createClient(url, publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data, error } = await tokenClient.auth.getUser(bearerToken);
    if (error || !data.user) return null;
    user = data.user;
    auth_mode = "bearer";
  } else {
    // Next.js Web cookie path
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return null;
    user = data.user;
    auth_mode = "cookie";
  }

  // Fetch RBAC profile (gracefully falls back if V2 migration hasn't run yet)
  let profile: UserProfile | null = null;
  try {
    const adminDb = createSupabaseAdminClient();
    const { data } = await adminDb
      .from("user_profiles")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();
    if (data) {
      profile = data as UserProfile;
      if (profile.status === "suspended") return null;
    }
  } catch {
    // Table may not exist before migration is applied
  }

  return { user, profile, auth_mode };
}

/** Checks whether a role satisfies a minimum RBAC requirement. */
export function has_required_role(
  actual: UserRole | undefined | null,
  required: "admin" | "super_admin",
): boolean {
  if (required === "super_admin") return actual === "super_admin";
  return actual === "admin" || actual === "super_admin";
}
