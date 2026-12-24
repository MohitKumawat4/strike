"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

const EXCLUDED_PREFIXES = [
  "/admin",
  "/dashboard",
  "/api",
  "/login",
  "/signup",
  "/auth",
];

interface NavigatorUAData {
  readonly platform?: string;
  readonly mobile?: boolean;
  getHighEntropyValues?: (
    hints: readonly string[]
  ) => Promise<{
    readonly architecture?: string;
    readonly bitness?: string;
    readonly model?: string;
    readonly platform?: string;
    readonly platformVersion?: string;
  }>;
}

interface NetworkInformationLike {
  readonly effectiveType?: string;
  readonly downlink?: number;
  readonly rtt?: number;
  readonly saveData?: boolean;
}

interface ExtendedNavigator extends Navigator {
  readonly userAgentData?: NavigatorUAData;
  readonly deviceMemory?: number;
  readonly connection?: NetworkInformationLike;
}

function read_webgl_renderer(): { readonly vendor?: string; readonly renderer?: string } {
  try {
    const canvas = document.createElement("canvas");
    const gl =
      (canvas.getContext("webgl") as WebGLRenderingContext | null) ??
      (canvas.getContext("experimental-webgl") as WebGLRenderingContext | null);
    if (!gl) return {};
    const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
    if (!debugInfo) return {};
    const vendor = gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL);
    const renderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
    return {
      vendor: typeof vendor === "string" && vendor.trim() ? vendor.trim().slice(0, 120) : undefined,
      renderer: typeof renderer === "string" && renderer.trim() ? renderer.trim().slice(0, 200) : undefined,
    };
  } catch {
    return {};
  }
}

async function collect_device_telemetry(): Promise<Record<string, string | number | boolean>> {
  const nav = navigator as ExtendedNavigator;
  const telemetry: Record<string, string | number | boolean> = {};

  try {
    telemetry.visitor_local_time = new Intl.DateTimeFormat("en-GB", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
      timeZoneName: "short",
    }).format(new Date());
  } catch {
    // Ignore Intl errors
  }

  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) telemetry.client_timezone = tz;
  } catch {
    // Ignore timezone errors
  }

  if (window.screen?.width && window.screen?.height) {
    telemetry.screen_resolution = `${window.screen.width}x${window.screen.height}`;
  }
  if (window.screen?.availWidth && window.screen?.availHeight) {
    telemetry.avail_screen = `${window.screen.availWidth}x${window.screen.availHeight}`;
  }
  if (window.innerWidth && window.innerHeight) {
    telemetry.viewport_size = `${window.innerWidth}x${window.innerHeight}`;
  }
  if (typeof window.devicePixelRatio === "number" && Number.isFinite(window.devicePixelRatio)) {
    telemetry.device_pixel_ratio = Math.round(window.devicePixelRatio * 100) / 100;
  }
  if (window.screen?.orientation?.type) {
    telemetry.orientation = window.screen.orientation.type;
  }
  try {
    telemetry.color_scheme = window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "dark" : "light";
  } catch {
    // Ignore media query errors
  }

  if (typeof nav.maxTouchPoints === "number") telemetry.touch_points = nav.maxTouchPoints;
  if (typeof nav.hardwareConcurrency === "number") telemetry.cpu_cores = nav.hardwareConcurrency;
  if (typeof nav.deviceMemory === "number") telemetry.device_memory_gb = nav.deviceMemory;

  if (Array.isArray(nav.languages) && nav.languages.length > 0) {
    telemetry.languages = nav.languages.slice(0, 5).join(", ");
  } else if (nav.language) {
    telemetry.languages = nav.language;
  }

  const conn = nav.connection;
  if (conn) {
    if (conn.effectiveType) telemetry.network_effective_type = conn.effectiveType;
    if (typeof conn.downlink === "number") telemetry.network_downlink_mbps = conn.downlink;
    if (typeof conn.rtt === "number") telemetry.network_rtt_ms = conn.rtt;
    if (typeof conn.saveData === "boolean") telemetry.network_save_data = conn.saveData;
  }

  const gpu = read_webgl_renderer();
  if (gpu.vendor) telemetry.gpu_vendor = gpu.vendor;
  if (gpu.renderer) telemetry.gpu_renderer = gpu.renderer;

  if (nav.userAgentData?.getHighEntropyValues) {
    try {
      const hints = await nav.userAgentData.getHighEntropyValues([
        "architecture",
        "bitness",
        "model",
        "platform",
        "platformVersion",
      ]);
      if (hints.architecture) telemetry.architecture = hints.architecture;
      if (hints.bitness) telemetry.bitness = hints.bitness;
      if (hints.model) telemetry.device_model = hints.model;
      if (hints.platform) telemetry.platform = hints.platform;
      if (hints.platformVersion) telemetry.platform_version = hints.platformVersion;
    } catch {
      if (nav.userAgentData.platform) telemetry.platform = nav.userAgentData.platform;
    }
  } else if (nav.userAgentData?.platform) {
    telemetry.platform = nav.userAgentData.platform;
  }

  return telemetry;
}

/**
 * First-party visitor telemetry beacon mounted in RootLayout.
 * Tracks public pages (/, /pricing, /privacy, /terms) and skips /admin, /dashboard, /login, /signup.
 */
export function VisitorTracker() {
  const pathname = usePathname();
  const lastTrackedRef = useRef<{ readonly key: string; readonly at: number } | null>(null);

  useEffect(() => {
    const trackCurrent = async () => {
      // Never record local development visits against the live analytics database.
      const currentHost = (window.location.hostname || "").trim().toLowerCase();
      if (
        currentHost === "localhost" ||
        currentHost === "127.0.0.1" ||
        currentHost === "::1" ||
        currentHost === "0.0.0.0" ||
        currentHost.endsWith(".localhost") ||
        currentHost.endsWith(".local")
      ) {
        return;
      }

      const currentPath = window.location.pathname || pathname || "/";
      if (EXCLUDED_PREFIXES.some((prefix) => currentPath === prefix || currentPath.startsWith(`${prefix}/`))) {
        return;
      }

      const routeQuery = `${currentPath}${window.location.search || ""}`;
      const now = Date.now();
      const prev = lastTrackedRef.current;
      if (prev && prev.key === routeQuery && now - prev.at < 2500) {
        return;
      }
      lastTrackedRef.current = { key: routeQuery, at: now };

      const params = new URLSearchParams(window.location.search);
      const hasClickId =
        params.has("gclid") ||
        params.has("fbclid") ||
        params.has("msclkid") ||
        params.has("li_fat_id") ||
        params.has("wbraid") ||
        params.has("gbraid");

      const telemetry = await collect_device_telemetry();
      const payload = JSON.stringify({
        path: currentPath,
        visited_url: window.location.href,
        route_query: routeQuery,
        hostname: window.location.hostname,
        referrer: document.referrer || null,
        utm_source: params.get("utm_source"),
        utm_medium: params.get("utm_medium"),
        utm_campaign: params.get("utm_campaign"),
        utm_term: params.get("utm_term"),
        utm_content: params.get("utm_content"),
        has_click_id: hasClickId,
        screen_resolution:
          typeof telemetry.screen_resolution === "string" ? telemetry.screen_resolution : null,
        viewport_size:
          typeof telemetry.viewport_size === "string" ? telemetry.viewport_size : null,
        language: navigator.language || null,
        client_timezone:
          typeof telemetry.client_timezone === "string" ? telemetry.client_timezone : null,
        telemetry,
      });

      try {
        if (navigator.sendBeacon) {
          const sent = navigator.sendBeacon(
            "/api/v1/visitors/track",
            new Blob([payload], { type: "application/json" })
          );
          if (sent) return;
        }
        void fetch("/api/v1/visitors/track", {
          method: "POST",
          body: payload,
          headers: { "Content-Type": "application/json" },
          keepalive: true,
          credentials: "same-origin",
        });
      } catch {
        // Non-fatal in private browsing modes
      }
    };

    void trackCurrent();
    const onPopState = () => {
      void trackCurrent();
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
    };
  }, [pathname]);

  return null;
}
