const SITE_BASE = (process.env.NEXT_PUBLIC_APP_URL || "https://strike.mohitkumawat.in").replace(/\/+$/, "");

/**
 * Plain-English AI discovery summary for Strike.
 * Follows Strike's client-facing copy rules: zero internal infrastructure or vendor jargon.
 */
export async function GET() {
  const body = [
    "# Strike — Email Intelligence & Instant WhatsApp Alerts",
    "",
    "> Strike connects to your Gmail inbox, filters out noise automatically, writes clear Smart Summaries for important emails, and delivers instant alerts to WhatsApp.",
    "",
    `- Website: ${SITE_BASE}`,
    `- Sitemap: ${SITE_BASE}/sitemap.xml`,
    "",
    "## Public Pages",
    `- [Home](${SITE_BASE}/): Overview of Strike's email intelligence, auto-filtering, smart summaries, and instant WhatsApp delivery.`,
    `- [Pricing](${SITE_BASE}/pricing): Free 7-day trial details and upcoming subscription plans.`,
    `- [Privacy Policy](${SITE_BASE}/privacy): How Strike protects your email privacy and account data.`,
    `- [Terms of Service](${SITE_BASE}/terms): Terms governing use of Strike.`,
    "",
    "## Key Capabilities",
    "- Real-time Gmail sync with one-click mailbox connection.",
    "- Auto-Filter that skips promotional clutter and prioritizes VIP senders.",
    "- Concise Smart Summaries delivered straight to WhatsApp with clear action points.",
    "- Daily morning briefings and easy ON/OFF controls from the Strike dashboard.",
    "",
  ].join("\n");

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=3600",
    },
  });
}
