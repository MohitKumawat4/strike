/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Public Pricing Page (/pricing)
 *
 * Subscription-first model (no confusing user-facing AI credit system):
 *  - Active: 7-Day Free Trial (150 processed emails, spam/promos filtered free)
 *  - Upcoming: Monthly Subscription Plan (Price & Email Allowance Coming Soon)
 *  - Upcoming: Instant Email Top-Up Packs (Coming Soon — replaces rollover)
 * Fully responsive from 320px mobile to 1920px+ desktop/TV screens.
 * ═══════════════════════════════════════════════════════════════════════════ */

import Link from "next/link";
import { ArrowRight, Check, Clock, PlusCircle, Sparkles } from "lucide-react";
import { TopNoticeStrip } from "@/app/_components/top-notice-strip";
import { DEFAULT_FREE_TRIAL_CONFIG } from "@/shared/credits";

export const metadata = {
  title: "Pricing — Strike",
  description: "Start your 7-Day Free Trial (150 processed emails) right after creating an account. Monthly subscription and email top-up packs coming soon.",
};

const UPCOMING_OFFERINGS = [
  {
    name: "Monthly Subscription",
    cadence: "Billed monthly · Multi-mailbox coverage",
    badge: "Coming Soon",
    priceLabel: "Price & Email Limit Coming Soon",
    highlights: [
      "Generous monthly processed email allowance",
      "Connect multiple Gmail accounts under one roof",
      "Spam & promotional noise filtered out free",
      "Priority WhatsApp alerts & VIP sender rules",
    ],
  },
  {
    name: "Email Top-Up Packs",
    cadence: "One-time add-on · Whenever you have a busy month",
    badge: "Coming Soon",
    priceLabel: "Price & Pack Sizes Coming Soon",
    highlights: [
      "Add extra processed emails instantly when you hit your limit",
      "No confusing credit math or unused rollover lock-in",
      "Works seamlessly alongside your active subscription",
      "Automatic heads-up alerts before you run low",
    ],
  },
];

export default function PricingPage() {
  return (
    <div style={{ minHeight: "100vh", background: "#f5f6f0", color: "#1e2821" }}>
      <TopNoticeStrip />

      {/* Header */}
      <header
        style={{
          maxWidth: 1320,
          margin: "0 auto",
          padding: "20px 24px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
        }}
      >
        <Link href="/" style={{ fontWeight: 800, fontSize: "1.35rem", color: "#1e2821", textDecoration: "none", letterSpacing: "-0.03em" }}>
          strike<span style={{ color: "#7d9d4e" }}>.</span>
        </Link>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <Link href="/" style={{ color: "#4f5c49", textDecoration: "none", fontSize: "0.9rem", fontWeight: 500 }}>
            Home
          </Link>
          <Link href="/login" style={{ color: "#4f5c49", textDecoration: "none", fontSize: "0.9rem", fontWeight: 500 }}>
            Sign in
          </Link>
          <Link
            href="/signup"
            style={{
              background: "#1e2821",
              color: "#d6f58a",
              padding: "9px 16px",
              borderRadius: 10,
              textDecoration: "none",
              fontSize: "0.88rem",
              fontWeight: 700,
            }}
          >
            Start 7-Day Free Trial
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main style={{ maxWidth: 1120, margin: "0 auto", padding: "32px 24px 72px" }}>
        <div style={{ textAlign: "center", maxWidth: 680, margin: "0 auto 40px" }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "5px 12px",
              borderRadius: 999,
              background: "#1e2821",
              color: "#d6f58a",
              fontSize: "0.78rem",
              fontWeight: 700,
              marginBottom: 14,
            }}
          >
            <Sparkles size={13} /> Free for 7 Days After Creating Your Account
          </span>
          <h1 style={{ margin: "0 0 12px", fontSize: "clamp(1.9rem, 4vw, 2.75rem)", lineHeight: 1.15, fontWeight: 800, letterSpacing: "-0.025em" }}>
            Simple email plans — zero credit confusion
          </h1>
          <p style={{ margin: 0, fontSize: "1rem", color: "#55614d", lineHeight: 1.6 }}>
            Start immediately with a <strong>7-Day Free Trial ({DEFAULT_FREE_TRIAL_CONFIG.ai_credit_limit} processed emails)</strong>. Spam and promotional clutter are filtered out free and never count toward your allowance.
          </p>
        </div>

        {/* Active 7-Day Free Trial Hero Card */}
        <section
          style={{
            background: "#1e2821",
            color: "#f2f6ec",
            borderRadius: 20,
            padding: "30px 30px",
            marginBottom: 28,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: 24,
            alignItems: "center",
            boxShadow: "0 18px 48px rgba(30, 40, 33, 0.14)",
          }}
        >
          <div>
            <div style={{ fontSize: "0.76rem", fontWeight: 700, letterSpacing: "0.09em", textTransform: "uppercase", color: "#d6f58a", marginBottom: 8 }}>
              Available Right Now · No Card Required
            </div>
            <h2 style={{ margin: "0 0 8px", fontSize: "1.75rem", fontWeight: 800 }}>
              7-Day Free Trial
            </h2>
            <p style={{ margin: "0 0 20px", color: "rgba(242, 246, 236, 0.8)", fontSize: "0.94rem", lineHeight: 1.55 }}>
              Activates automatically when you create your Strike account. Test clean email summaries and instant WhatsApp alerts on your real inbox.
            </p>
            <Link
              href="/signup"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                background: "#d6f58a",
                color: "#1e2821",
                padding: "11px 20px",
                borderRadius: 10,
                textDecoration: "none",
                fontWeight: 750,
                fontSize: "0.92rem",
              }}
            >
              <span>Create Free Account</span>
              <ArrowRight size={16} />
            </Link>
          </div>

          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 11 }}>
            {[
              `${DEFAULT_FREE_TRIAL_CONFIG.ai_credit_limit} processed emails included across 7 days`,
              "Spam & promotional emails filtered free (never counted)",
              "Instant smart summaries delivered to your WhatsApp",
              "Connect your Gmail accounts in under 60 seconds",
              "Clear heads-up alert before you reach your limit",
            ].map((feature) => (
              <li key={feature} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: "0.92rem" }}>
                <Check size={16} style={{ color: "#d6f58a", flexShrink: 0 }} />
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Upcoming Monthly Plan & Top-Up Packs — Coming Soon */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
            gap: 20,
          }}
        >
          {UPCOMING_OFFERINGS.map((tier, idx) => (
            <div
              key={tier.name}
              style={{
                background: "#fffefa",
                border: "1px solid #dee4d4",
                borderRadius: 16,
                padding: 26,
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: 18,
              }}
            >
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10 }}>
                  <h3 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 750, display: "inline-flex", alignItems: "center", gap: 7 }}>
                    {idx === 1 && <PlusCircle size={17} style={{ color: "#506b38" }} />}
                    {tier.name}
                  </h3>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      padding: "4px 10px",
                      borderRadius: 999,
                      background: "#eef1e7",
                      color: "#506b38",
                    }}
                  >
                    <Clock size={12} /> {tier.badge}
                  </span>
                </div>
                <p style={{ margin: "0 0 14px", fontSize: "0.84rem", color: "#66715c" }}>{tier.cadence}</p>
                <div style={{ fontSize: "1.2rem", fontWeight: 800, color: "#1e2821", marginBottom: 16 }}>
                  {tier.priceLabel}
                </div>
                <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 9 }}>
                  {tier.highlights.map((h) => (
                    <li key={h} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.86rem", color: "#364231" }}>
                      <Check size={15} style={{ color: "#506b38", flexShrink: 0 }} />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link
                href="/signup"
                style={{
                  textAlign: "center",
                  padding: "10px 14px",
                  borderRadius: 10,
                  border: "1px solid #d1dfb8",
                  background: "#f0f6e4",
                  color: "#1e2821",
                  textDecoration: "none",
                  fontWeight: 700,
                  fontSize: "0.86rem",
                }}
              >
                Start with 7-Day Free Trial
              </Link>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
