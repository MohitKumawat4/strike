/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Public Pricing Page (/pricing)
 *
 * Highlights the active 7-Day Free Trial (available immediately after
 * creating an account) alongside upcoming Monthly, Quarterly, and Yearly
 * tiers clearly marked "Pricing Coming Soon" (zero fake prices).
 * Fully responsive from 320px mobile to 1920px+ desktop/TV screens.
 * ═══════════════════════════════════════════════════════════════════════════ */

import Link from "next/link";
import { ArrowRight, Check, Clock, Sparkles } from "lucide-react";
import { TopNoticeStrip } from "@/app/_components/top-notice-strip";
import { DEFAULT_FREE_TRIAL_CONFIG } from "@/shared/credits";

export const metadata = {
  title: "Pricing — Strike",
  description: "Start your 7-Day Free Trial right after creating an account. Paid monthly, quarterly, and yearly plans coming soon.",
};

const UPCOMING_TIERS = [
  {
    name: "Monthly Plan",
    cadence: "Billed monthly",
    badge: "Pricing Coming Soon",
    highlights: [
      "Higher monthly Smart Summary credits",
      "Expanded WhatsApp alert allowance",
      "Connect up to 5 Gmail accounts",
      "Priority delivery & VIP sender rules",
    ],
  },
  {
    name: "Quarterly Plan",
    cadence: "Billed every 3 months",
    badge: "Pricing Coming Soon",
    highlights: [
      "Generous 3-month Smart Summary bundle",
      "Expanded WhatsApp alert allowance",
      "Connect up to 5 Gmail accounts",
      "Savings compared to monthly billing",
    ],
  },
  {
    name: "Yearly Plan",
    cadence: "Billed once a year",
    badge: "Pricing Coming Soon",
    highlights: [
      "Highest annual Smart Summary credits",
      "Highest WhatsApp alert allowance",
      "Connect up to 10 Gmail accounts",
      "Best overall value for daily users",
    ],
  },
];

export default function PricingPage() {
  return (
    <div style={{ minHeight: "100vh", background: "#f7f7f5", color: "#111111" }}>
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
        <Link href="/" style={{ fontWeight: 800, fontSize: "1.25rem", color: "#000", textDecoration: "none", letterSpacing: "-0.02em" }}>
          strike.
        </Link>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <Link href="/" style={{ color: "#333", textDecoration: "none", fontSize: "0.9rem", fontWeight: 500 }}>
            Home
          </Link>
          <Link href="/login" style={{ color: "#333", textDecoration: "none", fontSize: "0.9rem", fontWeight: 500 }}>
            Sign in
          </Link>
          <Link
            href="/signup"
            style={{
              background: "#000000",
              color: "#ffffff",
              padding: "9px 16px",
              borderRadius: 10,
              textDecoration: "none",
              fontSize: "0.88rem",
              fontWeight: 600,
            }}
          >
            Start 7-Day Free Trial
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main style={{ maxWidth: 1200, margin: "0 auto", padding: "32px 24px 72px" }}>
        <div style={{ textAlign: "center", maxWidth: 680, margin: "0 auto 40px" }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "5px 12px",
              borderRadius: 999,
              background: "#000",
              color: "#fff",
              fontSize: "0.78rem",
              fontWeight: 600,
              marginBottom: 14,
            }}
          >
            <Sparkles size={13} /> Free for 7 Days After Creating Your ID
          </span>
          <h1 style={{ margin: "0 0 12px", fontSize: "clamp(1.9rem, 4vw, 2.8rem)", lineHeight: 1.15, fontWeight: 800 }}>
            Simple plans built for everyday peace of mind
          </h1>
          <p style={{ margin: 0, fontSize: "1rem", color: "#555", lineHeight: 1.6 }}>
            Create your account today and enjoy a full <strong>7-Day Free Trial</strong> with generous Smart Summary credits and WhatsApp alerts—no payment needed to get started.
          </p>
        </div>

        {/* Active 7-Day Free Trial Hero Card */}
        <section
          style={{
            background: "#000000",
            color: "#ffffff",
            borderRadius: 20,
            padding: "28px 28px",
            marginBottom: 32,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: 24,
            alignItems: "center",
          }}
        >
          <div>
            <div style={{ fontSize: "0.78rem", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#a3e635", marginBottom: 8 }}>
              Available Right Now
            </div>
            <h2 style={{ margin: "0 0 8px", fontSize: "1.7rem", fontWeight: 800 }}>
              7-Day Free Trial
            </h2>
            <p style={{ margin: "0 0 18px", color: "rgba(255,255,255,0.8)", fontSize: "0.94rem", lineHeight: 1.55 }}>
              Starts automatically the moment you create your Strike ID. Experience clean email summaries and instant WhatsApp alerts with zero setup hassle.
            </p>
            <Link
              href="/signup"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                background: "#ffffff",
                color: "#000000",
                padding: "11px 20px",
                borderRadius: 10,
                textDecoration: "none",
                fontWeight: 700,
                fontSize: "0.92rem",
              }}
            >
              <span>Create Free Account</span>
              <ArrowRight size={16} />
            </Link>
          </div>

          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 11 }}>
            {[
              `${DEFAULT_FREE_TRIAL_CONFIG.ai_credit_limit} Smart Summary credits included`,
              `${DEFAULT_FREE_TRIAL_CONFIG.whatsapp_alert_limit} instant WhatsApp email alerts included`,
              `Connect up to ${DEFAULT_FREE_TRIAL_CONFIG.max_mailboxes} Gmail accounts`,
              "Browse all synced emails from any date",
              "Automatic spam & promo auto-filtering",
            ].map((feature) => (
              <li key={feature} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: "0.92rem" }}>
                <Check size={16} style={{ color: "#a3e635", flexShrink: 0 }} />
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Upcoming Paid Plans — Pricing Coming Soon */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: 20,
          }}
        >
          {UPCOMING_TIERS.map((tier) => (
            <div
              key={tier.name}
              style={{
                background: "#ffffff",
                border: "1px solid #e4e4e7",
                borderRadius: 16,
                padding: 24,
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: 18,
              }}
            >
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10 }}>
                  <h3 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 700 }}>{tier.name}</h3>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      padding: "4px 9px",
                      borderRadius: 999,
                      background: "#f4f4f5",
                      color: "#3f3f46",
                    }}
                  >
                    <Clock size={12} /> {tier.badge}
                  </span>
                </div>
                <p style={{ margin: "0 0 14px", fontSize: "0.84rem", color: "#666" }}>{tier.cadence}</p>
                <div style={{ fontSize: "1.35rem", fontWeight: 800, color: "#111", marginBottom: 16 }}>
                  Pricing Coming Soon
                </div>
                <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 9 }}>
                  {tier.highlights.map((h) => (
                    <li key={h} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.86rem", color: "#333" }}>
                      <Check size={15} style={{ color: "#111", flexShrink: 0 }} />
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
                  border: "1px solid #d4d4d8",
                  color: "#111",
                  textDecoration: "none",
                  fontWeight: 600,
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
