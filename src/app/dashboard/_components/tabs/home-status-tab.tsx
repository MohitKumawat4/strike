/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Single-Purpose Home Tab (Account Status, Trial & Credits)
 *
 * Shows ONLY account status, 7-day trial countdown, Smart Summary credits,
 * WhatsApp alert usage, and quick actions. Zero duplicate email list and
 * zero developer jargon.
 * ═══════════════════════════════════════════════════════════════════════════ */
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Bell, Inbox, Mail, MessageCircle, Settings2, Sparkles } from "lucide-react";
import type { ConnectedAccount, UserSettings } from "../dashboard-shell";
import { DEFAULT_FREE_TRIAL_CONFIG, type UsageSnapshot } from "@/shared/credits";

export function HomeStatusTab({
  email,
  accounts,
  receivedCount,
  unreadNotifications,
  userSettings,
  onNavigate,
  onConnectGmail,
}: {
  email: string;
  accounts: ConnectedAccount[];
  receivedCount: number;
  unreadNotifications: number;
  userSettings: UserSettings | null;
  onNavigate: (tab: "messages" | "notifications" | "accounts" | "settings") => void;
  onConnectGmail: () => void;
}) {
  const [usage, setUsage] = useState<UsageSnapshot | null>(null);

  useEffect(() => {
    let active = true;
    void fetch("/api/v1/plan")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { usage?: UsageSnapshot | null } | null) => {
        if (active && data?.usage) setUsage(data.usage);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const aiUsed = usage?.ai_credits_used ?? 0;
  const aiTotal = usage?.ai_credits_allocated ?? DEFAULT_FREE_TRIAL_CONFIG.ai_credit_limit;
  const aiPct = usage?.ai_usage_percent ?? 0;

  const waUsed = usage?.whatsapp_alerts_used ?? 0;
  const waTotal = usage?.whatsapp_alerts_allocated ?? DEFAULT_FREE_TRIAL_CONFIG.whatsapp_alert_limit;
  const waPct = usage?.whatsapp_usage_percent ?? 0;

  const daysLeft = usage?.days_remaining ?? DEFAULT_FREE_TRIAL_CONFIG.duration_days;
  const aiOn = userSettings?.pipeline?.use_ai !== false;
  const waOn = userSettings?.pipeline?.send_whatsapp !== false;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {/* Welcome & Trial Banner */}
      <div
        style={{
          padding: "20px 22px",
          borderRadius: 16,
          border: "1px solid var(--line)",
          background: "var(--surface)",
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 16,
        }}
      >
        <div>
          <span
            style={{
              display: "inline-block",
              fontSize: "0.72rem",
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              padding: "3px 9px",
              borderRadius: 999,
              background: "rgba(80, 45, 85, 0.14)",
              color: "var(--brand-plum)",
              marginBottom: 8,
            }}
          >
            7-Day Free Trial · {daysLeft} day{daysLeft === 1 ? "" : "s"} left
          </span>
          <h1 style={{ margin: 0, fontSize: "1.45rem", fontWeight: 700, color: "var(--ink)" }}>
            Welcome back, {email.split("@")[0]}
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: "0.9rem", color: "var(--muted)" }}>
            Here is your account summary, Smart Summary credits, and WhatsApp alert balance.
          </p>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Link
            href="/pricing"
            className="secondary-button"
            style={{ padding: "9px 14px", borderRadius: 9, textDecoration: "none", fontSize: "0.85rem", fontWeight: 600 }}
          >
            View Plans
          </Link>
          <button
            type="button"
            className="primary-button"
            onClick={() => onNavigate("messages")}
            style={{ padding: "9px 16px", borderRadius: 9, display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.85rem", fontWeight: 600 }}
          >
            <span>Open Emails</span>
            <ArrowRight size={15} />
          </button>
        </div>
      </div>

      {/* Credit & WhatsApp Usage Bars */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
          gap: 16,
        }}
      >
        <div style={{ padding: 20, borderRadius: 14, border: "1px solid var(--line)", background: "var(--surface)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 600, color: "var(--ink)" }}>
              <Sparkles size={16} /> Smart Summary Credits
            </span>
            <span style={{ fontSize: "0.82rem", color: "var(--muted)" }}>
              {Math.max(0, aiTotal - aiUsed)} left
            </span>
          </div>
          <div style={{ fontSize: "1.35rem", fontWeight: 700, color: "var(--ink)", marginBottom: 10 }}>
            {aiUsed} <span style={{ fontSize: "0.9rem", fontWeight: 500, color: "var(--muted)" }}>/ {aiTotal} used</span>
          </div>
          <div style={{ height: 8, borderRadius: 999, background: "rgba(128,128,128,0.16)", overflow: "hidden" }}>
            <div style={{ width: `${aiPct}%`, height: "100%", background: "var(--brand-plum)", borderRadius: 999 }} />
          </div>
          <p style={{ margin: "10px 0 0", fontSize: "0.8rem", color: "var(--muted)" }}>
            Smart Summaries are currently <strong>{aiOn ? "ON" : "OFF"}</strong>.
          </p>
        </div>

        <div style={{ padding: 20, borderRadius: 14, border: "1px solid var(--line)", background: "var(--surface)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 600, color: "var(--ink)" }}>
              <MessageCircle size={16} /> WhatsApp Alerts
            </span>
            <span style={{ fontSize: "0.82rem", color: "var(--muted)" }}>
              {Math.max(0, waTotal - waUsed)} left
            </span>
          </div>
          <div style={{ fontSize: "1.35rem", fontWeight: 700, color: "var(--ink)", marginBottom: 10 }}>
            {waUsed} <span style={{ fontSize: "0.9rem", fontWeight: 500, color: "var(--muted)" }}>/ {waTotal} sent</span>
          </div>
          <div style={{ height: 8, borderRadius: 999, background: "rgba(128,128,128,0.16)", overflow: "hidden" }}>
            <div style={{ width: `${waPct}%`, height: "100%", background: "#2e7846", borderRadius: 999 }} />
          </div>
          <p style={{ margin: "10px 0 0", fontSize: "0.8rem", color: "var(--muted)" }}>
            WhatsApp Alerts are currently <strong>{waOn ? "ON" : "OFF"}</strong>
            {userSettings?.whatsapp_destination ? ` (${userSettings.whatsapp_destination})` : " (no phone set)"}.
          </p>
        </div>
      </div>

      {/* Single-Purpose Quick Shortcuts (No duplicate email list) */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 14,
        }}
      >
        <button
          type="button"
          onClick={() => onNavigate("messages")}
          style={{ textAlign: "left", padding: 18, borderRadius: 14, border: "1px solid var(--line)", background: "var(--surface)", cursor: "pointer" }}
        >
          <Inbox size={18} style={{ color: "var(--ink)", marginBottom: 8 }} />
          <div style={{ fontWeight: 700, color: "var(--ink)", fontSize: "1rem" }}>
            {receivedCount.toLocaleString()} Synced Emails
          </div>
          <div style={{ fontSize: "0.82rem", color: "var(--muted)", marginTop: 4 }}>
            Browse emails from any date with search and filters.
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("notifications")}
          style={{ textAlign: "left", padding: 18, borderRadius: 14, border: "1px solid var(--line)", background: "var(--surface)", cursor: "pointer" }}
        >
          <Bell size={18} style={{ color: "var(--ink)", marginBottom: 8 }} />
          <div style={{ fontWeight: 700, color: "var(--ink)", fontSize: "1rem" }}>
            App Inbox {unreadNotifications > 0 ? `(${unreadNotifications} new)` : ""}
          </div>
          <div style={{ fontSize: "0.82rem", color: "var(--muted)", marginTop: 4 }}>
            Read trial reminders, offers, and updates from Strike.
          </div>
        </button>

        <button
          type="button"
          onClick={() => (accounts.length > 0 ? onNavigate("accounts") : onConnectGmail())}
          style={{ textAlign: "left", padding: 18, borderRadius: 14, border: "1px solid var(--line)", background: "var(--surface)", cursor: "pointer" }}
        >
          <Mail size={18} style={{ color: "var(--ink)", marginBottom: 8 }} />
          <div style={{ fontWeight: 700, color: "var(--ink)", fontSize: "1rem" }}>
            {accounts.length} Connected Gmail{accounts.length === 1 ? "" : "s"}
          </div>
          <div style={{ fontSize: "0.82rem", color: "var(--muted)", marginTop: 4 }}>
            {accounts.length > 0 ? "Manage or sync your connected mailboxes." : "Connect your first Gmail account now."}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("settings")}
          style={{ textAlign: "left", padding: 18, borderRadius: 14, border: "1px solid var(--line)", background: "var(--surface)", cursor: "pointer" }}
        >
          <Settings2 size={18} style={{ color: "var(--ink)", marginBottom: 8 }} />
          <div style={{ fontWeight: 700, color: "var(--ink)", fontSize: "1rem" }}>
            WhatsApp &amp; Controls
          </div>
          <div style={{ fontSize: "0.82rem", color: "var(--muted)", marginTop: 4 }}>
            Turn Smart Summaries or WhatsApp alerts on or off anytime.
          </div>
        </button>
      </div>
    </div>
  );
}
