import test from "node:test";
import assert from "node:assert/strict";
import {
  classify_crawler_user_agent,
  classify_traffic_source,
  extract_client_ip,
  get_ist_date_string,
  hash_ip_address,
  hash_visitor_cookie,
  is_generic_automated_ua,
  is_local_hostname,
  is_prefetch_or_rsc_request,
  is_trackable_public_path,
  is_valid_visitor_cookie_id,
  normalize_tracked_path,
  parse_user_agent,
} from "../modules/analytics/visitor_tracking";

test("classify_crawler_user_agent detects live prompt fetchers, AI search, AI training, search engines, and social bots", () => {
  const cases: ReadonlyArray<{
    ua: string;
    expectedName: string;
    expectedCategory: string;
    expectedLive: boolean;
  }> = [
    { ua: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0", expectedName: "ChatGPT (Live Prompt)", expectedCategory: "ai_live_fetch", expectedLive: true },
    { ua: "Claude-User/1.0", expectedName: "Claude (Live Prompt)", expectedCategory: "ai_live_fetch", expectedLive: true },
    { ua: "Perplexity-User/1.0", expectedName: "Perplexity (Live Prompt)", expectedCategory: "ai_live_fetch", expectedLive: true },
    { ua: "MistralAI-User/1.0", expectedName: "Mistral AI (Live Prompt)", expectedCategory: "ai_live_fetch", expectedLive: true },
    { ua: "DuckAssistBot/1.0", expectedName: "DuckAssist (Live Prompt)", expectedCategory: "ai_live_fetch", expectedLive: true },
    { ua: "OAI-SearchBot/1.0", expectedName: "OpenAI SearchBot", expectedCategory: "ai_search", expectedLive: false },
    { ua: "Claude-SearchBot/1.0", expectedName: "Claude SearchBot", expectedCategory: "ai_search", expectedLive: false },
    { ua: "PerplexityBot/1.0", expectedName: "Perplexity Bot", expectedCategory: "ai_search", expectedLive: false },
    { ua: "DeepSeekBot/1.0", expectedName: "DeepSeek Bot", expectedCategory: "ai_search", expectedLive: false },
    { ua: "YouBot/1.0", expectedName: "You.com Bot", expectedCategory: "ai_search", expectedLive: false },
    { ua: "Applebot-Extended/1.0", expectedName: "Apple AI Bot", expectedCategory: "ai_search", expectedLive: false },
    { ua: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.2", expectedName: "ChatGPT Bot (GPTBot)", expectedCategory: "ai_training", expectedLive: false },
    { ua: "ClaudeBot/1.0", expectedName: "Claude Bot", expectedCategory: "ai_training", expectedLive: false },
    { ua: "Google-Extended", expectedName: "Google AI (Gemini)", expectedCategory: "ai_training", expectedLive: false },
    { ua: "Meta-ExternalAgent/1.1", expectedName: "Meta AI Bot", expectedCategory: "ai_training", expectedLive: false },
    { ua: "Bytespider", expectedName: "ByteDance AI Bot", expectedCategory: "ai_training", expectedLive: false },
    { ua: "CCBot/2.0", expectedName: "Common Crawl Bot", expectedCategory: "ai_training", expectedLive: false },
    { ua: "cohere-ai", expectedName: "Cohere AI Bot", expectedCategory: "ai_training", expectedLive: false },
    { ua: "Amazonbot/0.1", expectedName: "Amazon AI Bot", expectedCategory: "ai_training", expectedLive: false },
    { ua: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", expectedName: "Googlebot", expectedCategory: "search_engine", expectedLive: false },
    { ua: "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)", expectedName: "Bingbot", expectedCategory: "search_engine", expectedLive: false },
    { ua: "DuckDuckBot/1.0", expectedName: "DuckDuckBot", expectedCategory: "search_engine", expectedLive: false },
    { ua: "Applebot/0.1", expectedName: "Applebot", expectedCategory: "search_engine", expectedLive: false },
    { ua: "YandexBot/3.0", expectedName: "YandexBot", expectedCategory: "search_engine", expectedLive: false },
    { ua: "Baiduspider/2.0", expectedName: "Baiduspider", expectedCategory: "search_engine", expectedLive: false },
    { ua: "facebookexternalhit/1.1", expectedName: "Meta Link Preview", expectedCategory: "social_bot", expectedLive: false },
    { ua: "LinkedInBot/1.0", expectedName: "LinkedIn Preview", expectedCategory: "social_bot", expectedLive: false },
    { ua: "Twitterbot/1.0", expectedName: "X / Twitter Preview", expectedCategory: "social_bot", expectedLive: false },
    { ua: "WhatsApp/2.23.20.0", expectedName: "WhatsApp Preview", expectedCategory: "social_bot", expectedLive: false },
    { ua: "Slackbot-LinkExpanding 1.0", expectedName: "Chat Link Preview", expectedCategory: "social_bot", expectedLive: false },
  ];

  for (const item of cases) {
    const result = classify_crawler_user_agent(item.ua);
    assert.ok(result, `Expected crawler match for ${item.ua}`);
    assert.equal(result.bot_name, item.expectedName);
    assert.equal(result.bot_category, item.expectedCategory);
    assert.equal(result.is_live_user_fetch, item.expectedLive);
  }

  // Regular human browser UA returns null
  assert.equal(
    classify_crawler_user_agent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"),
    null
  );
});

test("is_prefetch_or_rsc_request blocks Next.js 16 RSC, prefetch, and segment-prefetch headers", () => {
  assert.equal(is_prefetch_or_rsc_request(new Headers({ rsc: "1" })), true);
  assert.equal(is_prefetch_or_rsc_request(new Headers({ "next-router-prefetch": "1" })), true);
  assert.equal(is_prefetch_or_rsc_request(new Headers({ "next-router-segment-prefetch": "/_tree" })), true);
  assert.equal(is_prefetch_or_rsc_request(new Headers({ "next-router-state-tree": "%5B%22%22%5D" })), true);
  assert.equal(is_prefetch_or_rsc_request(new Headers({ purpose: "prefetch" })), true);
  assert.equal(is_prefetch_or_rsc_request(new Headers({ "sec-purpose": "prefetch;anonymous-client-ip" })), true);
  assert.equal(is_prefetch_or_rsc_request(new Headers(), new URLSearchParams("_rsc=abc123")), true);
  assert.equal(is_prefetch_or_rsc_request(new Headers({ accept: "text/html" }), new URLSearchParams("plan=pro")), false);
});

test("is_trackable_public_path filters private routes, dot-paths, static assets, and allows GEO files when enabled", () => {
  assert.equal(is_trackable_public_path("/"), true);
  assert.equal(is_trackable_public_path("/pricing"), true);
  assert.equal(is_trackable_public_path("/privacy"), true);
  assert.equal(is_trackable_public_path("/terms"), true);

  // Private & internal routes excluded
  assert.equal(is_trackable_public_path("/admin"), false);
  assert.equal(is_trackable_public_path("/admin/login"), false);
  assert.equal(is_trackable_public_path("/dashboard"), false);
  assert.equal(is_trackable_public_path("/dashboard/campaigns"), false);
  assert.equal(is_trackable_public_path("/api/v1/visitors/track"), false);
  assert.equal(is_trackable_public_path("/login"), false);
  assert.equal(is_trackable_public_path("/signup"), false);
  assert.equal(is_trackable_public_path("/auth/callback"), false);
  assert.equal(is_trackable_public_path("/_next/static/chunk.js"), false);

  // Dot-paths, vulnerability probes, and static assets excluded
  assert.equal(is_trackable_public_path("/.dev.vars"), false);
  assert.equal(is_trackable_public_path("/.env"), false);
  assert.equal(is_trackable_public_path("/meta.json"), false);
  assert.equal(is_trackable_public_path("/wp-login.php"), false);
  assert.equal(is_trackable_public_path("/favicon.ico"), false);
  assert.equal(is_trackable_public_path("/fonts/inter.woff2"), false);

  // Machine-readable GEO files allowed only when includeMachineReadable is true
  assert.equal(is_trackable_public_path("/llms.txt", { includeMachineReadable: true }), true);
  assert.equal(is_trackable_public_path("/robots.txt", { includeMachineReadable: true }), true);
  assert.equal(is_trackable_public_path("/sitemap.xml", { includeMachineReadable: true }), true);
});

test("is_generic_automated_ua flags CLI/headless clients and allows human browsers", () => {
  assert.equal(is_generic_automated_ua(""), true);
  assert.equal(is_generic_automated_ua("curl/8.7.1"), true);
  assert.equal(is_generic_automated_ua("HeadlessChrome/131.0.0.0"), true);
  assert.equal(is_generic_automated_ua("python-requests/2.32.3"), true);
  assert.equal(
    is_generic_automated_ua("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"),
    false
  );
});

test("strike_vid UUID validation and salted hashing are deterministic and distinct from IP hashes", async () => {
  const validId = "550e8400-e29b-41d4-a716-446655440000";
  assert.equal(is_valid_visitor_cookie_id(validId), true);
  assert.equal(is_valid_visitor_cookie_id("not-a-uuid"), false);
  assert.equal(is_valid_visitor_cookie_id(null), false);

  const hashA = await hash_visitor_cookie(validId);
  const hashB = await hash_visitor_cookie(validId.toUpperCase());
  const ipHash = await hash_ip_address("203.0.113.10");

  assert.equal(hashA.length, 64);
  assert.equal(hashA, hashB);
  assert.notEqual(hashA, ipHash);
});

test("classify_traffic_source handles AI referrals, LinkedIn Android app, self-referrals, search, and paid clicks", () => {
  // ChatGPT UTM referral
  const aiUtm = classify_traffic_source({ utmSource: "chatgpt.com" });
  assert.equal(aiUtm.source_category, "ai_referral");
  assert.equal(aiUtm.is_ai_referral, true);
  assert.equal(aiUtm.ai_provider, "ChatGPT");

  // Perplexity referrer
  const aiRef = classify_traffic_source({ referrerUrl: "https://www.perplexity.ai/search/strike" });
  assert.equal(aiRef.source_category, "ai_referral");
  assert.equal(aiRef.ai_provider, "Perplexity");

  // LinkedIn Android app referrer normalized to linkedin.com
  const liAndroid = classify_traffic_source({ referrerUrl: "android-app://com.linkedin.android/" });
  assert.equal(liAndroid.source_category, "social");
  assert.equal(liAndroid.source_name, "LinkedIn");
  assert.equal(liAndroid.referrer_domain, "linkedin.com");

  // Internal self-referral treated as direct
  const selfRef = classify_traffic_source({
    referrerUrl: "https://strike.mohitkumawat.in/pricing",
    currentHostname: "strike.mohitkumawat.in",
  });
  assert.equal(selfRef.source_category, "direct");
  assert.equal(selfRef.referrer_domain, null);

  // Paid click ID
  const paid = classify_traffic_source({ utmSource: "google", hasClickId: true });
  assert.equal(paid.source_category, "paid");
  assert.equal(paid.source_name, "google (Paid)");
});

test("parse_user_agent, normalize_tracked_path, extract_client_ip, and get_ist_date_string", () => {
  const ua = parse_user_agent(
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
  );
  assert.equal(ua.device_type, "desktop");
  assert.equal(ua.os_name, "macOS");
  assert.equal(ua.browser_name, "Chrome");

  assert.equal(normalize_tracked_path("/pricing/?utm_source=google#plans"), "/pricing");
  assert.equal(normalize_tracked_path("//"), "/");

  const ip = extract_client_ip(new Headers({ "x-forwarded-for": "198.51.100.7, 10.0.0.1" }));
  assert.equal(ip, "198.51.100.7");

  // 2026-12-23T19:00:00Z is 2026-12-24 00:30:00 IST
  assert.equal(get_ist_date_string(new Date("2026-12-23T19:00:00Z")), "2026-12-24");
});

test("is_local_hostname excludes localhost/loopback hosts and allows production domains", () => {
  assert.equal(is_local_hostname("localhost"), true);
  assert.equal(is_local_hostname("localhost:3000"), true);
  assert.equal(is_local_hostname("127.0.0.1:3510"), true);
  assert.equal(is_local_hostname("[::1]:3000"), true);
  assert.equal(is_local_hostname("0.0.0.0:3000"), true);
  assert.equal(is_local_hostname("dev.localhost"), true);
  assert.equal(is_local_hostname("macbook.local"), true);
  assert.equal(is_local_hostname("strike.mohitkumawat.in"), false);
  assert.equal(is_local_hostname("strike.mohitkumawat.in:443"), false);
  assert.equal(is_local_hostname(null), false);
});
