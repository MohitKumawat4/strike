/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Client Home Tab (Daily Command Pulse)
 *
 * Plain everyday English, zero admin/internal leakage, zero AI credit jargon:
 *  - Unified 7-Day Free Trial (150 processed emails) progress & limit banner
 *  - 4-column Value Saved KPI row (Synced, Spam Filtered Free, WhatsApp Sent, Mailboxes)
 *  - 7/5 split: Recent Important Highlights & To-Dos + WhatsApp 24h Status & Quick Switches
 *  - Upcoming Mini Apps teaser strip
 * ═══════════════════════════════════════════════════════════════════════════ */
"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Blocks,
  CheckCircle2,
  FileText,
  Filter,
  Inbox,
  ListChecks,
  Mail,
  MessageCircle,
  Plus,
  Settings2,
  ShieldCheck,
  Sparkles,
  Star,
} from "lucide-react";
import { createSupabaseBrowserClient } from "@/database/supabase/browser";
import { saveUserSettings } from "@/database/user-settings";
import type { DashboardCounts } from "@/common/types/domain";
import type { PipelineControls } from "@/common/pipeline-controls";
import type { ConnectedAccount, EmailMessage, UserSettings } from "../dashboard-shell";
import { ConfirmModal } from "../confirm-modal";
import { DEFAULT_FREE_TRIAL_CONFIG } from "@/shared/credits";
import { decode_html_entities } from "@/shared/email-sanitizer";

export type ClientPlanSummary = {
  name: string;
  status: string;
  days_remaining: number;
  is_expired: boolean;
  expires_at: string | null;
  emails_used: number;
  email_limit: number;
  emails_remaining: number;
  usage_percent: number;
  is_limit_reached: boolean;
  max_mailboxes: number;
};

type HomeStatusTabProps = {
  email: string;
  fullName: string;
  accounts: ConnectedAccount[];
  messages: EmailMessage[];
  counts: DashboardCounts;
  userSettings: UserSettings | null;
  onUpdateUserSettings: (updates: Partial<UserSettings>) => void;
  onNavigate: (tab: "messages" | "digests" | "mini_apps" | "settings" | "accounts" | "account") => void;
  onSelectMessage: (msg: EmailMessage) => void;
  onConnectGmail: () => void;
};

export function HomeStatusTab({
  email,
  fullName,
  accounts,
  messages,
  counts,
  userSettings,
  onUpdateUserSettings,
  onNavigate,
  onSelectMessage,
  onConnectGmail,
}: HomeStatusTabProps) {
  const [plan, setPlan] = useState<ClientPlanSummary | null>(null);
  const [savingSwitch, setSavingSwitch] = useState(false);
  const [savingActionToggle, setSavingActionToggle] = useState(false);
  const [betaRating, setBetaRating] = useState<number>(5);
  const [betaTags, setBetaTags] = useState<string[]>([]);
  const [betaNote, setBetaNote] = useState<string>("");
  const [betaSubmitting, setBetaSubmitting] = useState(false);
  const [betaSubmittedMsg, setBetaSubmittedMsg] = useState<string | null>(null);
  const [betaErrorMsg, setBetaErrorMsg] = useState<string | null>(null);
  const [confirmToggle, setConfirmToggle] = useState<{
    key: "use_ai" | "send_whatsapp" | "filter_unwanted";
    nextVal: boolean;
    title: string;
    description: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void fetch("/api/v1/plan", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { plan?: ClientPlanSummary } | null) => {
        if (active && data?.plan) setPlan(data.plan);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const emailsUsed = plan?.emails_used ?? 0;
  const emailLimit = plan?.email_limit ?? DEFAULT_FREE_TRIAL_CONFIG.ai_credit_limit;
  const emailsRemaining = plan?.emails_remaining ?? Math.max(0, emailLimit - emailsUsed);
  const usagePct = plan?.usage_percent ?? 0;
  const daysLeft = plan?.days_remaining ?? DEFAULT_FREE_TRIAL_CONFIG.duration_days;
  const isLimitReached = plan?.is_limit_reached ?? false;
  const isExpired = plan?.is_expired ?? false;

  const controls: PipelineControls = userSettings?.pipeline || {
    receive_emails: true,
    filter_unwanted: true,
    use_ai: true,
    send_whatsapp: true,
  };

  const hasWhatsApp = Boolean(userSettings?.whatsapp_destination);
  const includeActionItems = userSettings?.include_action_items === true;
  const showBetaExtensionCard = daysLeft <= 2 || isLimitReached || isExpired;

  async function submit_beta_extension_request() {
    setBetaSubmitting(true);
    setBetaErrorMsg(null);
    try {
      const res = await fetch("/api/v1/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: "trial_extension_request",
          rating: betaRating,
          tags: betaTags,
          note: betaNote.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok || !data.ok) {
        setBetaErrorMsg(data.error || "Could not submit your request right now. Please try again.");
        return;
      }
      setBetaSubmittedMsg(
        data.message ||
          "Request received! The Strike Team will review your feedback and activate your +7-day Beta pass shortly.",
      );
    } catch {
      setBetaErrorMsg("Network error. Please try again in a moment.");
    } finally {
      setBetaSubmitting(false);
    }
  }

  async function toggle_action_items_on_home() {
    setSavingActionToggle(true);
    const nextVal = !includeActionItems;
    try {
      const supabase = createSupabaseBrowserClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { error } = await saveUserSettings(supabase, {
        user_id: user.id,
        notification_preferences: {
          include_action_items: nextVal,
        },
        updated_at: new Date().toISOString(),
      });
      if (!error) {
        onUpdateUserSettings({ include_action_items: nextVal });
      }
    } finally {
      setSavingActionToggle(false);
    }
  }

  // Top 3 recent important highlights (never a duplicate full email list)
  const highlights = useMemo(() => {
    return messages
      .filter((m) => m.ai_category === "important" || m.summary?.summary_text || m.delivery_status === "delivered")
      .slice(0, 3);
  }, [messages]);

  async function applySwitchChange() {
    if (!confirmToggle) return;
    setSavingSwitch(true);
    const nextPipeline: PipelineControls = { ...controls, [confirmToggle.key]: confirmToggle.nextVal };
    try {
      const res = await fetch("/api/settings/pipeline", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nextPipeline),
      });
      if (res.ok) {
        onUpdateUserSettings({ pipeline: nextPipeline });
      }
    } finally {
      setSavingSwitch(false);
      setConfirmToggle(null);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <style>{`
        .cli-kpi-row { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
        .cli-split-7-5 { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 16px; align-items: start; }
        .cli-span-7 { grid-column: span 7; min-width: 0; }
        .cli-span-5 { grid-column: span 5; min-width: 0; }
        .cli-card { background: var(--surface); border: 1px solid var(--line); border-radius: 14px; padding: 20px; box-shadow: var(--card-shadow); }
        .cli-kpi-card { background: var(--surface); border: 1px solid var(--line); border-radius: 14px; padding: 16px 18px; display: flex; flex-direction: column; gap: 8px; }
        .cli-switch { position: relative; width: 42px; height: 24px; border-radius: 999px; border: 0; background: var(--line); transition: background 0.16s ease; flex-shrink: 0; padding: 0; cursor: pointer; }
        .cli-switch[data-on="true"] { background: var(--brand-plum); }
        .cli-switch-dot { position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #ffffff; transition: transform 0.16s ease; box-shadow: 0 1px 3px rgba(0,0,0,0.2); }
        .cli-switch[data-on="true"] .cli-switch-dot { transform: translateX(18px); }
        @media (max-width: 1024px) {
          .cli-kpi-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .cli-span-7, .cli-span-5 { grid-column: span 12; }
        }
        @media (max-width: 520px) {
          .cli-kpi-row { grid-template-columns: 1fr; }
        }
      `}</style>

      {/* Limit Reached or Trial Expired Alert Banner */}
      {(isLimitReached || isExpired) && (
        <div
          style={{
            padding: "16px 20px",
            borderRadius: 14,
            border: "1px solid rgba(194, 84, 74, 0.4)",
            background: "rgba(194, 84, 74, 0.1)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 14,
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", gap: 12, maxWidth: 720 }}>
            <AlertTriangle size={20} style={{ color: "#b83b31", flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong style={{ display: "block", fontSize: "0.95rem", color: "var(--ink)" }}>
                {isLimitReached
                  ? `Free trial email limit reached (${emailsUsed} / ${emailLimit})`
                  : "Your 7-day free trial has ended"}
              </strong>
              <p style={{ margin: "4px 0 0", fontSize: "0.85rem", color: "var(--muted)", lineHeight: 1.5 }}>
                Your connected inboxes remain safe and readable. Smart summaries and WhatsApp alerts are paused until Monthly plans and Top-Up packs launch.
              </p>
            </div>
          </div>
          <Link
            href="/pricing"
            className="primary-button"
            style={{ padding: "9px 16px", borderRadius: 9, fontSize: "0.84rem", fontWeight: 700, textDecoration: "none" }}
          >
            View Upcoming Plans
          </Link>
        </div>
      )}

      {/* Early Access Beta Perk: Unlock +7 More Free Days for 30 Seconds of Feedback */}
      {showBetaExtensionCard && (
        <section
          className="cli-card"
          style={{
            borderColor: "var(--brand-plum)",
            background: "var(--priority-surface)",
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
            <div>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  fontSize: "0.7rem",
                  fontWeight: 750,
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                  padding: "3px 9px",
                  borderRadius: 999,
                  background: "var(--brand-plum)",
                  color: "var(--brand-plum-text)",
                  marginBottom: 7,
                }}
              >
                <Sparkles size={11} /> Early Access Beta Perk
              </span>
              <h2 style={{ margin: 0, fontSize: "1.06rem", fontWeight: 750, color: "var(--ink)" }}>
                Unlock +7 More Free Days with 30 Seconds of Feedback
              </h2>
              <p style={{ margin: "4px 0 0", fontSize: "0.83rem", color: "var(--muted)", lineHeight: 1.5, maxWidth: 680 }}>
                Because you are one of our Early Access Beta Users, share a quick rating and note with the Strike Team to request a complimentary 7-day extension (150 more emails) on this same account while paid plans are being finalized.
              </p>
            </div>
          </div>

          {betaSubmittedMsg ? (
            <div
              role="status"
              style={{
                padding: "12px 14px",
                borderRadius: 10,
                background: "var(--surface)",
                border: "1px solid var(--priority-line)",
                color: "var(--ink)",
                fontSize: "0.85rem",
                fontWeight: 600,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <CheckCircle2 size={16} style={{ color: "var(--success)", flexShrink: 0 }} />
              <span>{betaSubmittedMsg}</span>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
              {/* 1–5 Star Rating */}
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--ink)" }}>Your Rating:</span>
                <div style={{ display: "inline-flex", gap: 4 }}>
                  {[1, 2, 3, 4, 5].map((starVal) => (
                    <button
                      key={starVal}
                      type="button"
                      aria-label={`Rate ${starVal} out of 5`}
                      onClick={() => setBetaRating(starVal)}
                      style={{
                        border: "1px solid var(--line)",
                        background: starVal <= betaRating ? "var(--brand-plum)" : "var(--surface)",
                        color: starVal <= betaRating ? "var(--brand-plum-text)" : "var(--muted)",
                        borderRadius: 8,
                        width: 32,
                        height: 30,
                        display: "grid",
                        placeItems: "center",
                        cursor: "pointer",
                      }}
                    >
                      <Star size={14} fill={starVal <= betaRating ? "currentColor" : "none"} />
                    </button>
                  ))}
                </div>
              </div>

              {/* 1-Tap Feedback Chips */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {[
                  "Saves me time",
                  "Love WhatsApp summaries",
                  "Easy to use",
                  "Want more mailboxes",
                  "Improve spam filtering",
                ].map((tag) => {
                  const active = betaTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        setBetaTags((prev) =>
                          prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
                        )
                      }
                      style={{
                        padding: "5px 11px",
                        borderRadius: 999,
                        fontSize: "0.75rem",
                        fontWeight: 650,
                        border: active ? "1px solid var(--brand-plum)" : "1px solid var(--line)",
                        background: active ? "var(--brand-plum)" : "var(--surface)",
                        color: active ? "var(--brand-plum-text)" : "var(--ink)",
                        cursor: "pointer",
                      }}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>

              {/* Optional Short Note + Submit */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                <input
                  type="text"
                  maxLength={500}
                  value={betaNote}
                  onChange={(e) => setBetaNote(e.target.value)}
                  placeholder="Optional: tell the Strike Team one thing you love or want improved…"
                  style={{
                    flex: "1 1 260px",
                    padding: "9px 12px",
                    borderRadius: 9,
                    border: "1px solid var(--field-border)",
                    background: "var(--surface)",
                    color: "var(--ink)",
                    fontSize: "0.82rem",
                  }}
                />
                <button
                  type="button"
                  className="primary-button"
                  disabled={betaSubmitting}
                  onClick={() => void submit_beta_extension_request()}
                  style={{
                    padding: "9px 16px",
                    borderRadius: 9,
                    fontSize: "0.82rem",
                    fontWeight: 700,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    whiteSpace: "nowrap",
                  }}
                >
                  <Sparkles size={14} />
                  <span>{betaSubmitting ? "Sending…" : "Request +7 Free Days"}</span>
                </button>
              </div>

              {betaErrorMsg && (
                <div style={{ fontSize: "0.8rem", color: "#b83b31", fontWeight: 600 }}>
                  {betaErrorMsg}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Hero Greeting + Unified 7-Day Free Trial (150 Processed Emails) Strip */}
      <section
        className="cli-card"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          gap: 20,
          alignItems: "center",
        }}
      >
        <div>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: "0.72rem",
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              padding: "4px 10px",
              borderRadius: 999,
              background: "var(--surface-pill)",
              color: "var(--brand-plum)",
              marginBottom: 10,
            }}
          >
            <Sparkles size={12} /> {plan?.name || "7-Day Free Trial"} · {daysLeft} day{daysLeft === 1 ? "" : "s"} left
          </span>
          <h1 style={{ margin: 0, fontSize: "1.5rem", fontWeight: 750, letterSpacing: "-0.025em", color: "var(--ink)" }}>
            Welcome back, {fullName || email.split("@")[0]}
          </h1>
          <p style={{ margin: "6px 0 0", fontSize: "0.88rem", color: "var(--muted)", lineHeight: 1.5 }}>
            Your connected inboxes are being monitored for important messages. Spam and promotional clutter are filtered out free.
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 16 }}>
            <button
              type="button"
              className="primary-button"
              onClick={onConnectGmail}
              style={{ padding: "9px 16px", borderRadius: 9, display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.84rem", fontWeight: 700 }}
            >
              <Plus size={15} />
              <span>Connect New Mail</span>
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => onNavigate("messages")}
              style={{ padding: "9px 14px", borderRadius: 9, display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.84rem", fontWeight: 600 }}
            >
              <span>Open Emails</span>
              <ArrowRight size={14} />
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => onNavigate("digests")}
              style={{ padding: "9px 14px", borderRadius: 9, display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.84rem", fontWeight: 600 }}
            >
              <FileText size={14} />
              <span>Send Summary Digest</span>
            </button>
          </div>
        </div>

        {/* Unified 150-Email Allowance Card (No confusing credit system) */}
        <div
          style={{
            padding: 18,
            borderRadius: 12,
            background: "var(--surface-muted)",
            border: "1px solid var(--line)",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--ink)" }}>
              Trial Email Allowance
            </span>
            <span style={{ fontSize: "0.78rem", fontWeight: 650, color: isLimitReached ? "#b83b31" : "var(--brand-plum)" }}>
              {emailsRemaining} remaining
            </span>
          </div>

          <div style={{ fontSize: "1.45rem", fontWeight: 750, color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}>
            {emailsUsed}{" "}
            <span style={{ fontSize: "0.9rem", fontWeight: 500, color: "var(--muted)" }}>
              / {emailLimit} processed emails
            </span>
          </div>

          <div style={{ height: 8, borderRadius: 999, background: "var(--line)", overflow: "hidden" }}>
            <div
              style={{
                width: `${usagePct}%`,
                height: "100%",
                borderRadius: 999,
                background: isLimitReached ? "#c2544a" : "var(--brand-plum)",
                transition: "width 0.3s ease",
              }}
            />
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: "0.76rem", color: "var(--muted)" }}>
            <span>Spam &amp; promos filtered free</span>
            <button
              type="button"
              onClick={() => onNavigate("account")}
              style={{ border: 0, background: "transparent", color: "var(--brand-plum)", fontWeight: 650, fontSize: "0.76rem", padding: 0 }}
            >
              Plan details →
            </button>
          </div>
        </div>
      </section>

      {/* 4-Column Quick-Access Shortcuts & Account Summary Strip */}
      <section className="cli-kpi-row" aria-label="Quick access and account summary">
        <button
          type="button"
          className="cli-kpi-card"
          onClick={() => onNavigate("messages")}
          style={{ textAlign: "left", cursor: "pointer" }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
            <span style={{ fontSize: "0.74rem", fontWeight: 650, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              All Emails
            </span>
            <Inbox size={16} style={{ color: "var(--brand-plum)" }} />
          </div>
          <div style={{ fontSize: "1.5rem", fontWeight: 750, color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}>
            {counts.received.toLocaleString()}
          </div>
          <span style={{ fontSize: "0.78rem", color: "var(--brand-plum)", fontWeight: 600 }}>Open inbox →</span>
        </button>

        <button
          type="button"
          className="cli-kpi-card"
          onClick={() => onNavigate("settings")}
          style={{ textAlign: "left", cursor: "pointer" }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
            <span style={{ fontSize: "0.74rem", fontWeight: 650, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Spam &amp; Ads Skipped
            </span>
            <Filter size={16} style={{ color: "var(--success)" }} />
          </div>
          <div style={{ fontSize: "1.5rem", fontWeight: 750, color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}>
            {counts.filtered.toLocaleString()}
          </div>
          <span style={{ fontSize: "0.78rem", color: "var(--muted)" }}>Never counted in your limit</span>
        </button>

        <button
          type="button"
          className="cli-kpi-card"
          onClick={() => onNavigate("digests")}
          style={{ textAlign: "left", cursor: "pointer" }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
            <span style={{ fontSize: "0.74rem", fontWeight: 650, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              WhatsApp Alerts Sent
            </span>
            <MessageCircle size={16} style={{ color: "var(--info)" }} />
          </div>
          <div style={{ fontSize: "1.5rem", fontWeight: 750, color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}>
            {counts.delivered.toLocaleString()}
          </div>
          <span style={{ fontSize: "0.78rem", color: "var(--brand-plum)", fontWeight: 600 }}>Send 1d / 7d summary →</span>
        </button>

        <button
          type="button"
          className="cli-kpi-card"
          onClick={() => onNavigate("accounts")}
          style={{ textAlign: "left", cursor: "pointer" }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
            <span style={{ fontSize: "0.74rem", fontWeight: 650, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Mailboxes
            </span>
            <Mail size={16} style={{ color: "var(--brand-plum)" }} />
          </div>
          <div style={{ fontSize: "1.5rem", fontWeight: 750, color: "var(--ink)", fontVariantNumeric: "tabular-nums" }}>
            {accounts.length}{" "}
            <span style={{ fontSize: "0.9rem", fontWeight: 500, color: "var(--muted)" }}>
              / {plan?.max_mailboxes ?? 5}
            </span>
          </div>
          <span style={{ fontSize: "0.78rem", color: "var(--brand-plum)", fontWeight: 600 }}>
            + Connect or manage →
          </span>
        </button>
      </section>

      {/* Main 7 / 5 Split: Recent Important Highlights + WhatsApp Status & Quick Switches */}
      <section className="cli-split-7-5">
        {/* Left: Recent Important Highlights (top 3 only) */}
        <div className="cli-card cli-span-7" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 700, color: "var(--ink)" }}>
                Recent Important Highlights
              </h2>
              <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: "var(--muted)" }}>
                Latest summaries and action items from your inbox
              </p>
            </div>
            <button
              type="button"
              className="secondary-button"
              onClick={() => onNavigate("messages")}
              style={{ padding: "6px 12px", borderRadius: 8, fontSize: "0.78rem", fontWeight: 600 }}
            >
              Browse All →
            </button>
          </div>

          {highlights.length === 0 ? (
            <div style={{ padding: "28px 16px", textAlign: "center", borderRadius: 10, background: "var(--surface-muted)", color: "var(--muted)", fontSize: "0.86rem" }}>
              No highlighted summaries yet. Connect a Gmail account or browse your synced emails to get started.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {highlights.map((msg) => {
                const actionCount = Array.isArray(msg.summary?.extracted_items) ? msg.summary.extracted_items.length : 0;
                return (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => onSelectMessage(msg)}
                    style={{
                      textAlign: "left",
                      width: "100%",
                      padding: "14px 16px",
                      borderRadius: 12,
                      border: "1px solid var(--line)",
                      background: "var(--surface-muted)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 5,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <strong style={{ fontSize: "0.88rem", color: "var(--ink)" }}>
                        {decode_html_entities(msg.subject) || "(No Subject)"}
                      </strong>
                      {msg.received_at && (
                        <span style={{ fontSize: "0.74rem", color: "var(--muted)", whiteSpace: "nowrap" }}>
                          {new Date(msg.received_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: "0.8rem", color: "var(--muted)", lineHeight: 1.45 }}>
                      {decode_html_entities(msg.summary?.summary_text || msg.snippet || "Open to view full message.").slice(0, 155)}
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 2 }}>
                      {msg.delivery_status === "delivered" && (
                        <span style={{ fontSize: "0.72rem", fontWeight: 600, color: "var(--success)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <CheckCircle2 size={12} /> Sent to WhatsApp
                        </span>
                      )}
                      {actionCount > 0 && (
                        <span style={{ fontSize: "0.72rem", fontWeight: 600, color: "var(--brand-plum)" }}>
                          {actionCount} action item{actionCount === 1 ? "" : "s"}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: WhatsApp Connection Card + Direct Most-Used Switches */}
        <div className="cli-span-5" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="cli-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: "0.98rem", fontWeight: 700, color: "var(--ink)", display: "inline-flex", alignItems: "center", gap: 7 }}>
                <MessageCircle size={16} /> WhatsApp Delivery
              </h2>
              <span
                style={{
                  fontSize: "0.72rem",
                  fontWeight: 700,
                  padding: "3px 9px",
                  borderRadius: 999,
                  background: hasWhatsApp ? "var(--tint-rose-bg)" : "var(--tint-peach-bg)",
                  color: hasWhatsApp ? "var(--success)" : "var(--warning)",
                }}
              >
                {hasWhatsApp ? "Connected" : "Not Connected"}
              </span>
            </div>
            <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--muted)", lineHeight: 1.5 }}>
              {hasWhatsApp
                ? `Sending short email summaries to ${userSettings?.whatsapp_destination}. Multiple emails arriving within 30 seconds are neatly combined together.`
                : "Add your WhatsApp number so Strike can deliver short summaries of important emails to your phone."}
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="secondary-button"
                onClick={() => onNavigate("settings")}
                style={{ padding: "7px 12px", borderRadius: 8, fontSize: "0.8rem", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 5 }}
              >
                <Settings2 size={13} />
                <span>{hasWhatsApp ? "WhatsApp Settings" : "Add WhatsApp Number"}</span>
              </button>
              {hasWhatsApp && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => onNavigate("digests")}
                  style={{ padding: "7px 12px", borderRadius: 8, fontSize: "0.8rem", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 5 }}
                >
                  <FileText size={13} />
                  <span>Send Summary</span>
                </button>
              )}
            </div>
          </div>

          <div className="cli-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: "0.98rem", fontWeight: 700, color: "var(--ink)", display: "inline-flex", alignItems: "center", gap: 7 }}>
                <ShieldCheck size={16} /> Quick Switches
              </h2>
              <button
                type="button"
                onClick={() => onNavigate("settings")}
                style={{ border: 0, background: "transparent", color: "var(--brand-plum)", fontSize: "0.76rem", fontWeight: 650, padding: 0, cursor: "pointer" }}
              >
                All Settings →
              </button>
            </div>

            {(
              [
                {
                  key: "send_whatsapp" as const,
                  label: "WhatsApp Alerts",
                  sub: "Send important email summaries straight to your WhatsApp",
                  value: controls.send_whatsapp,
                },
                {
                  key: "use_ai" as const,
                  label: "Short Email Summaries",
                  sub: "Turn long emails into clear 2–3 line summaries",
                  value: controls.use_ai,
                },
                {
                  key: "filter_unwanted" as const,
                  label: "Skip Spam & Promotions",
                  sub: "Ignore newsletters, ads & promos automatically for free",
                  value: controls.filter_unwanted,
                },
              ]
            ).map((sw) => {
              const needsWhatsApp = !hasWhatsApp && (sw.key === "send_whatsapp" || sw.key === "use_ai");
              const effectiveOn = needsWhatsApp ? false : sw.value;
              return (
                <div
                  key={sw.key}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    padding: "10px 12px",
                    borderRadius: 10,
                    background: "var(--surface-muted)",
                  }}
                >
                  <div>
                    <strong style={{ display: "block", fontSize: "0.85rem", color: "var(--ink)" }}>{sw.label}</strong>
                    <span style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                      {needsWhatsApp ? "Paused until you add your WhatsApp number" : sw.sub}
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={effectiveOn}
                    data-on={String(effectiveOn)}
                    className="cli-switch"
                    onClick={() => {
                      if (needsWhatsApp) {
                        onNavigate("settings");
                        return;
                      }
                      setConfirmToggle({
                        key: sw.key,
                        nextVal: !sw.value,
                        title: `${!sw.value ? "Turn on" : "Turn off"} ${sw.label}?`,
                        description: !sw.value
                          ? `Enable ${sw.label.toLowerCase()} for newly arriving emails?`
                          : `Pause ${sw.label.toLowerCase()}? You can turn it back on anytime.`,
                      });
                    }}
                  >
                    <span className="cli-switch-dot" />
                  </button>
                </div>
              );
            })}

            {/* Direct Home Access: Include To-Do List on WhatsApp */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                padding: "10px 12px",
                borderRadius: 10,
                background: "var(--surface-muted)",
              }}
            >
              <div>
                <strong style={{ display: "flex", alignItems: "center", gap: 5, fontSize: "0.85rem", color: "var(--ink)" }}>
                  <ListChecks size={14} style={{ color: "var(--brand-plum)" }} />
                  <span>Include To-Do List on WhatsApp</span>
                </strong>
                <span style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                  {includeActionItems
                    ? "On — bulleted tasks are attached below your summary"
                    : "Off — keeps WhatsApp messages short (summary only)"}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                disabled={savingActionToggle}
                aria-checked={includeActionItems}
                aria-label="Include To-Do List on WhatsApp"
                data-on={String(includeActionItems)}
                className="cli-switch"
                onClick={() => void toggle_action_items_on_home()}
              >
                <span className="cli-switch-dot" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Upcoming Mini Apps Teaser Banner */}
      <section
        className="cli-card"
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 14,
          background: "var(--priority-surface)",
          borderColor: "var(--priority-line)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background: "var(--forest, #1e2821)",
              color: "#d6f58a",
              display: "grid",
              placeItems: "center",
              flexShrink: 0,
            }}
          >
            <Blocks size={18} />
          </div>
          <div>
            <strong style={{ fontSize: "0.94rem", color: "var(--ink)" }}>
              Strike Mini Apps — Coming Soon
            </strong>
            <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "var(--muted)" }}>
              Bill &amp; Subscription Radar, Travel Tracker, OTP Vault, and Client Follow-Ups are on the way. Pick which ones you want first.
            </p>
          </div>
        </div>
        <button
          type="button"
          className="primary-button"
          onClick={() => onNavigate("mini_apps")}
          style={{ padding: "8px 14px", borderRadius: 9, fontSize: "0.82rem", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6 }}
        >
          <span>Explore Mini Apps</span>
          <ArrowRight size={14} />
        </button>
      </section>

      {/* Mandatory Custom Confirmation Modal */}
      <ConfirmModal
        isOpen={Boolean(confirmToggle)}
        title={confirmToggle?.title || "Confirm change"}
        description={confirmToggle?.description || ""}
        confirmLabel="Confirm"
        cancelLabel="Cancel"
        isLoading={savingSwitch}
        onConfirm={() => void applySwitchChange()}
        onClose={() => setConfirmToggle(null)}
      />
    </div>
  );
}
