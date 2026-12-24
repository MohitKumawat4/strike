import { createSupabaseAdminClient } from "@/database/supabase/server";
import { get_ist_date_string } from "@/modules/analytics/visitor_tracking";

export interface DailySeriesPoint {
  readonly date: string;
  readonly new_visitors: number;
  readonly returning_visitors: number;
  readonly total_visits: number;
  readonly pageviews: number;
  readonly ai_crawls: number;
}

export interface RankedItem {
  readonly label: string;
  readonly sublabel?: string | null;
  readonly count: number;
  readonly percent: number;
}

export interface BotRankedItem {
  readonly bot_name: string;
  readonly bot_category: string;
  readonly is_live_user_fetch: boolean;
  readonly count: number;
  readonly last_seen_at: string;
}

export interface DeviceTelemetrySnapshot {
  readonly visitor_local_time?: string | null;
  readonly architecture?: string | null;
  readonly bitness?: string | null;
  readonly platform?: string | null;
  readonly platform_version?: string | null;
  readonly device_model?: string | null;
  readonly screen_resolution?: string | null;
  readonly avail_screen?: string | null;
  readonly viewport_size?: string | null;
  readonly device_pixel_ratio?: number | null;
  readonly orientation?: string | null;
  readonly color_scheme?: string | null;
  readonly touch_points?: number | null;
  readonly cpu_cores?: number | null;
  readonly device_memory_gb?: number | null;
  readonly gpu_vendor?: string | null;
  readonly gpu_renderer?: string | null;
  readonly network_effective_type?: string | null;
  readonly network_downlink_mbps?: number | null;
  readonly network_rtt_ms?: number | null;
  readonly network_save_data?: boolean | null;
  readonly languages?: string | null;
  readonly client_timezone?: string | null;
  readonly ip_timezone?: string | null;
}

export interface VisitorProfileSummary {
  readonly id: string;
  readonly ip_address: string | null;
  readonly visit_count: number;
  readonly total_pageviews: number;
  readonly is_returning: boolean;
  readonly first_seen_at: string;
  readonly last_seen_at: string;
  readonly first_source_category: string;
  readonly first_source_name: string;
  readonly first_referrer_domain: string | null;
  readonly first_entry_path: string;
  readonly last_country: string | null;
  readonly last_country_code: string | null;
  readonly last_region: string | null;
  readonly last_city: string | null;
  readonly last_latitude: number | null;
  readonly last_longitude: number | null;
  readonly last_timezone: string | null;
  readonly last_device_type: string;
  readonly last_os_name: string | null;
  readonly last_browser_name: string | null;
  readonly last_screen_resolution: string | null;
  readonly last_language: string | null;
  readonly last_user_agent: string | null;
  readonly device_telemetry: DeviceTelemetrySnapshot;
}

export interface RecentSessionSummary {
  readonly id: string;
  readonly visitor_id: string;
  readonly ip_address: string | null;
  readonly started_at: string;
  readonly last_activity_at: string;
  readonly visit_date_ist: string;
  readonly is_returning_visit: boolean;
  readonly pageviews_count: number;
  readonly entry_path: string;
  readonly exit_path: string;
  readonly visited_url: string | null;
  readonly route_query: string | null;
  readonly referrer_url: string | null;
  readonly source_category: string;
  readonly source_name: string;
  readonly referrer_domain: string | null;
  readonly is_ai_referral: boolean;
  readonly ai_provider: string | null;
  readonly utm_source: string | null;
  readonly utm_medium: string | null;
  readonly utm_campaign: string | null;
  readonly country: string | null;
  readonly country_code: string | null;
  readonly region: string | null;
  readonly city: string | null;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly timezone: string | null;
  readonly device_type: string;
  readonly os_name: string | null;
  readonly os_version: string | null;
  readonly browser_name: string | null;
  readonly browser_version: string | null;
  readonly screen_resolution: string | null;
  readonly viewport_size: string | null;
  readonly language: string | null;
  readonly user_agent: string | null;
  readonly device_telemetry: DeviceTelemetrySnapshot;
}

export interface AiReadinessItem {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly status: "active" | "paused";
  readonly url: string;
}

export interface AdminAnalyticsDashboardData {
  readonly range: {
    readonly from: string;
    readonly to: string;
    readonly days: number;
    readonly today_ist: string;
  };
  readonly kpis: {
    readonly visitors_today: number;
    readonly sessions_today: number;
    readonly visitors_this_week: number;
    readonly sessions_this_week: number;
    readonly came_from_ai: number;
    readonly ai_crawls: number;
    readonly ai_live_fetches: number;
    readonly llms_txt_reads: number;
    readonly search_engine_crawls: number;
    readonly total_pageviews: number;
    readonly unique_visitors_in_range: number;
  };
  readonly daily_series: readonly DailySeriesPoint[];
  readonly peak_daily_visits: number;
  readonly new_vs_returning: {
    readonly total_visits: number;
    readonly new_visits: number;
    readonly returning_visits: number;
    readonly new_percent: number;
    readonly returning_percent: number;
  };
  readonly traffic_sources: readonly RankedItem[];
  readonly ai_referrals: readonly RankedItem[];
  readonly ai_landing_pages: readonly RankedItem[];
  readonly ai_bots: readonly BotRankedItem[];
  readonly other_bots: readonly BotRankedItem[];
  readonly ai_top_pages: readonly RankedItem[];
  readonly pages: readonly RankedItem[];
  readonly hostnames: readonly RankedItem[];
  readonly referrers: readonly RankedItem[];
  readonly utm_campaigns: readonly RankedItem[];
  readonly countries: readonly RankedItem[];
  readonly locations: readonly RankedItem[];
  readonly devices: readonly RankedItem[];
  readonly browsers: readonly RankedItem[];
  readonly operating_systems: readonly RankedItem[];
  readonly visitors: readonly VisitorProfileSummary[];
  readonly recent_sessions: readonly RecentSessionSummary[];
  readonly ai_readiness: readonly AiReadinessItem[];
}

interface RawSqlRankedItem {
  readonly label: string;
  readonly sublabel?: string | null;
  readonly count: number;
}

interface SqlAnalyticsSummaryPayload {
  readonly kpis?: {
    readonly visitors_today?: number;
    readonly sessions_today?: number;
    readonly visitors_this_week?: number;
    readonly sessions_this_week?: number;
    readonly came_from_ai?: number;
    readonly ai_crawls?: number;
    readonly ai_live_fetches?: number;
    readonly llms_txt_reads?: number;
    readonly search_engine_crawls?: number;
    readonly total_pageviews?: number;
    readonly unique_visitors_in_range?: number;
  };
  readonly new_vs_returning?: {
    readonly total_visits?: number;
    readonly new_visits?: number;
    readonly returning_visits?: number;
  };
  readonly peak_daily_visits?: number;
  readonly daily_series?: readonly DailySeriesPoint[];
  readonly traffic_sources?: readonly RawSqlRankedItem[];
  readonly ai_referrals?: readonly RawSqlRankedItem[];
  readonly ai_landing_pages?: readonly RawSqlRankedItem[];
  readonly ai_bots?: readonly BotRankedItem[];
  readonly other_bots?: readonly BotRankedItem[];
  readonly ai_top_pages?: readonly RawSqlRankedItem[];
  readonly pages?: readonly RawSqlRankedItem[];
  readonly hostnames?: readonly RawSqlRankedItem[];
  readonly referrers?: readonly RawSqlRankedItem[];
  readonly utm_campaigns?: readonly RawSqlRankedItem[];
  readonly countries?: readonly RawSqlRankedItem[];
  readonly locations?: readonly RawSqlRankedItem[];
  readonly devices?: readonly RawSqlRankedItem[];
  readonly browsers?: readonly RawSqlRankedItem[];
  readonly operating_systems?: readonly RawSqlRankedItem[];
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function shift_day(day: string, deltaDays: number): string {
  const [year, month, d] = day.split("-").map(Number);
  const utc = new Date(Date.UTC(year, (month ?? 1) - 1, (d ?? 1) + deltaDays));
  return utc.toISOString().slice(0, 10);
}

function attach_percentages(
  items: readonly RawSqlRankedItem[] | undefined,
  total: number
): RankedItem[] {
  const denominator = total > 0 ? total : 1;
  return (items ?? []).map((item) => ({
    label: item.label,
    sublabel: item.sublabel ?? null,
    count: Number(item.count) || 0,
    percent: Math.round(((Number(item.count) || 0) / denominator) * 100),
  }));
}

function build_ai_readiness(): AiReadinessItem[] {
  const base = (process.env.NEXT_PUBLIC_APP_URL || "https://strike.mohitkumawat.in").replace(/\/+$/, "");
  return [
    {
      id: "llms-txt",
      title: "AI Summary Guide (llms.txt)",
      description:
        "Provides ChatGPT, Claude, Perplexity, and Gemini a concise overview of Strike's email intelligence and WhatsApp alerts.",
      status: "active",
      url: `${base}/llms.txt`,
    },
    {
      id: "robots-txt",
      title: "AI Crawlers Allowed (robots.txt)",
      description:
        "Explicitly welcomes OAI-SearchBot, ChatGPT-User, GPTBot, PerplexityBot, ClaudeBot, Google-Extended, and Applebot-Extended on public pages.",
      status: "active",
      url: `${base}/robots.txt`,
    },
    {
      id: "sitemap",
      title: "XML Sitemap (sitemap.xml)",
      description:
        "Publishes canonical URLs for Strike's landing, pricing, privacy, and terms pages for search and AI indexing.",
      status: "active",
      url: `${base}/sitemap.xml`,
    },
    {
      id: "crawler-capture",
      title: "Pre-CDN Crawler Capture & Prefetch Guard",
      description:
        "Tracks 29 AI, search, and social crawlers in proxy.ts while filtering out Next.js RSC prefetches and non-GET requests.",
      status: "active",
      url: `${base}/`,
    },
  ];
}

/**
 * Loads the complete unified Traffic & AI analytics payload for Strike's Admin Console
 * by calling the legacy-blended SQL RPC plus recent visitor profiles and sessions.
 */
export async function load_admin_analytics_data(options: {
  readonly from?: string | null;
  readonly to?: string | null;
  readonly days?: number | null;
} = {}): Promise<AdminAnalyticsDashboardData> {
  const todayIst = get_ist_date_string();
  const presetDays =
    typeof options.days === "number" && Number.isFinite(options.days)
      ? Math.min(365, Math.max(1, Math.round(options.days)))
      : 14;

  let to = options.to && DATE_PATTERN.test(options.to) ? options.to : todayIst;
  if (to > todayIst) to = todayIst;

  let from =
    options.from && DATE_PATTERN.test(options.from)
      ? options.from
      : shift_day(to, -(presetDays - 1));
  if (from > to) from = to;

  const minAllowedFrom = shift_day(to, -365);
  if (from < minAllowedFrom) from = minAllowedFrom;

  const db = createSupabaseAdminClient();
  const [summaryRes, visitorsRes, sessionsRes] = await Promise.all([
    db.rpc("get_admin_analytics_summary", {
      p_from: from,
      p_to: to,
      p_today_ist: todayIst,
    }),
    db
      .from("visitor_profiles")
      .select(
        "id, ip_address, visit_count, total_pageviews, is_returning, first_seen_at, last_seen_at, first_source_category, first_source_name, first_referrer_domain, first_entry_path, last_country, last_country_code, last_region, last_city, last_latitude, last_longitude, last_timezone, last_device_type, last_os_name, last_browser_name, last_screen_resolution, last_language, last_user_agent, device_telemetry"
      )
      .eq("is_deleted", false)
      .order("last_seen_at", { ascending: false })
      .limit(120),
    db
      .from("visitor_sessions")
      .select(
        "id, visitor_id, ip_address, started_at, last_activity_at, visit_date_ist, is_returning_visit, pageviews_count, entry_path, exit_path, visited_url, route_query, referrer_url, source_category, source_name, referrer_domain, is_ai_referral, ai_provider, utm_source, utm_medium, utm_campaign, country, country_code, region, city, latitude, longitude, timezone, device_type, os_name, os_version, browser_name, browser_version, screen_resolution, viewport_size, language, user_agent, device_telemetry"
      )
      .eq("is_deleted", false)
      .gte("visit_date_ist", from)
      .lte("visit_date_ist", to)
      .order("started_at", { ascending: false })
      .limit(120),
  ]);

  if (summaryRes.error) {
    throw new Error(`Analytics summary RPC failed: ${summaryRes.error.message}`);
  }

  const rawSummary = (summaryRes.data ?? {}) as unknown as SqlAnalyticsSummaryPayload;
  const dailySeries = rawSummary.daily_series ?? [];
  const totalVisits = Number(rawSummary.new_vs_returning?.total_visits) || 0;
  const newVisits = Number(rawSummary.new_vs_returning?.new_visits) || 0;
  const returningVisits = Number(rawSummary.new_vs_returning?.returning_visits) || 0;
  const newPercent = totalVisits > 0 ? Math.round((newVisits / totalVisits) * 100) : 0;
  const returningPercent = totalVisits > 0 ? Math.max(0, 100 - newPercent) : 0;
  const totalPageviews = Number(rawSummary.kpis?.total_pageviews) || 0;
  const cameFromAi = Number(rawSummary.kpis?.came_from_ai) || 0;
  const aiCrawls = Number(rawSummary.kpis?.ai_crawls) || 0;

  const visitors: VisitorProfileSummary[] = ((visitorsRes.data ?? []) as Record<string, unknown>[]).map((v) => ({
    id: String(v.id),
    ip_address: typeof v.ip_address === "string" ? v.ip_address : null,
    visit_count: Number(v.visit_count) || 1,
    total_pageviews: Number(v.total_pageviews) || 1,
    is_returning: Boolean(v.is_returning),
    first_seen_at: String(v.first_seen_at ?? ""),
    last_seen_at: String(v.last_seen_at ?? ""),
    first_source_category: String(v.first_source_category ?? "direct"),
    first_source_name: String(v.first_source_name ?? "Direct / typed URL"),
    first_referrer_domain: typeof v.first_referrer_domain === "string" ? v.first_referrer_domain : null,
    first_entry_path: String(v.first_entry_path ?? "/"),
    last_country: typeof v.last_country === "string" ? v.last_country : null,
    last_country_code: typeof v.last_country_code === "string" ? v.last_country_code : null,
    last_region: typeof v.last_region === "string" ? v.last_region : null,
    last_city: typeof v.last_city === "string" ? v.last_city : null,
    last_latitude: typeof v.last_latitude === "number" ? v.last_latitude : null,
    last_longitude: typeof v.last_longitude === "number" ? v.last_longitude : null,
    last_timezone: typeof v.last_timezone === "string" ? v.last_timezone : null,
    last_device_type: String(v.last_device_type ?? "desktop"),
    last_os_name: typeof v.last_os_name === "string" ? v.last_os_name : null,
    last_browser_name: typeof v.last_browser_name === "string" ? v.last_browser_name : null,
    last_screen_resolution: typeof v.last_screen_resolution === "string" ? v.last_screen_resolution : null,
    last_language: typeof v.last_language === "string" ? v.last_language : null,
    last_user_agent: typeof v.last_user_agent === "string" ? v.last_user_agent : null,
    device_telemetry:
      v.device_telemetry && typeof v.device_telemetry === "object" && !Array.isArray(v.device_telemetry)
        ? (v.device_telemetry as DeviceTelemetrySnapshot)
        : {},
  }));

  const recentSessions: RecentSessionSummary[] = ((sessionsRes.data ?? []) as Record<string, unknown>[]).map((s) => ({
    id: String(s.id),
    visitor_id: String(s.visitor_id),
    ip_address: typeof s.ip_address === "string" ? s.ip_address : null,
    started_at: String(s.started_at ?? ""),
    last_activity_at: String(s.last_activity_at ?? ""),
    visit_date_ist: String(s.visit_date_ist ?? ""),
    is_returning_visit: Boolean(s.is_returning_visit),
    pageviews_count: Number(s.pageviews_count) || 1,
    entry_path: String(s.entry_path ?? "/"),
    exit_path: String(s.exit_path ?? "/"),
    visited_url: typeof s.visited_url === "string" ? s.visited_url : null,
    route_query: typeof s.route_query === "string" ? s.route_query : null,
    referrer_url: typeof s.referrer_url === "string" ? s.referrer_url : null,
    source_category: String(s.source_category ?? "direct"),
    source_name: String(s.source_name ?? "Direct / typed URL"),
    referrer_domain: typeof s.referrer_domain === "string" ? s.referrer_domain : null,
    is_ai_referral: Boolean(s.is_ai_referral),
    ai_provider: typeof s.ai_provider === "string" ? s.ai_provider : null,
    utm_source: typeof s.utm_source === "string" ? s.utm_source : null,
    utm_medium: typeof s.utm_medium === "string" ? s.utm_medium : null,
    utm_campaign: typeof s.utm_campaign === "string" ? s.utm_campaign : null,
    country: typeof s.country === "string" ? s.country : null,
    country_code: typeof s.country_code === "string" ? s.country_code : null,
    region: typeof s.region === "string" ? s.region : null,
    city: typeof s.city === "string" ? s.city : null,
    latitude: typeof s.latitude === "number" ? s.latitude : null,
    longitude: typeof s.longitude === "number" ? s.longitude : null,
    timezone: typeof s.timezone === "string" ? s.timezone : null,
    device_type: String(s.device_type ?? "desktop"),
    os_name: typeof s.os_name === "string" ? s.os_name : null,
    os_version: typeof s.os_version === "string" ? s.os_version : null,
    browser_name: typeof s.browser_name === "string" ? s.browser_name : null,
    browser_version: typeof s.browser_version === "string" ? s.browser_version : null,
    screen_resolution: typeof s.screen_resolution === "string" ? s.screen_resolution : null,
    viewport_size: typeof s.viewport_size === "string" ? s.viewport_size : null,
    language: typeof s.language === "string" ? s.language : null,
    user_agent: typeof s.user_agent === "string" ? s.user_agent : null,
    device_telemetry:
      s.device_telemetry && typeof s.device_telemetry === "object" && !Array.isArray(s.device_telemetry)
        ? (s.device_telemetry as DeviceTelemetrySnapshot)
        : {},
  }));

  return {
    range: {
      from,
      to,
      days: dailySeries.length,
      today_ist: todayIst,
    },
    kpis: {
      visitors_today: Number(rawSummary.kpis?.visitors_today) || 0,
      sessions_today: Number(rawSummary.kpis?.sessions_today) || 0,
      visitors_this_week: Number(rawSummary.kpis?.visitors_this_week) || 0,
      sessions_this_week: Number(rawSummary.kpis?.sessions_this_week) || 0,
      came_from_ai: cameFromAi,
      ai_crawls: aiCrawls,
      ai_live_fetches: Number(rawSummary.kpis?.ai_live_fetches) || 0,
      llms_txt_reads: Number(rawSummary.kpis?.llms_txt_reads) || 0,
      search_engine_crawls: Number(rawSummary.kpis?.search_engine_crawls) || 0,
      total_pageviews: totalPageviews,
      unique_visitors_in_range: Number(rawSummary.kpis?.unique_visitors_in_range) || 0,
    },
    daily_series: dailySeries,
    peak_daily_visits: Number(rawSummary.peak_daily_visits) || 0,
    new_vs_returning: {
      total_visits: totalVisits,
      new_visits: newVisits,
      returning_visits: returningVisits,
      new_percent: newPercent,
      returning_percent: returningPercent,
    },
    traffic_sources: attach_percentages(rawSummary.traffic_sources, totalVisits),
    ai_referrals: attach_percentages(rawSummary.ai_referrals, cameFromAi),
    ai_landing_pages: attach_percentages(rawSummary.ai_landing_pages, cameFromAi),
    ai_bots: rawSummary.ai_bots ?? [],
    other_bots: rawSummary.other_bots ?? [],
    ai_top_pages: attach_percentages(rawSummary.ai_top_pages, aiCrawls),
    pages: attach_percentages(rawSummary.pages, totalPageviews),
    hostnames: attach_percentages(rawSummary.hostnames, totalPageviews),
    referrers: attach_percentages(rawSummary.referrers, totalVisits),
    utm_campaigns: attach_percentages(rawSummary.utm_campaigns, totalVisits),
    countries: attach_percentages(rawSummary.countries, totalVisits),
    locations: attach_percentages(rawSummary.locations, totalVisits),
    devices: attach_percentages(rawSummary.devices, totalVisits),
    browsers: attach_percentages(rawSummary.browsers, totalVisits),
    operating_systems: attach_percentages(rawSummary.operating_systems, totalVisits),
    visitors,
    recent_sessions: recentSessions,
    ai_readiness: build_ai_readiness(),
  };
}
