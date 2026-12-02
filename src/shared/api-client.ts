/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Portable REST API Client (Web Cookies + React Native Bearer JWT)
 *
 * Uses standard fetch() with zero Next.js or DOM dependencies so React Native
 * can reuse the exact same API methods by supplying get_access_token().
 * ═══════════════════════════════════════════════════════════════════════════ */

import type {
  PaginatedEmailsResponse,
  SiteNotice,
  UserNotification,
  UserSubscription,
} from "./types";
import type { UsageSnapshot } from "./credits";

export interface StrikeApiClientOptions {
  /** Base URL (e.g. "" on same-origin Web, or "https://strike-lac.vercel.app" on React Native). */
  base_url: string;
  /** Optional Bearer token provider for React Native / mobile clients. */
  get_access_token?: () => Promise<string | null>;
}

export function create_strike_api_client(options: StrikeApiClientOptions) {
  const base = options.base_url.replace(/\/$/, "");

  async function request_json<T>(path: string, init?: RequestInit): Promise<T> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(init?.headers as Record<string, string> | undefined),
    };

    if (options.get_access_token) {
      const token = await options.get_access_token();
      if (token) headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(`${base}${path}`, {
      ...init,
      headers,
      credentials: options.get_access_token ? "omit" : "include",
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const message =
        typeof (data as { error?: string }).error === "string"
          ? (data as { error: string }).error
          : `Request failed (${res.status})`;
      throw new Error(message);
    }

    return data as T;
  }

  return {
    get_emails(params: {
      from?: string;
      to?: string;
      cursor?: string;
      limit?: number;
      account_id?: string;
      category?: string;
      q?: string;
    }) {
      const qs = new URLSearchParams();
      for (const [key, val] of Object.entries(params)) {
        if (val !== undefined && val !== "" && val !== "all") {
          qs.set(key, String(val));
        }
      }
      const query = qs.toString();
      return request_json<PaginatedEmailsResponse>(`/api/v1/emails${query ? `?${query}` : ""}`);
    },

    get_notifications() {
      return request_json<{ items: UserNotification[]; unread_count: number }>(
        "/api/v1/notifications",
      );
    },

    mark_notifications_read(ids?: string[]) {
      return request_json<{ updated: number }>("/api/v1/notifications", {
        method: "PATCH",
        body: JSON.stringify(ids ? { ids } : { mark_all: true }),
      });
    },

    get_active_notice() {
      return request_json<{ notice: SiteNotice | null }>("/api/v1/notices/active");
    },

    get_plan_usage() {
      return request_json<{ subscription: UserSubscription; usage: UsageSnapshot }>(
        "/api/v1/plan",
      );
    },
  };
}
