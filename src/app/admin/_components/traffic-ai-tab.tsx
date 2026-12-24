/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Traffic & AI Analytics Tab (Forest / Lime Light & Dark Theme)
 *
 * Uses Strike's native Admin Console `.adm-*` classes and Deep Forest (#1e2821)
 * + Electric Lime (#d6f58a) + Sage (#506b38) palette with full Light/Dark support.
 * ═══════════════════════════════════════════════════════════════════════════ */
"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  ExternalLink,
  Globe,
  Laptop,
  MapPin,
  Monitor,
  RefreshCw,
  Search,
  Smartphone,
  Sparkles,
  Tablet,
  Users,
  Wifi,
} from "lucide-react";
import type {
  AdminAnalyticsDashboardData,
  BotRankedItem,
  DailySeriesPoint,
  DeviceTelemetrySnapshot,
  RankedItem,
  RecentSessionSummary,
  VisitorProfileSummary,
} from "@/modules/analytics/admin_analytics.service";

const PRESETS = [
  { days: 7, label: "7d" },
  { days: 14, label: "14d" },
  { days: 30, label: "30d" },
  { days: 90, label: "90d" },
  { days: 365, label: "1y" },
] as const;

const KNOWN_PLATFORM_DOMAINS: ReadonlyArray<{ readonly match: RegExp; readonly domain: string }> = [
  { match: /chatgpt|openai/i, domain: "chatgpt.com" },
  { match: /perplexity/i, domain: "perplexity.ai" },
  { match: /claude|anthropic/i, domain: "claude.ai" },
  { match: /gemini|google/i, domain: "google.com" },
  { match: /copilot|bing/i, domain: "bing.com" },
  { match: /deepseek/i, domain: "deepseek.com" },
  { match: /grok/i, domain: "x.ai" },
  { match: /mistral/i, domain: "mistral.ai" },
  { match: /duckduckgo|duckassist/i, domain: "duckduckgo.com" },
  { match: /apple/i, domain: "apple.com" },
  { match: /meta|facebook/i, domain: "facebook.com" },
  { match: /instagram/i, domain: "instagram.com" },
  { match: /linkedin/i, domain: "linkedin.com" },
  { match: /twitter|x \/ twitter/i, domain: "x.com" },
  { match: /whatsapp/i, domain: "whatsapp.com" },
  { match: /youtube/i, domain: "youtube.com" },
  { match: /reddit/i, domain: "reddit.com" },
  { match: /yahoo/i, domain: "yahoo.com" },
];

function infer_favicon_domain(label: string): string | null {
  const clean = label.trim().toLowerCase();
  if (!clean || clean.includes("direct") || clean === "unknown") return null;
  for (const entry of KNOWN_PLATFORM_DOMAINS) {
    if (entry.match.test(clean)) return entry.domain;
  }
  if (/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(clean)) return clean;
  return null;
}

function country_code_to_flag(code: string | null | undefined): string {
  if (!code || code.length !== 2) return "";
  const upper = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return "";
  return String.fromCodePoint(
    0x1f1e6 + (upper.charCodeAt(0) - 65),
    0x1f1e6 + (upper.charCodeAt(1) - 65)
  );
}

function format_ist_timestamp(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(parsed);
  } catch {
    return iso;
  }
}

function DeviceTypeIcon({ device, accent }: { readonly device: string; readonly accent: string }) {
  const normalized = device.toLowerCase();
  if (normalized === "mobile") return <Smartphone size={14} style={{ color: accent, flexShrink: 0 }} aria-hidden />;
  if (normalized === "tablet") return <Tablet size={14} style={{ color: accent, flexShrink: 0 }} aria-hidden />;
  return <Monitor size={14} style={{ color: accent, flexShrink: 0 }} aria-hidden />;
}

function PlatformIcon({ label }: { readonly label: string }) {
  const domain = infer_favicon_domain(label);
  if (!domain) return <Globe size={14} style={{ color: "var(--muted)", flexShrink: 0 }} aria-hidden />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32`}
      alt=""
      width={15}
      height={15}
      style={{ width: 15, height: 15, borderRadius: 3, objectFit: "contain", flexShrink: 0 }}
      loading="lazy"
    />
  );
}

function RankingRows({
  items,
  emptyText,
  kind = "default",
  isDark,
}: {
  readonly items: readonly RankedItem[];
  readonly emptyText: string;
  readonly kind?: "default" | "path" | "platform" | "country" | "device";
  readonly isDark: boolean;
}) {
  if (items.length === 0) {
    return <p style={{ color: "var(--muted)", fontSize: 13, margin: "12px 0" }}>{emptyText}</p>;
  }

  const maxCount = Math.max(1, ...items.map((item) => item.count));
  const barFill = isDark ? "rgba(214, 245, 138, 0.14)" : "rgba(80, 107, 56, 0.11)";
  const accent = isDark ? "#d6f58a" : "#506b38";

  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
      {items.map((item) => {
        const widthPct = Math.max(4, Math.round((item.count / maxCount) * 100));
        const flag = kind === "country" ? country_code_to_flag(item.sublabel) : "";
        return (
          <li
            key={`${item.label}-${item.sublabel ?? ""}`}
            style={{
              position: "relative",
              overflow: "hidden",
              borderRadius: 9,
              border: "1px solid var(--line)",
              background: "var(--surface)",
            }}
          >
            <div
              style={{
                position: "absolute",
                inset: "0 auto 0 0",
                width: `${widthPct}%`,
                background: barFill,
                pointerEvents: "none",
              }}
            />
            <div
              style={{
                position: "relative",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                padding: "8px 12px",
                fontSize: 13,
              }}
            >
              <span style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                {kind === "platform" && <PlatformIcon label={item.label} />}
                {kind === "device" && <DeviceTypeIcon device={item.label} accent={accent} />}
                {kind === "country" && flag && <span aria-hidden>{flag}</span>}
                <span
                  title={item.label}
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    fontWeight: kind === "path" ? 500 : 600,
                    fontFamily: kind === "path" ? "ui-monospace, SFMono-Regular, Menlo, monospace" : "inherit",
                    fontSize: kind === "path" ? 12 : 13,
                    color: "var(--ink)",
                  }}
                >
                  {item.label}
                </span>
                {kind !== "country" && item.sublabel && (
                  <span className="adm-pill adm-pill-muted" style={{ fontSize: 10.5 }}>
                    {item.sublabel.replace("_", " ")}
                  </span>
                )}
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>
                <strong style={{ color: "var(--ink)" }}>{item.count.toLocaleString("en-IN")}</strong>
                <span style={{ color: "var(--muted)", fontSize: 11.5, width: 32, textAlign: "right" }}>
                  {item.percent}%
                </span>
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function BotRows({
  bots,
  emptyText,
  isDark,
}: {
  readonly bots: readonly BotRankedItem[];
  readonly emptyText: string;
  readonly isDark: boolean;
}) {
  if (bots.length === 0) {
    return <p style={{ color: "var(--muted)", fontSize: 13, margin: "12px 0" }}>{emptyText}</p>;
  }

  const maxCount = Math.max(1, ...bots.map((b) => b.count));
  const barFill = isDark ? "rgba(214, 245, 138, 0.14)" : "rgba(80, 107, 56, 0.11)";

  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
      {bots.map((bot) => {
        const widthPct = Math.max(4, Math.round((bot.count / maxCount) * 100));
        return (
          <li
            key={bot.bot_name}
            style={{
              position: "relative",
              overflow: "hidden",
              borderRadius: 9,
              border: "1px solid var(--line)",
              background: "var(--surface)",
            }}
          >
            <div
              style={{
                position: "absolute",
                inset: "0 auto 0 0",
                width: `${widthPct}%`,
                background: barFill,
                pointerEvents: "none",
              }}
            />
            <div
              style={{
                position: "relative",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                padding: "8px 12px",
                fontSize: 13,
              }}
            >
              <span style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                <PlatformIcon label={bot.bot_name} />
                <span style={{ fontWeight: 600, color: "var(--ink)" }}>{bot.bot_name}</span>
                <span className={`adm-pill ${bot.is_live_user_fetch ? "adm-pill-ok" : "adm-pill-muted"}`} style={{ fontSize: 10.5 }}>
                  {bot.is_live_user_fetch ? "Live prompt" : bot.bot_category.replace("_", " ")}
                </span>
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 10, fontVariantNumeric: "tabular-nums" }}>
                <span style={{ color: "var(--muted)", fontSize: 11.5 }}>{format_ist_timestamp(bot.last_seen_at)}</span>
                <strong style={{ color: "var(--ink)" }}>{bot.count.toLocaleString("en-IN")}</strong>
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function TelemetryDetailSheet({
  ip,
  location,
  coords,
  timezone,
  deviceType,
  os,
  browser,
  screen,
  viewport,
  language,
  userAgent,
  url,
  referrer,
  utm,
  telemetry,
  isDark,
}: {
  readonly ip: string | null;
  readonly location: string;
  readonly coords: string | null;
  readonly timezone: string | null;
  readonly deviceType: string;
  readonly os: string;
  readonly browser: string;
  readonly screen: string | null;
  readonly viewport: string | null;
  readonly language: string | null;
  readonly userAgent: string | null;
  readonly url?: string | null;
  readonly referrer?: string | null;
  readonly utm?: string | null;
  readonly telemetry: DeviceTelemetrySnapshot;
  readonly isDark: boolean;
}) {
  const headingColor = isDark ? "#d6f58a" : "#506b38";
  const boxBg = isDark ? "rgba(18, 26, 21, 0.72)" : "rgba(245, 246, 240, 0.9)";

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
        gap: 14,
        borderRadius: 10,
        border: "1px solid var(--line)",
        background: boxBg,
        padding: 14,
        fontSize: 12,
        lineHeight: 1.55,
      }}
    >
      <div>
        <p style={{ margin: "0 0 6px", fontWeight: 700, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", color: headingColor, display: "flex", alignItems: "center", gap: 5 }}>
          <MapPin size={12} aria-hidden /> Network &amp; Geo
        </p>
        <p style={{ margin: "2px 0" }}><span style={{ color: "var(--muted)" }}>IP:</span> <span style={{ fontFamily: "ui-monospace, monospace" }}>{ip ?? "—"}</span></p>
        <p style={{ margin: "2px 0" }}><span style={{ color: "var(--muted)" }}>Location:</span> {location}</p>
        {coords && <p style={{ margin: "2px 0" }}><span style={{ color: "var(--muted)" }}>Coords:</span> <span style={{ fontFamily: "ui-monospace, monospace" }}>{coords}</span></p>}
        <p style={{ margin: "2px 0" }}><span style={{ color: "var(--muted)" }}>Timezone:</span> {timezone ?? telemetry.client_timezone ?? telemetry.ip_timezone ?? "—"}</p>
        {telemetry.visitor_local_time && <p style={{ margin: "2px 0" }}><span style={{ color: "var(--muted)" }}>Local time:</span> {telemetry.visitor_local_time}</p>}
      </div>

      <div>
        <p style={{ margin: "0 0 6px", fontWeight: 700, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", color: headingColor, display: "flex", alignItems: "center", gap: 5 }}>
          <Cpu size={12} aria-hidden /> Device &amp; Display
        </p>
        <p style={{ margin: "2px 0" }}><span style={{ color: "var(--muted)" }}>Device:</span> {deviceType} · {os} · {browser}</p>
        <p style={{ margin: "2px 0" }}>
          <span style={{ color: "var(--muted)" }}>Screen / Viewport:</span>{" "}
          {screen ?? telemetry.screen_resolution ?? "—"} / {viewport ?? telemetry.viewport_size ?? "—"}
          {telemetry.device_pixel_ratio ? ` (${telemetry.device_pixel_ratio}x)` : ""}
        </p>
        {(telemetry.cpu_cores || telemetry.device_memory_gb || telemetry.architecture) && (
          <p style={{ margin: "2px 0" }}>
            <span style={{ color: "var(--muted)" }}>Hardware:</span>{" "}
            {[
              telemetry.architecture ? `${telemetry.architecture}${telemetry.bitness ? ` ${telemetry.bitness}-bit` : ""}` : null,
              telemetry.cpu_cores ? `${telemetry.cpu_cores} cores` : null,
              telemetry.device_memory_gb ? `${telemetry.device_memory_gb} GB RAM` : null,
            ].filter(Boolean).join(" · ")}
          </p>
        )}
        {telemetry.gpu_renderer && (
          <p style={{ margin: "2px 0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={telemetry.gpu_renderer}>
            <span style={{ color: "var(--muted)" }}>GPU:</span> {telemetry.gpu_renderer}
          </p>
        )}
        <p style={{ margin: "2px 0" }}>
          <span style={{ color: "var(--muted)" }}>Language:</span> {telemetry.languages ?? language ?? "—"}
          {telemetry.color_scheme ? ` · ${telemetry.color_scheme}` : ""}
        </p>
      </div>

      <div>
        <p style={{ margin: "0 0 6px", fontWeight: 700, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", color: headingColor, display: "flex", alignItems: "center", gap: 5 }}>
          <Wifi size={12} aria-hidden /> Session &amp; Connection
        </p>
        {(telemetry.network_effective_type || telemetry.network_downlink_mbps != null) && (
          <p style={{ margin: "2px 0" }}>
            <span style={{ color: "var(--muted)" }}>Network:</span>{" "}
            {[
              telemetry.network_effective_type?.toUpperCase(),
              telemetry.network_downlink_mbps != null ? `${telemetry.network_downlink_mbps} Mbps` : null,
              telemetry.network_rtt_ms != null ? `${telemetry.network_rtt_ms} ms RTT` : null,
            ].filter(Boolean).join(" · ")}
          </p>
        )}
        {url && <p style={{ margin: "2px 0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={url}><span style={{ color: "var(--muted)" }}>URL:</span> <span style={{ fontFamily: "ui-monospace, monospace" }}>{url}</span></p>}
        {referrer && <p style={{ margin: "2px 0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={referrer}><span style={{ color: "var(--muted)" }}>Referrer:</span> {referrer}</p>}
        {utm && <p style={{ margin: "2px 0" }}><span style={{ color: "var(--muted)" }}>UTM:</span> {utm}</p>}
        {userAgent && <p style={{ margin: "4px 0 0", wordBreak: "break-all", fontSize: 11, color: "var(--muted)" }}>{userAgent}</p>}
      </div>
    </div>
  );
}

export function TrafficAiTab({ isDark }: { readonly isDark: boolean }) {
  const [data, setData] = useState<AdminAnalyticsDashboardData | null>(null);
  const [activePreset, setActivePreset] = useState<number | null>(14);
  const [fromInput, setFromInput] = useState<string>("");
  const [toInput, setToInput] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [hoveredDay, setHoveredDay] = useState<DailySeriesPoint | null>(null);

  const [pagesTab, setPagesTab] = useState<"pages" | "hostnames">("pages");
  const [sourcesTab, setSourcesTab] = useState<"sources" | "referrers" | "utm">("sources");
  const [geoTab, setGeoTab] = useState<"countries" | "locations">("countries");
  const [techTab, setTechTab] = useState<"devices" | "os" | "browsers">("devices");
  const [aiLeftTab, setAiLeftTab] = useState<"ai_bots" | "ai_referrals" | "other_bots">("ai_bots");
  const [aiRightTab, setAiRightTab] = useState<"ai_pages" | "readiness">("ai_pages");
  const [directoryTab, setDirectoryTab] = useState<"visitors" | "sessions">("visitors");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [returningFilter, setReturningFilter] = useState<"all" | "returning" | "new">("all");
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);

  const fetchAnalytics = useCallback(async (params: { days?: number; from?: string; to?: string }) => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (params.days) qs.set("days", String(params.days));
      if (params.from) qs.set("from", params.from);
      if (params.to) qs.set("to", params.to);
      const res = await fetch(`/api/admin/analytics?${qs.toString()}`, {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!res.ok) throw new Error("Failed to load Traffic & AI analytics.");
      const next = (await res.json()) as AdminAnalyticsDashboardData;
      setData(next);
      setFromInput(next.range.from);
      setToInput(next.range.to);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load analytics.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAnalytics({ days: 14 });
  }, [fetchAnalytics]);

  const filteredVisitors = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.visitors.filter((v) => {
      if (returningFilter === "returning" && !v.is_returning) return false;
      if (returningFilter === "new" && v.is_returning) return false;
      if (!q) return true;
      return [
        v.ip_address,
        v.last_city,
        v.last_region,
        v.last_country,
        v.first_source_name,
        v.first_entry_path,
        v.last_browser_name,
        v.last_os_name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [data, returningFilter, searchQuery]);

  const filteredSessions = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.recent_sessions.filter((s) => {
      if (returningFilter === "returning" && !s.is_returning_visit) return false;
      if (returningFilter === "new" && s.is_returning_visit) return false;
      if (!q) return true;
      return [
        s.ip_address,
        s.city,
        s.region,
        s.country,
        s.source_name,
        s.entry_path,
        s.exit_path,
        s.browser_name,
        s.os_name,
        s.utm_campaign,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [data, returningFilter, searchQuery]);

  // Strike Forest/Lime palette tokens matching Light and Dark modes
  const primaryBarColor = isDark ? "#d6f58a" : "#1e2821";
  const returningBarColor = isDark ? "rgba(214, 245, 138, 0.36)" : "rgba(80, 107, 56, 0.36)";
  const trackColor = isDark ? "rgba(255, 255, 255, 0.1)" : "rgba(30, 40, 33, 0.1)";
  const tabBorderActive = isDark ? "#d6f58a" : "#1e2821";

  const tabBtnStyle = (active: boolean): React.CSSProperties => ({
    background: "transparent",
    border: "none",
    borderBottom: active ? `2px solid ${tabBorderActive}` : "2px solid transparent",
    color: active ? "var(--ink)" : "var(--muted)",
    fontWeight: active ? 700 : 500,
    fontSize: 13,
    padding: "4px 2px 6px",
    cursor: "pointer",
  });

  const handlePresetClick = (days: number) => {
    setActivePreset(days);
    void fetchAnalytics({ days });
  };

  const handleCustomApply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromInput || !toInput) return;
    setActivePreset(null);
    void fetchAnalytics({ from: fromInput, to: toInput });
  };

  const handleRefresh = () => {
    if (activePreset) void fetchAnalytics({ days: activePreset });
    else void fetchAnalytics({ from: fromInput, to: toInput });
  };

  const maxDay = Math.max(4, data?.peak_daily_visits ?? 0);
  const donutC = 2 * Math.PI * 52;
  const totalVisits = data?.new_vs_returning.total_visits ?? 0;
  const newStroke = totalVisits > 0 ? ((data?.new_vs_returning.new_visits ?? 0) / totalVisits) * donutC : 0;
  const retStroke = totalVisits > 0 ? ((data?.new_vs_returning.returning_visits ?? 0) / totalVisits) * donutC : 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="adm-page-head">
        <div>
          <h1 className="adm-page-title">Traffic &amp; AI Analytics</h1>
          <p className="adm-page-sub">
            Deduplicated visitors, returning sessions, referrers, device telemetry, and verified AI crawler activity.
          </p>
        </div>
      </div>

      {/* Controls Bar */}
      <section className="adm-card" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "14px 16px" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {PRESETS.map((p) => (
            <button
              key={p.days}
              type="button"
              onClick={() => handlePresetClick(p.days)}
              disabled={loading}
              className={activePreset === p.days ? "adm-btn-primary" : "adm-btn-secondary"}
              style={{ padding: "6px 12px", fontSize: 12, minHeight: 32 }}
            >
              {p.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleCustomApply} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <input
            type="date"
            aria-label="From date"
            className="adm-input"
            value={fromInput}
            max={data?.range.today_ist}
            onChange={(e) => setFromInput(e.target.value)}
            style={{ width: 140, padding: "5px 9px", fontSize: 12 }}
          />
          <span style={{ color: "var(--muted)", fontSize: 12 }}>to</span>
          <input
            type="date"
            aria-label="To date"
            className="adm-input"
            value={toInput}
            max={data?.range.today_ist}
            onChange={(e) => setToInput(e.target.value)}
            style={{ width: 140, padding: "5px 9px", fontSize: 12 }}
          />
          <button type="submit" disabled={loading} className="adm-btn-secondary" style={{ padding: "6px 12px", fontSize: 12, minHeight: 32 }}>
            Apply
          </button>
          <button type="button" onClick={handleRefresh} disabled={loading} className="adm-btn-primary" style={{ padding: "6px 12px", fontSize: 12, minHeight: 32 }}>
            <RefreshCw size={13} style={{ animation: loading ? "spin 1s linear infinite" : undefined }} aria-hidden />
            Refresh
          </button>
        </form>
      </section>

      {error && (
        <div className="adm-card" style={{ borderColor: "#ef4444", color: "#ef4444", fontSize: 13 }}>
          {error}
        </div>
      )}

      {!data ? (
        <div className="adm-card" style={{ padding: 28, textAlign: "center", color: "var(--muted)", fontSize: 13 }}>
          Loading Traffic &amp; AI analytics…
        </div>
      ) : (
        <>
          {/* Band 1: 5 KPI Cards */}
          <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14 }}>
            <div className="adm-card">
              <div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Visitors today</div>
              <div style={{ fontSize: 28, fontWeight: 750, color: "var(--ink)", marginTop: 4, fontVariantNumeric: "tabular-nums" }}>
                {data.kpis.visitors_today.toLocaleString("en-IN")}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 4 }}>
                Unique (IST) · {data.kpis.sessions_today.toLocaleString("en-IN")} session{data.kpis.sessions_today === 1 ? "" : "s"}
              </div>
            </div>

            <div className="adm-card">
              <div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Last 7 days</div>
              <div style={{ fontSize: 28, fontWeight: 750, color: "var(--ink)", marginTop: 4, fontVariantNumeric: "tabular-nums" }}>
                {data.kpis.visitors_this_week.toLocaleString("en-IN")}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 4 }}>
                Unique (7d) · {data.kpis.sessions_this_week.toLocaleString("en-IN")} sessions
              </div>
            </div>

            <div className="adm-card">
              <div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Pageviews</div>
              <div style={{ fontSize: 28, fontWeight: 750, color: "var(--ink)", marginTop: 4, fontVariantNumeric: "tabular-nums" }}>
                {data.kpis.total_pageviews.toLocaleString("en-IN")}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 4 }}>
                In selected range ({data.range.days}d)
              </div>
            </div>

            <div className="adm-card">
              <div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Came from AI</div>
              <div style={{ fontSize: 28, fontWeight: 750, color: "var(--ink)", marginTop: 4, fontVariantNumeric: "tabular-nums" }}>
                {data.kpis.came_from_ai.toLocaleString("en-IN")}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 4 }}>AI answer clicks</div>
            </div>

            <div className="adm-card">
              <div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>AI crawls</div>
              <div style={{ fontSize: 28, fontWeight: 750, color: "var(--ink)", marginTop: 4, fontVariantNumeric: "tabular-nums" }}>
                {data.kpis.ai_crawls.toLocaleString("en-IN")}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 4 }}>
                {data.kpis.ai_live_fetches.toLocaleString("en-IN")} live fetches · {data.kpis.llms_txt_reads.toLocaleString("en-IN")} llms.txt
              </div>
            </div>
          </section>

          {/* Band 2: Stacked Bar Chart (8 cols) + New vs Returning Donut (4 cols) */}
          <section className="adm-grid-12">
            <div className="adm-card adm-col-8">
              <div className="adm-card-head">
                <div>
                  <h2 className="adm-card-title">Visitors each day</h2>
                  <p className="adm-card-sub">
                    {data.range.from} to {data.range.to} ({data.range.days}d) · Peak: {data.peak_daily_visits} / day
                  </p>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 12, color: "var(--muted)" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <span style={{ width: 10, height: 10, borderRadius: 2, background: primaryBarColor }} /> New
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <span style={{ width: 10, height: 10, borderRadius: 2, background: returningBarColor }} /> Returning
                  </span>
                </div>
              </div>

              <div
                style={{
                  minHeight: 30,
                  padding: "6px 10px",
                  borderRadius: 8,
                  background: isDark ? "rgba(255,255,255,0.04)" : "rgba(30,40,33,0.04)",
                  fontSize: 12,
                  color: "var(--muted)",
                  marginBottom: 12,
                }}
              >
                {hoveredDay ? (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 14, color: "var(--ink)" }}>
                    <strong style={{ fontFamily: "ui-monospace, monospace" }}>{hoveredDay.date}</strong>
                    <span><strong>{hoveredDay.new_visitors}</strong> new</span>
                    <span><strong>{hoveredDay.returning_visitors}</strong> returning</span>
                    <span><strong>{hoveredDay.pageviews}</strong> pageviews</span>
                    <span style={{ color: isDark ? "#d6f58a" : "#506b38" }}><strong>{hoveredDay.ai_crawls}</strong> AI crawls</span>
                  </div>
                ) : (
                  <span>Hover any day bar to inspect daily new vs returning visits, pageviews, and AI crawls.</span>
                )}
              </div>

              <div style={{ height: 185, display: "flex", alignItems: "flex-end", gap: 4, borderBottom: "1px solid var(--line)", paddingBottom: 4 }}>
                {data.daily_series.map((row) => {
                  const totalPct = (row.total_visits / maxDay) * 100;
                  const newPartPct = row.total_visits > 0 ? (row.new_visitors / row.total_visits) * 100 : 0;
                  const retPartPct = row.total_visits > 0 ? 100 - newPartPct : 0;
                  const isActive = hoveredDay?.date === row.date;
                  return (
                    <div
                      key={row.date}
                      onMouseEnter={() => setHoveredDay(row)}
                      onMouseLeave={() => setHoveredDay(null)}
                      style={{ flex: 1, height: "100%", display: "flex", alignItems: "flex-end", justifyContent: "center", cursor: "pointer" }}
                    >
                      <div
                        style={{
                          width: "100%",
                          maxWidth: 26,
                          height: `${Math.max(totalPct, row.total_visits > 0 ? 5 : 2)}%`,
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "flex-end",
                          overflow: "hidden",
                          borderRadius: "5px 5px 0 0",
                          background: trackColor,
                          outline: isActive ? `2px solid ${primaryBarColor}` : "none",
                        }}
                      >
                        {row.new_visitors > 0 && <div style={{ width: "100%", height: `${newPartPct}%`, background: primaryBarColor }} />}
                        {row.returning_visitors > 0 && <div style={{ width: "100%", height: `${retPartPct}%`, background: returningBarColor }} />}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--muted)", marginTop: 6, fontVariantNumeric: "tabular-nums" }}>
                <span>{data.range.from}</span>
                <span>{data.kpis.unique_visitors_in_range.toLocaleString("en-IN")} unique visitors in range</span>
                <span>{data.range.to}</span>
              </div>
            </div>

            <div className="adm-card adm-col-4">
              <div className="adm-card-head">
                <h2 className="adm-card-title">
                  <Users size={15} aria-hidden /> New vs returning
                </h2>
              </div>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", paddingTop: 6 }}>
                <div style={{ position: "relative", width: 152, height: 152 }}>
                  <svg viewBox="0 0 128 128" style={{ width: "100%", height: "100%", transform: "rotate(-90deg)" }} aria-label="New versus returning visitors">
                    <circle cx="64" cy="64" r="52" fill="none" stroke={trackColor} strokeWidth="14" />
                    {newStroke > 0 && (
                      <circle cx="64" cy="64" r="52" fill="none" stroke={primaryBarColor} strokeWidth="14" strokeDasharray={`${newStroke} ${donutC}`} />
                    )}
                    {retStroke > 0 && (
                      <circle cx="64" cy="64" r="52" fill="none" stroke={returningBarColor} strokeWidth="14" strokeDasharray={`${retStroke} ${donutC}`} strokeDashoffset={-newStroke} />
                    )}
                  </svg>
                  <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
                    <strong style={{ fontSize: 28, fontWeight: 750, color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}>
                      {totalVisits.toLocaleString("en-IN")}
                    </strong>
                    <span style={{ fontSize: 11.5, color: "var(--muted)" }}>total visits</span>
                  </div>
                </div>

                <div style={{ width: "100%", marginTop: 18, display: "flex", flexDirection: "column", gap: 8, fontSize: 13 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      <span style={{ width: 9, height: 9, borderRadius: "50%", background: primaryBarColor }} /> New visitors
                    </span>
                    <span style={{ fontVariantNumeric: "tabular-nums" }}>
                      <strong>{data.new_vs_returning.new_visits.toLocaleString("en-IN")}</strong>{" "}
                      <span style={{ color: "var(--muted)", fontSize: 12 }}>{data.new_vs_returning.new_percent}%</span>
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      <span style={{ width: 9, height: 9, borderRadius: "50%", background: returningBarColor }} /> Returning
                    </span>
                    <span style={{ fontVariantNumeric: "tabular-nums" }}>
                      <strong>{data.new_vs_returning.returning_visits.toLocaleString("en-IN")}</strong>{" "}
                      <span style={{ color: "var(--muted)", fontSize: 12 }}>{data.new_vs_returning.returning_percent}%</span>
                    </span>
                  </div>
                </div>
                <p style={{ width: "100%", borderTop: "1px solid var(--line)", marginTop: 14, paddingTop: 10, fontSize: 11.5, color: "var(--muted)" }}>
                  Cookie + IP deduplicated (30-min sessions, IST).
                </p>
              </div>
            </div>
          </section>

          {/* Band 3: 2x2 Tabbed Breakdowns */}
          <section className="adm-grid-12">
            <div className="adm-card adm-col-6">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--line)", paddingBottom: 8, marginBottom: 12 }}>
                <div style={{ display: "flex", gap: 14 }}>
                  <button type="button" style={tabBtnStyle(pagesTab === "pages")} onClick={() => setPagesTab("pages")}>Pages</button>
                  <button type="button" style={tabBtnStyle(pagesTab === "hostnames")} onClick={() => setPagesTab("hostnames")}>Hostnames</button>
                </div>
                <span style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--muted)" }}>Views</span>
              </div>
              {pagesTab === "pages" ? (
                <RankingRows items={data.pages} kind="path" emptyText="No pageviews recorded in this range yet." isDark={isDark} />
              ) : (
                <RankingRows items={data.hostnames} kind="default" emptyText="No hostnames recorded yet." isDark={isDark} />
              )}
            </div>

            <div className="adm-card adm-col-6">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--line)", paddingBottom: 8, marginBottom: 12 }}>
                <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
                  <button type="button" style={tabBtnStyle(sourcesTab === "sources")} onClick={() => setSourcesTab("sources")}>All Sources</button>
                  <button type="button" style={tabBtnStyle(sourcesTab === "referrers")} onClick={() => setSourcesTab("referrers")}>Referrers</button>
                  <button type="button" style={tabBtnStyle(sourcesTab === "utm")} onClick={() => setSourcesTab("utm")}>UTM Campaigns</button>
                </div>
                <span style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--muted)" }}>Visits</span>
              </div>
              {sourcesTab === "sources" && (
                <RankingRows items={data.traffic_sources} kind="platform" emptyText="No traffic sources recorded in this range yet." isDark={isDark} />
              )}
              {sourcesTab === "referrers" && (
                <RankingRows items={data.referrers} kind="platform" emptyText="No external referrer domains recorded in this range yet." isDark={isDark} />
              )}
              {sourcesTab === "utm" && (
                <RankingRows items={data.utm_campaigns} kind="default" emptyText="No UTM campaign visits recorded in this range yet." isDark={isDark} />
              )}
            </div>

            <div className="adm-card adm-col-6">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--line)", paddingBottom: 8, marginBottom: 12 }}>
                <div style={{ display: "flex", gap: 14 }}>
                  <button type="button" style={tabBtnStyle(geoTab === "countries")} onClick={() => setGeoTab("countries")}>Countries</button>
                  <button type="button" style={tabBtnStyle(geoTab === "locations")} onClick={() => setGeoTab("locations")}>Cities &amp; Regions</button>
                </div>
                <MapPin size={14} style={{ color: "var(--muted)" }} aria-hidden />
              </div>
              {geoTab === "countries" ? (
                <RankingRows items={data.countries} kind="country" emptyText="Country breakdown fills automatically with new sessions." isDark={isDark} />
              ) : (
                <RankingRows items={data.locations} kind="country" emptyText="City & region breakdown fills automatically with new sessions." isDark={isDark} />
              )}
            </div>

            <div className="adm-card adm-col-6">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--line)", paddingBottom: 8, marginBottom: 12 }}>
                <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
                  <button type="button" style={tabBtnStyle(techTab === "devices")} onClick={() => setTechTab("devices")}>Devices</button>
                  <button type="button" style={tabBtnStyle(techTab === "os")} onClick={() => setTechTab("os")}>Operating Systems</button>
                  <button type="button" style={tabBtnStyle(techTab === "browsers")} onClick={() => setTechTab("browsers")}>Browsers</button>
                </div>
                <Laptop size={14} style={{ color: "var(--muted)" }} aria-hidden />
              </div>
              {techTab === "devices" && (
                <RankingRows items={data.devices} kind="device" emptyText="Device breakdown fills automatically with traffic." isDark={isDark} />
              )}
              {techTab === "os" && (
                <RankingRows items={data.operating_systems} kind="default" emptyText="OS breakdown fills automatically with new sessions." isDark={isDark} />
              )}
              {techTab === "browsers" && (
                <RankingRows items={data.browsers} kind="default" emptyText="Browser breakdown fills automatically with new sessions." isDark={isDark} />
              )}
            </div>
          </section>

          {/* Band 4: AI Crawlers, Referrals, Search Bots & AI Readiness */}
          <section className="adm-grid-12">
            <div className="adm-card adm-col-6">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--line)", paddingBottom: 8, marginBottom: 12 }}>
                <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
                  <button type="button" style={tabBtnStyle(aiLeftTab === "ai_bots")} onClick={() => setAiLeftTab("ai_bots")}>AI Bots</button>
                  <button type="button" style={tabBtnStyle(aiLeftTab === "ai_referrals")} onClick={() => setAiLeftTab("ai_referrals")}>AI Referrals</button>
                  <button type="button" style={tabBtnStyle(aiLeftTab === "other_bots")} onClick={() => setAiLeftTab("other_bots")}>Search &amp; Social Bots</button>
                </div>
                <Bot size={15} style={{ color: "var(--muted)" }} aria-hidden />
              </div>
              {aiLeftTab === "ai_bots" && (
                <>
                  <BotRows bots={data.ai_bots} emptyText="No AI bot crawls logged in this range yet." isDark={isDark} />
                  <p style={{ marginTop: 10, fontSize: 11.5, color: "var(--muted)" }}>
                    Live prompt fetchers (ChatGPT-User, Claude-User, Perplexity-User, MistralAI-User) open Strike in real time to answer a user&apos;s question.
                  </p>
                </>
              )}
              {aiLeftTab === "ai_referrals" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <RankingRows items={data.ai_referrals} kind="platform" emptyText="No visitor clicks from AI assistants in this range yet." isDark={isDark} />
                  {data.ai_landing_pages.length > 0 && (
                    <div>
                      <p style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--muted)", margin: "0 0 8px" }}>
                        Top AI Landing Pages
                      </p>
                      <RankingRows items={data.ai_landing_pages} kind="path" emptyText="" isDark={isDark} />
                    </div>
                  )}
                </div>
              )}
              {aiLeftTab === "other_bots" && (
                <BotRows bots={data.other_bots} emptyText="Search engine and social preview crawls (Googlebot, Bingbot, WhatsApp, LinkedIn) will appear here." isDark={isDark} />
              )}
            </div>

            <div className="adm-card adm-col-6">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--line)", paddingBottom: 8, marginBottom: 12 }}>
                <div style={{ display: "flex", gap: 14 }}>
                  <button type="button" style={tabBtnStyle(aiRightTab === "ai_pages")} onClick={() => setAiRightTab("ai_pages")}>Pages AI Read Most</button>
                  <button type="button" style={tabBtnStyle(aiRightTab === "readiness")} onClick={() => setAiRightTab("readiness")}>AI Readiness Check</button>
                </div>
                <Sparkles size={15} style={{ color: "var(--muted)" }} aria-hidden />
              </div>
              {aiRightTab === "ai_pages" ? (
                <RankingRows items={data.ai_top_pages} kind="path" emptyText="No AI-crawled pages recorded in this range yet." isDark={isDark} />
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {data.ai_readiness.map((item) => (
                    <div
                      key={item.id}
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        justifyContent: "space-between",
                        gap: 10,
                        padding: 12,
                        borderRadius: 10,
                        border: "1px solid var(--line)",
                        background: isDark ? "rgba(255,255,255,0.03)" : "rgba(245,246,240,0.65)",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                          <CheckCircle2 size={14} style={{ color: isDark ? "#d6f58a" : "#3d805c", flexShrink: 0 }} aria-hidden />
                          <strong style={{ fontSize: 13, color: "var(--ink)" }}>{item.title}</strong>
                          <span className={`adm-pill ${item.status === "active" ? "adm-pill-ok" : "adm-pill-warn"}`} style={{ fontSize: 10.5 }}>
                            {item.status === "active" ? "Active" : "Paused"}
                          </span>
                        </div>
                        <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--muted)" }}>{item.description}</p>
                      </div>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="adm-btn-secondary"
                        style={{ padding: "5px 10px", fontSize: 11.5, minHeight: 28, flexShrink: 0 }}
                      >
                        Open <ExternalLink size={11} aria-hidden />
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Band 5: Deduplicated Visitors & Recent Sessions */}
          <section className="adm-card">
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12, borderBottom: "1px solid var(--line)", paddingBottom: 10, marginBottom: 14 }}>
              <div style={{ display: "flex", gap: 16 }}>
                <button
                  type="button"
                  style={tabBtnStyle(directoryTab === "visitors")}
                  onClick={() => {
                    setDirectoryTab("visitors");
                    setExpandedRowId(null);
                  }}
                >
                  Deduplicated Visitors ({filteredVisitors.length})
                </button>
                <button
                  type="button"
                  style={tabBtnStyle(directoryTab === "sessions")}
                  onClick={() => {
                    setDirectoryTab("sessions");
                    setExpandedRowId(null);
                  }}
                >
                  Recent Sessions ({filteredSessions.length})
                </button>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                <div style={{ position: "relative" }}>
                  <Search size={13} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)", pointerEvents: "none" }} aria-hidden />
                  <input
                    type="search"
                    className="adm-input"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search IP, city, source, path…"
                    style={{ width: 220, paddingLeft: 30, fontSize: 12 }}
                  />
                </div>
                {(["all", "returning", "new"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setReturningFilter(f)}
                    className={returningFilter === f ? "adm-btn-primary" : "adm-btn-secondary"}
                    style={{ padding: "5px 11px", fontSize: 11.5, minHeight: 30, textTransform: "capitalize" }}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {directoryTab === "visitors" ? (
              filteredVisitors.length === 0 ? (
                <p style={{ color: "var(--muted)", fontSize: 13, textAlign: "center", padding: "24px 0" }}>
                  No granular visitor profiles recorded yet — new public visits will appear here automatically with IP, location, and device telemetry.
                </p>
              ) : (
                <div className="adm-table-wrap">
                  <table className="adm-table">
                    <thead>
                      <tr>
                        <th>Visitor &amp; IP</th>
                        <th>Location</th>
                        <th>Source &amp; Entry</th>
                        <th>Device</th>
                        <th style={{ textAlign: "right" }}>Visits / Views</th>
                        <th style={{ textAlign: "right" }}>Last Seen</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredVisitors.map((v: VisitorProfileSummary) => {
                        const isOpen = expandedRowId === v.id;
                        const loc = [v.last_city, v.last_region, v.last_country].filter(Boolean).join(", ") || "Unknown";
                        const flag = country_code_to_flag(v.last_country_code);
                        const coords =
                          v.last_latitude != null && v.last_longitude != null
                            ? `${v.last_latitude.toFixed(4)}, ${v.last_longitude.toFixed(4)}`
                            : null;
                        return (
                          <Fragment key={v.id}>
                            <tr onClick={() => setExpandedRowId(isOpen ? null : v.id)} style={{ cursor: "pointer" }}>
                              <td>
                                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                  {isOpen ? <ChevronUp size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}
                                  <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 12 }}>{v.ip_address ?? "Anonymous"}</span>
                                  <span className={`adm-pill ${v.is_returning ? "adm-pill-ok" : "adm-pill-muted"}`} style={{ fontSize: 10.5 }}>
                                    {v.is_returning ? "Returning" : "New"}
                                  </span>
                                </div>
                              </td>
                              <td style={{ fontSize: 12.5 }}>{flag ? `${flag} ` : ""}{loc}</td>
                              <td>
                                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600 }}>
                                  <PlatformIcon label={v.first_source_name} />
                                  <span>{v.first_source_name}</span>
                                </div>
                                <div style={{ fontSize: 11, color: "var(--muted)", fontFamily: "ui-monospace, monospace" }}>{v.first_entry_path}</div>
                              </td>
                              <td style={{ fontSize: 12.5 }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                  <DeviceTypeIcon device={v.last_device_type} accent={isDark ? "#d6f58a" : "#506b38"} />
                                  <span>{[v.last_os_name, v.last_browser_name].filter(Boolean).join(" · ") || v.last_device_type}</span>
                                </div>
                              </td>
                              <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", fontSize: 12.5 }}>
                                <strong>{v.visit_count}</strong> <span style={{ color: "var(--muted)" }}>/ {v.total_pageviews}</span>
                              </td>
                              <td style={{ textAlign: "right", fontSize: 12, color: "var(--muted)", whiteSpace: "nowrap" }}>
                                {format_ist_timestamp(v.last_seen_at)}
                              </td>
                            </tr>
                            {isOpen && (
                              <tr>
                                <td colSpan={6} style={{ padding: "8px 12px 14px" }}>
                                  <TelemetryDetailSheet
                                    ip={v.ip_address}
                                    location={loc}
                                    coords={coords}
                                    timezone={v.last_timezone}
                                    deviceType={v.last_device_type}
                                    os={v.last_os_name ?? "Unknown"}
                                    browser={v.last_browser_name ?? "Unknown"}
                                    screen={v.last_screen_resolution}
                                    viewport={v.device_telemetry.viewport_size ?? null}
                                    language={v.last_language}
                                    userAgent={v.last_user_agent}
                                    telemetry={v.device_telemetry}
                                    isDark={isDark}
                                  />
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )
            ) : filteredSessions.length === 0 ? (
              <p style={{ color: "var(--muted)", fontSize: 13, textAlign: "center", padding: "24px 0" }}>
                No granular sessions recorded in this date range yet.
              </p>
            ) : (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Started (IST)</th>
                      <th>IP &amp; Location</th>
                      <th>Journey</th>
                      <th>Source</th>
                      <th>Device</th>
                      <th style={{ textAlign: "right" }}>Pages</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSessions.map((s: RecentSessionSummary) => {
                      const isOpen = expandedRowId === s.id;
                      const loc = [s.city, s.region, s.country].filter(Boolean).join(", ") || "Unknown";
                      const flag = country_code_to_flag(s.country_code);
                      const coords =
                        s.latitude != null && s.longitude != null
                          ? `${s.latitude.toFixed(4)}, ${s.longitude.toFixed(4)}`
                          : null;
                      const utmSummary = [s.utm_source, s.utm_medium, s.utm_campaign].filter(Boolean).join(" / ") || null;
                      return (
                        <Fragment key={s.id}>
                          <tr onClick={() => setExpandedRowId(isOpen ? null : s.id)} style={{ cursor: "pointer" }}>
                            <td style={{ fontSize: 12, whiteSpace: "nowrap" }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                {isOpen ? <ChevronUp size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}
                                <span>{format_ist_timestamp(s.started_at)}</span>
                                <span className={`adm-pill ${s.is_returning_visit ? "adm-pill-ok" : "adm-pill-muted"}`} style={{ fontSize: 10.5 }}>
                                  {s.is_returning_visit ? "Returning" : "New"}
                                </span>
                              </div>
                            </td>
                            <td style={{ fontSize: 12 }}>
                              <div style={{ fontFamily: "ui-monospace, monospace" }}>{s.ip_address ?? "Anonymous"}</div>
                              <div style={{ color: "var(--muted)", fontSize: 11.5 }}>{flag ? `${flag} ` : ""}{loc}</div>
                            </td>
                            <td style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5 }}>
                              <div>{s.entry_path}</div>
                              {s.exit_path !== s.entry_path && <div style={{ color: "var(--muted)" }}>→ {s.exit_path}</div>}
                            </td>
                            <td style={{ fontSize: 12.5 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
                                <PlatformIcon label={s.source_name} />
                                <span>{s.source_name}</span>
                              </div>
                              {s.is_ai_referral && <span className="adm-pill adm-pill-lime" style={{ fontSize: 10 }}>AI Referral</span>}
                            </td>
                            <td style={{ fontSize: 12.5 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                <DeviceTypeIcon device={s.device_type} accent={isDark ? "#d6f58a" : "#506b38"} />
                                <span>{[s.os_name, s.browser_name].filter(Boolean).join(" · ") || s.device_type}</span>
                              </div>
                            </td>
                            <td style={{ textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{s.pageviews_count}</td>
                          </tr>
                          {isOpen && (
                            <tr>
                              <td colSpan={6} style={{ padding: "8px 12px 14px" }}>
                                <TelemetryDetailSheet
                                  ip={s.ip_address}
                                  location={loc}
                                  coords={coords}
                                  timezone={s.timezone}
                                  deviceType={s.device_type}
                                  os={[s.os_name, s.os_version].filter(Boolean).join(" ") || "Unknown"}
                                  browser={[s.browser_name, s.browser_version].filter(Boolean).join(" ") || "Unknown"}
                                  screen={s.screen_resolution}
                                  viewport={s.viewport_size}
                                  language={s.language}
                                  userAgent={s.user_agent}
                                  url={s.visited_url}
                                  referrer={s.referrer_url}
                                  utm={utmSummary}
                                  telemetry={s.device_telemetry}
                                  isDark={isDark}
                                />
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
