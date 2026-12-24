/**
 * Strike — Visitor Analytics, Attribution, Geo & AI Crawler Classification.
 *
 * Uses Web Standard APIs (`crypto.subtle`, `Intl`, `URL`, `fetch`) so it runs cleanly
 * across Next.js 16 Proxy, Route Handlers, and unit tests.
 */

export type TrafficSourceCategory =
  | "direct"
  | "search"
  | "social"
  | "ai_referral"
  | "referral"
  | "paid";

export type VisitorDeviceType = "desktop" | "mobile" | "tablet" | "unknown";

export type CrawlerCategory =
  | "ai_training"
  | "ai_search"
  | "ai_live_fetch"
  | "search_engine"
  | "social_bot";

export interface CrawlerClassification {
  readonly bot_name: string;
  readonly bot_category: CrawlerCategory;
  readonly is_live_user_fetch: boolean;
}

export interface TrafficSourceClassification {
  readonly referrer_domain: string | null;
  readonly source_category: TrafficSourceCategory;
  readonly source_name: string;
  readonly is_ai_referral: boolean;
  readonly ai_provider: string | null;
}

export interface ParsedUserAgent {
  readonly device_type: VisitorDeviceType;
  readonly os_name: string;
  readonly os_version: string | null;
  readonly browser_name: string;
  readonly browser_version: string | null;
}

export interface ResolvedVisitorGeo {
  readonly country: string | null;
  readonly country_code: string | null;
  readonly region: string | null;
  readonly city: string | null;
  readonly postal_code: string | null;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly timezone: string | null;
}

/** 30-minute inactivity window defines a single visit session per visitor. */
export const SESSION_INACTIVITY_WINDOW_MS = 30 * 60 * 1000;

/** 1-year HttpOnly first-party cookie for resilient visitor deduplication across IP rotations. */
export const VISITOR_COOKIE_NAME = "strike_vid";
export const VISITOR_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

const VISITOR_COOKIE_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const GENERIC_AUTOMATED_UA_REGEX =
  /(?:bot|crawl|spider|headless|lighthouse|playwright|puppeteer|phantomjs|slurp|mediapartners|curl\/|wget\/|python-requests|go-http-client|postmanruntime|insomnia|linkpreview)/i;

const EXCLUDED_PATH_PREFIXES = [
  "/admin",
  "/dashboard",
  "/api",
  "/login",
  "/signup",
  "/auth",
  "/_next",
] as const;

const MACHINE_READABLE_PATHS = new Set([
  "/llms.txt",
  "/sitemap.xml",
  "/robots.txt",
]);

const STATIC_ASSET_REGEX =
  /\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|ttf|woff|woff2|eot|otf|css|js|mjs|map|mp4|webm|pdf|zip|json|vars|env|php|asp|aspx)$/i;

const DOT_SEGMENT_REGEX = /\/\./;

/** Returns `YYYY-MM-DD` formatted in Indian Standard Time (`Asia/Kolkata`). */
export function get_ist_date_string(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Returns true if a path belongs to the public site (or machine-readable GEO files when enabled). */
export function is_trackable_public_path(
  pathname: string,
  options: { readonly includeMachineReadable?: boolean } = {}
): boolean {
  const normalized = pathname.trim() || "/";

  if (options.includeMachineReadable && MACHINE_READABLE_PATHS.has(normalized)) {
    return true;
  }

  if (DOT_SEGMENT_REGEX.test(normalized) || STATIC_ASSET_REGEX.test(normalized)) {
    return false;
  }

  for (const prefix of EXCLUDED_PATH_PREFIXES) {
    if (normalized === prefix || normalized.startsWith(`${prefix}/`)) {
      return false;
    }
  }

  return true;
}

/** Normalizes a tracked pathname to strip query/hash, duplicate slashes, and trailing slash. */
export function normalize_tracked_path(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (!trimmed) return "/";
  const withoutQuery = trimmed.split("?")[0]?.split("#")[0] || "/";
  const withLeadingSlash = withoutQuery.startsWith("/")
    ? withoutQuery
    : `/${withoutQuery}`;
  const collapsed = withLeadingSlash.replace(/\/{2,}/g, "/");
  if (collapsed.length > 1 && collapsed.endsWith("/")) {
    return collapsed.slice(0, -1).slice(0, 300);
  }
  return collapsed.slice(0, 300);
}

/** Extracts the originating client IP address from standard proxy/Vercel headers. */
export function extract_client_ip(headers: Headers): string | null {
  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    const firstIp = forwardedFor
      .split(",")
      .map((part) => part.trim())
      .find(Boolean);
    if (firstIp) return firstIp.slice(0, 100);
  }

  const realIp =
    headers.get("x-real-ip") ??
    headers.get("cf-connecting-ip") ??
    headers.get("x-vercel-forwarded-for");

  if (realIp && realIp.trim()) {
    return realIp.trim().slice(0, 100);
  }

  return null;
}

/** Deterministic salted SHA-256 hex digest for IP deduplication. */
export async function hash_ip_address(ipAddress: string): Promise<string> {
  const salt =
    process.env.ANALYTICS_IP_SALT ||
    process.env.ENCRYPTION_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "strike-analytics-v1";

  const payload = new TextEncoder().encode(`${salt}:${ipAddress.trim().toLowerCase()}`);
  const digest = await crypto.subtle.digest("SHA-256", payload);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** Validates that a first-party `strike_vid` cookie value is a clean UUID. */
export function is_valid_visitor_cookie_id(value: string | null | undefined): boolean {
  if (!value) return false;
  return VISITOR_COOKIE_UUID_REGEX.test(value.trim());
}

/** Salted SHA-256 hex digest for the first-party visitor cookie. */
export async function hash_visitor_cookie(cookieId: string): Promise<string> {
  const salt =
    process.env.ANALYTICS_IP_SALT ||
    process.env.ENCRYPTION_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "strike-analytics-v1";

  const payload = new TextEncoder().encode(`${salt}:cookie:${cookieId.trim().toLowerCase()}`);
  const digest = await crypto.subtle.digest("SHA-256", payload);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** Catches generic automated scrapers, headless browsers, Lighthouse, and CLI HTTP clients. */
export function is_generic_automated_ua(userAgent: string | null | undefined): boolean {
  if (!userAgent || !userAgent.trim()) return true;
  return GENERIC_AUTOMATED_UA_REGEX.test(userAgent);
}

/** Returns true if a hostname or host header points to a local development host. */
export function is_local_hostname(rawHost: string | null | undefined): boolean {
  if (!rawHost) return false;
  const trimmed = rawHost.trim().toLowerCase();
  if (!trimmed) return false;
  // Strip IPv6 brackets and optional :port suffix
  const withoutBrackets = trimmed.startsWith("[")
    ? trimmed.slice(1, trimmed.indexOf("]") > 0 ? trimmed.indexOf("]") : undefined)
    : trimmed.split(":")[0] ?? trimmed;
  return (
    withoutBrackets === "localhost" ||
    withoutBrackets === "127.0.0.1" ||
    withoutBrackets === "::1" ||
    withoutBrackets === "0.0.0.0" ||
    withoutBrackets.endsWith(".localhost") ||
    withoutBrackets.endsWith(".local")
  );
}

/** Returns true if a request is a Next.js App Router prefetch or RSC payload. */
export function is_prefetch_or_rsc_request(headers: Headers, searchParams?: URLSearchParams): boolean {
  if (headers.get("rsc") === "1") return true;
  if (headers.get("next-router-prefetch") === "1") return true;
  if (headers.has("next-router-segment-prefetch")) return true;
  if (headers.has("next-router-state-tree")) return true;
  const purpose = (headers.get("purpose") ?? headers.get("sec-purpose") ?? "").toLowerCase();
  if (purpose.includes("prefetch")) return true;
  if (searchParams?.has("_rsc")) return true;
  return false;
}

function is_private_or_local_ip(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  if (
    normalized === "::1" ||
    normalized === "localhost" ||
    normalized.startsWith("127.") ||
    normalized.startsWith("10.") ||
    normalized.startsWith("192.168.") ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    normalized.startsWith("fe80:")
  ) {
    return true;
  }
  if (normalized.startsWith("172.")) {
    const secondOctet = Number(normalized.split(".")[1]);
    if (!Number.isNaN(secondOctet) && secondOctet >= 16 && secondOctet <= 31) {
      return true;
    }
  }
  return false;
}

function safe_decode_header(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    return decodeURIComponent(trimmed);
  } catch {
    return trimmed;
  }
}

function country_name_from_code(code: string | null): string | null {
  if (!code || code.length !== 2) return null;
  try {
    const displayNames = new Intl.DisplayNames(["en"], { type: "region" });
    return displayNames.of(code.toUpperCase()) ?? code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

function parse_optional_float(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Resolves visitor location from Vercel/Cloudflare headers with fast IP fallback. */
export async function resolve_visitor_geo(
  headers: Headers,
  ipAddress: string | null,
  options: { readonly allowFallbackLookup?: boolean } = {}
): Promise<ResolvedVisitorGeo> {
  const rawCountryCode =
    safe_decode_header(headers.get("x-vercel-ip-country")) ??
    safe_decode_header(headers.get("cf-ipcountry"));
  const countryCode =
    rawCountryCode && rawCountryCode !== "XX" && rawCountryCode.length === 2
      ? rawCountryCode.toUpperCase()
      : null;

  const region =
    safe_decode_header(headers.get("x-vercel-ip-country-region")) ??
    safe_decode_header(headers.get("cf-region"));
  const city =
    safe_decode_header(headers.get("x-vercel-ip-city")) ??
    safe_decode_header(headers.get("cf-ipcity"));
  const postalCode = safe_decode_header(headers.get("x-vercel-ip-postal-code"));
  const latitude = parse_optional_float(headers.get("x-vercel-ip-latitude"));
  const longitude = parse_optional_float(headers.get("x-vercel-ip-longitude"));
  const timezone = safe_decode_header(headers.get("x-vercel-ip-timezone"));

  if (countryCode || city || region) {
    return {
      country: country_name_from_code(countryCode),
      country_code: countryCode,
      region,
      city,
      postal_code: postalCode,
      latitude,
      longitude,
      timezone,
    };
  }

  if (options.allowFallbackLookup && ipAddress && !is_private_or_local_ip(ipAddress)) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 1400);
      const response = await fetch(
        `https://ipwho.is/${encodeURIComponent(ipAddress)}?fields=success,country,country_code,region,city,postal,latitude,longitude,timezone`,
        { signal: controller.signal, cache: "no-store" }
      );
      clearTimeout(timeout);

      if (response.ok) {
        const data = (await response.json()) as {
          success?: boolean;
          country?: string;
          country_code?: string;
          region?: string;
          city?: string;
          postal?: string;
          latitude?: number;
          longitude?: number;
          timezone?: { id?: string } | string;
        };
        if (data.success) {
          const fallbackTimezone =
            typeof data.timezone === "string"
              ? data.timezone
              : (data.timezone?.id ?? null);
          return {
            country: data.country ?? country_name_from_code(data.country_code ?? null),
            country_code: data.country_code?.toUpperCase() ?? null,
            region: data.region ?? null,
            city: data.city ?? null,
            postal_code: data.postal ?? null,
            latitude: typeof data.latitude === "number" ? data.latitude : null,
            longitude: typeof data.longitude === "number" ? data.longitude : null,
            timezone: fallbackTimezone,
          };
        }
      }
    } catch {
      // Never block analytics ingestion on external geo lookup failure.
    }
  }

  return {
    country: null,
    country_code: null,
    region: null,
    city: null,
    postal_code: null,
    latitude: null,
    longitude: null,
    timezone: null,
  };
}

interface CrawlerRule {
  readonly pattern: RegExp;
  readonly bot_name: string;
  readonly bot_category: CrawlerCategory;
  readonly is_live_user_fetch: boolean;
}

const CRAWLER_RULES: readonly CrawlerRule[] = [
  // AI Live User-Prompt Fetches
  { pattern: /ChatGPT-User/i, bot_name: "ChatGPT (Live Prompt)", bot_category: "ai_live_fetch", is_live_user_fetch: true },
  { pattern: /Claude-User/i, bot_name: "Claude (Live Prompt)", bot_category: "ai_live_fetch", is_live_user_fetch: true },
  { pattern: /Perplexity-User/i, bot_name: "Perplexity (Live Prompt)", bot_category: "ai_live_fetch", is_live_user_fetch: true },
  { pattern: /MistralAI-User/i, bot_name: "Mistral AI (Live Prompt)", bot_category: "ai_live_fetch", is_live_user_fetch: true },
  { pattern: /DuckAssistBot/i, bot_name: "DuckAssist (Live Prompt)", bot_category: "ai_live_fetch", is_live_user_fetch: true },

  // AI Search & Retrieval Bots
  { pattern: /OAI-SearchBot/i, bot_name: "OpenAI SearchBot", bot_category: "ai_search", is_live_user_fetch: false },
  { pattern: /Claude-SearchBot/i, bot_name: "Claude SearchBot", bot_category: "ai_search", is_live_user_fetch: false },
  { pattern: /PerplexityBot/i, bot_name: "Perplexity Bot", bot_category: "ai_search", is_live_user_fetch: false },
  { pattern: /DeepSeekBot/i, bot_name: "DeepSeek Bot", bot_category: "ai_search", is_live_user_fetch: false },
  { pattern: /YouBot/i, bot_name: "You.com Bot", bot_category: "ai_search", is_live_user_fetch: false },
  { pattern: /Applebot-Extended/i, bot_name: "Apple AI Bot", bot_category: "ai_search", is_live_user_fetch: false },

  // AI Training & General AI Crawlers
  { pattern: /GPTBot/i, bot_name: "ChatGPT Bot (GPTBot)", bot_category: "ai_training", is_live_user_fetch: false },
  { pattern: /ClaudeBot|anthropic-ai/i, bot_name: "Claude Bot", bot_category: "ai_training", is_live_user_fetch: false },
  { pattern: /Google-Extended|GoogleOther/i, bot_name: "Google AI (Gemini)", bot_category: "ai_training", is_live_user_fetch: false },
  { pattern: /Meta-ExternalAgent|Meta-ExternalFetcher/i, bot_name: "Meta AI Bot", bot_category: "ai_training", is_live_user_fetch: false },
  { pattern: /Bytespider/i, bot_name: "ByteDance AI Bot", bot_category: "ai_training", is_live_user_fetch: false },
  { pattern: /CCBot/i, bot_name: "Common Crawl Bot", bot_category: "ai_training", is_live_user_fetch: false },
  { pattern: /cohere-ai/i, bot_name: "Cohere AI Bot", bot_category: "ai_training", is_live_user_fetch: false },
  { pattern: /Amazonbot/i, bot_name: "Amazon AI Bot", bot_category: "ai_training", is_live_user_fetch: false },

  // Traditional Search Engine Crawlers
  { pattern: /Googlebot|AdsBot-Google|Google-InspectionTool/i, bot_name: "Googlebot", bot_category: "search_engine", is_live_user_fetch: false },
  { pattern: /bingbot|msnbot/i, bot_name: "Bingbot", bot_category: "search_engine", is_live_user_fetch: false },
  { pattern: /DuckDuckBot/i, bot_name: "DuckDuckBot", bot_category: "search_engine", is_live_user_fetch: false },
  { pattern: /Applebot/i, bot_name: "Applebot", bot_category: "search_engine", is_live_user_fetch: false },
  { pattern: /YandexBot/i, bot_name: "YandexBot", bot_category: "search_engine", is_live_user_fetch: false },
  { pattern: /Baiduspider/i, bot_name: "Baiduspider", bot_category: "search_engine", is_live_user_fetch: false },

  // Social Preview Bots
  { pattern: /facebookexternalhit|Facebot/i, bot_name: "Meta Link Preview", bot_category: "social_bot", is_live_user_fetch: false },
  { pattern: /LinkedInBot/i, bot_name: "LinkedIn Preview", bot_category: "social_bot", is_live_user_fetch: false },
  { pattern: /Twitterbot/i, bot_name: "X / Twitter Preview", bot_category: "social_bot", is_live_user_fetch: false },
  { pattern: /WhatsApp/i, bot_name: "WhatsApp Preview", bot_category: "social_bot", is_live_user_fetch: false },
  { pattern: /Slackbot|Discordbot|TelegramBot/i, bot_name: "Chat Link Preview", bot_category: "social_bot", is_live_user_fetch: false },
];

/** Classifies known AI crawlers, live prompt fetchers, search engines, and social preview bots. */
export function classify_crawler_user_agent(
  userAgent: string | null | undefined
): CrawlerClassification | null {
  if (!userAgent) return null;
  for (const rule of CRAWLER_RULES) {
    if (rule.pattern.test(userAgent)) {
      return {
        bot_name: rule.bot_name,
        bot_category: rule.bot_category,
        is_live_user_fetch: rule.is_live_user_fetch,
      };
    }
  }
  return null;
}

const AI_REFERRER_DOMAINS: ReadonlyArray<{ readonly match: RegExp; readonly provider: string }> = [
  { match: /(^|\.)chatgpt\.com$|(^|\.)chat\.openai\.com$|(^|\.)openai\.com$/i, provider: "ChatGPT" },
  { match: /(^|\.)perplexity\.ai$/i, provider: "Perplexity" },
  { match: /(^|\.)claude\.ai$|(^|\.)anthropic\.com$/i, provider: "Claude" },
  { match: /(^|\.)gemini\.google\.com$|(^|\.)bard\.google\.com$/i, provider: "Google Gemini" },
  { match: /(^|\.)copilot\.microsoft\.com$/i, provider: "Microsoft Copilot" },
  { match: /(^|\.)meta\.ai$/i, provider: "Meta AI" },
  { match: /(^|\.)deepseek\.com$/i, provider: "DeepSeek" },
  { match: /(^|\.)grok\.com$|(^|\.)x\.ai$/i, provider: "Grok" },
  { match: /(^|\.)you\.com$/i, provider: "You.com" },
  { match: /(^|\.)phind\.com$/i, provider: "Phind" },
  { match: /(^|\.)poe\.com$/i, provider: "Poe" },
];

const SEARCH_ENGINE_DOMAINS: ReadonlyArray<{ readonly match: RegExp; readonly name: string }> = [
  { match: /(^|\.)google\.[a-z.]+$/i, name: "Google" },
  { match: /(^|\.)bing\.com$/i, name: "Bing" },
  { match: /(^|\.)duckduckgo\.com$/i, name: "DuckDuckGo" },
  { match: /(^|\.)search\.yahoo\.com$|(^|\.)yahoo\.com$/i, name: "Yahoo" },
  { match: /(^|\.)search\.brave\.com$/i, name: "Brave Search" },
  { match: /(^|\.)yandex\.[a-z]+$/i, name: "Yandex" },
  { match: /(^|\.)baidu\.com$/i, name: "Baidu" },
  { match: /(^|\.)ecosia\.org$/i, name: "Ecosia" },
];

const SOCIAL_DOMAINS: ReadonlyArray<{ readonly match: RegExp; readonly name: string }> = [
  { match: /(^|\.)facebook\.com$|(^|\.)fb\.com$|(^|\.)m\.facebook\.com$|(^|\.)l\.facebook\.com$/i, name: "Facebook" },
  { match: /(^|\.)instagram\.com$|(^|\.)l\.instagram\.com$|(^|\.)m\.instagram\.com$/i, name: "Instagram" },
  { match: /(^|\.)linkedin\.com$|(^|\.)lnkd\.in$|^com\.linkedin\.android$/i, name: "LinkedIn" },
  { match: /(^|\.)t\.co$|(^|\.)twitter\.com$|(^|\.)x\.com$/i, name: "X / Twitter" },
  { match: /(^|\.)youtube\.com$|(^|\.)youtu\.be$/i, name: "YouTube" },
  { match: /(^|\.)whatsapp\.com$|(^|\.)wa\.me$/i, name: "WhatsApp" },
  { match: /(^|\.)reddit\.com$/i, name: "Reddit" },
  { match: /(^|\.)threads\.net$|(^|\.)threads\.com$/i, name: "Threads" },
  { match: /(^|\.)pinterest\.com$/i, name: "Pinterest" },
  { match: /(^|\.)t\.me$|(^|\.)telegram\.org$/i, name: "Telegram" },
];

const PAID_MEDIUM_REGEX = /^(cpc|ppc|paid|paid_social|paid_search|display|ads?|sponsored|retargeting)$/i;

const OWN_DOMAINS = new Set([
  "strike.mohitkumawat.in",
]);

function extract_hostname_from_url(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return null;
  }
}

function match_ai_provider_from_utm(utmSource: string | null | undefined): string | null {
  if (!utmSource) return null;
  const normalized = utmSource.trim().toLowerCase();
  if (normalized.includes("chatgpt") || normalized.includes("openai")) return "ChatGPT";
  if (normalized.includes("perplexity")) return "Perplexity";
  if (normalized.includes("claude") || normalized.includes("anthropic")) return "Claude";
  if (normalized.includes("gemini")) return "Google Gemini";
  if (normalized.includes("copilot")) return "Microsoft Copilot";
  if (normalized.includes("deepseek")) return "DeepSeek";
  if (normalized.includes("grok")) return "Grok";
  return null;
}

/** Classifies how a human visitor discovered Strike. */
export function classify_traffic_source(params: {
  readonly referrerUrl?: string | null;
  readonly utmSource?: string | null;
  readonly utmMedium?: string | null;
  readonly currentHostname?: string | null;
  readonly hasClickId?: boolean;
}): TrafficSourceClassification {
  const referrerDomain = extract_hostname_from_url(params.referrerUrl);
  const normalizedHost = params.currentHostname
    ? params.currentHostname.replace(/^www\./i, "").toLowerCase()
    : null;

  const isInternalReferrer = Boolean(
    referrerDomain &&
      (OWN_DOMAINS.has(referrerDomain) ||
        (normalizedHost &&
          (referrerDomain === normalizedHost ||
            referrerDomain.endsWith(`.${normalizedHost}`))))
  );

  const utmAiProvider = match_ai_provider_from_utm(params.utmSource);
  if (utmAiProvider) {
    return {
      referrer_domain: isInternalReferrer ? null : referrerDomain,
      source_category: "ai_referral",
      source_name: utmAiProvider,
      is_ai_referral: true,
      ai_provider: utmAiProvider,
    };
  }

  if (referrerDomain && !isInternalReferrer) {
    for (const entry of AI_REFERRER_DOMAINS) {
      if (entry.match.test(referrerDomain)) {
        return {
          referrer_domain: referrerDomain,
          source_category: "ai_referral",
          source_name: entry.provider,
          is_ai_referral: true,
          ai_provider: entry.provider,
        };
      }
    }
  }

  const cleanUtmSource = params.utmSource?.trim() || null;
  const cleanUtmMedium = params.utmMedium?.trim() || null;
  if ((cleanUtmMedium && PAID_MEDIUM_REGEX.test(cleanUtmMedium)) || params.hasClickId) {
    const label = cleanUtmSource
      ? `${cleanUtmSource} (Paid)`
      : referrerDomain
        ? `${referrerDomain} (Paid)`
        : "Paid Campaign";
    return {
      referrer_domain: isInternalReferrer ? null : referrerDomain,
      source_category: "paid",
      source_name: label.slice(0, 80),
      is_ai_referral: false,
      ai_provider: null,
    };
  }

  if (referrerDomain && !isInternalReferrer) {
    for (const entry of SEARCH_ENGINE_DOMAINS) {
      if (entry.match.test(referrerDomain)) {
        return {
          referrer_domain: referrerDomain,
          source_category: "search",
          source_name: entry.name,
          is_ai_referral: false,
          ai_provider: null,
        };
      }
    }
  }

  if (referrerDomain && !isInternalReferrer) {
    for (const entry of SOCIAL_DOMAINS) {
      if (entry.match.test(referrerDomain)) {
        return {
          referrer_domain: referrerDomain === "com.linkedin.android" ? "linkedin.com" : referrerDomain,
          source_category: "social",
          source_name: entry.name,
          is_ai_referral: false,
          ai_provider: null,
        };
      }
    }
  }

  if (cleanUtmSource) {
    const lowerSource = cleanUtmSource.toLowerCase();
    const isSocialUtm =
      lowerSource.includes("linkedin") ||
      lowerSource.includes("instagram") ||
      lowerSource.includes("facebook") ||
      lowerSource.includes("meta") ||
      lowerSource.includes("whatsapp") ||
      lowerSource.includes("youtube") ||
      lowerSource.includes("twitter") ||
      lowerSource === "x";
    return {
      referrer_domain: isInternalReferrer ? null : referrerDomain,
      source_category: isSocialUtm ? "social" : "referral",
      source_name: cleanUtmSource.slice(0, 80),
      is_ai_referral: false,
      ai_provider: null,
    };
  }

  if (referrerDomain && !isInternalReferrer) {
    return {
      referrer_domain: referrerDomain,
      source_category: "referral",
      source_name: referrerDomain.slice(0, 80),
      is_ai_referral: false,
      ai_provider: null,
    };
  }

  return {
    referrer_domain: null,
    source_category: "direct",
    source_name: "Direct / typed URL",
    is_ai_referral: false,
    ai_provider: null,
  };
}

/** Parses device type, operating system, and browser from User-Agent. */
export function parse_user_agent(userAgent: string | null | undefined): ParsedUserAgent {
  const ua = userAgent ?? "";

  let deviceType: VisitorDeviceType = "desktop";
  if (!ua) {
    deviceType = "unknown";
  } else if (/iPad|Tablet|PlayBook|Silk|(?:Android(?!.*Mobile))/i.test(ua)) {
    deviceType = "tablet";
  } else if (/Mobile|iPhone|iPod|Android.*Mobile|Windows Phone|IEMobile|BlackBerry/i.test(ua)) {
    deviceType = "mobile";
  }

  let osName = "Unknown";
  let osVersion: string | null = null;
  if (/iPhone|iPad|iPod/i.test(ua)) {
    osName = "iOS";
    const match = ua.match(/OS (\d+[_\d]*)/i);
    osVersion = match?.[1]?.replace(/_/g, ".") ?? null;
  } else if (/Android/i.test(ua)) {
    osName = "Android";
    const match = ua.match(/Android\s+([\d.]+)/i);
    osVersion = match?.[1] ?? null;
  } else if (/Windows NT/i.test(ua)) {
    osName = "Windows";
    const match = ua.match(/Windows NT\s+([\d.]+)/i);
    if (match?.[1] === "10.0") osVersion = "10/11";
    else if (match?.[1] === "6.3") osVersion = "8.1";
    else osVersion = match?.[1] ?? null;
  } else if (/Mac OS X|Macintosh/i.test(ua)) {
    osName = "macOS";
    const match = ua.match(/Mac OS X\s+([\d_]+)/i);
    osVersion = match?.[1]?.replace(/_/g, ".") ?? null;
  } else if (/CrOS/i.test(ua)) {
    osName = "ChromeOS";
  } else if (/Linux/i.test(ua)) {
    osName = "Linux";
  }

  let browserName = "Unknown";
  let browserVersion: string | null = null;
  if (/EdgA?\/([\d.]+)/i.test(ua)) {
    browserName = "Edge";
    browserVersion = ua.match(/EdgA?\/([\d.]+)/i)?.[1] ?? null;
  } else if (/OPR\/([\d.]+)/i.test(ua)) {
    browserName = "Opera";
    browserVersion = ua.match(/OPR\/([\d.]+)/i)?.[1] ?? null;
  } else if (/Firefox\/([\d.]+)/i.test(ua) || /FxiOS\/([\d.]+)/i.test(ua)) {
    browserName = "Firefox";
    browserVersion = ua.match(/(?:Firefox|FxiOS)\/([\d.]+)/i)?.[1] ?? null;
  } else if (/CriOS\/([\d.]+)/i.test(ua) || /Chrome\/([\d.]+)/i.test(ua)) {
    browserName = "Chrome";
    browserVersion = ua.match(/(?:CriOS|Chrome)\/([\d.]+)/i)?.[1] ?? null;
  } else if (/Safari\/([\d.]+)/i.test(ua)) {
    browserName = "Safari";
    browserVersion = ua.match(/Version\/([\d.]+)/i)?.[1] ?? null;
  }

  return {
    device_type: deviceType,
    os_name: osName,
    os_version: osVersion,
    browser_name: browserName,
    browser_version: browserVersion,
  };
}
