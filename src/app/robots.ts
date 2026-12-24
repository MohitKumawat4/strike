import type { MetadataRoute } from "next";

const SITE_BASE = (process.env.NEXT_PUBLIC_APP_URL || "https://strike.mohitkumawat.in").replace(/\/+$/, "");
const PRIVATE_PATHS = ["/admin", "/dashboard", "/api", "/login", "/signup", "/auth"];

const AI_CRAWLERS = [
  "OAI-SearchBot",
  "ChatGPT-User",
  "GPTBot",
  "PerplexityBot",
  "Perplexity-User",
  "Claude-SearchBot",
  "Claude-User",
  "ClaudeBot",
  "Google-Extended",
  "Applebot-Extended",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: PRIVATE_PATHS },
      ...AI_CRAWLERS.map((userAgent) => ({
        userAgent,
        allow: "/",
        disallow: PRIVATE_PATHS,
      })),
    ],
    sitemap: `${SITE_BASE}/sitemap.xml`,
  };
}
