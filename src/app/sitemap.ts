import type { MetadataRoute } from "next";

const SITE_BASE = (process.env.NEXT_PUBLIC_APP_URL || "https://strike.mohitkumawat.in").replace(/\/+$/, "");

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: `${SITE_BASE}/`, lastModified: now, changeFrequency: "weekly", priority: 1.0 },
    { url: `${SITE_BASE}/pricing`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE_BASE}/privacy`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
    { url: `${SITE_BASE}/terms`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
  ];
}
