/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Summary Digests Tab (Repurposed from processing-tab.tsx)
 *
 * Familiar, plain-English hub where any user can pick a WhatsApp Summary
 * Digest format (Today's Summary, 2-Day Catch-Up, 7-Day Weekly Summary, or
 * Most Important Only), preview how it looks using their real inbox items,
 * send it immediately to WhatsApp, or set an automatic delivery schedule.
 *
 * Zero technical jargon, zero internal delivery-session terminology, zero emojis
 * in UI components (Lucide icons only).
 * ═══════════════════════════════════════════════════════════════════════════ */
"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Calendar,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileText,
  Lock,
  Mail,
  MessageCircle,
  Send,
  Settings2,
  Star,
  Zap,
} from "lucide-react";
import type { EmailMessage, UserSettings } from "../dashboard-shell";
import { decode_html_entities } from "@/shared/email-sanitizer";

type DigestPeriod = "1d" | "2d" | "7d" | "important";
type DigestSchedule = "manual" | "daily" | "every_2d" | "weekly";

type SummaryDigestsTabProps = {
  messages: EmailMessage[];
  userSettings: UserSettings | null;
  onUpdateUserSettings: (updates: Partial<UserSettings>) => void;
  onNavigateSettings: () => void;
};

const DIGEST_TEMPLATES: Array<{
  key: DigestPeriod;
  title: string;
  subtitle: string;
  badge: string;
  hours: number;
  icon: typeof Calendar;
}> = [
  {
    key: "1d",
    title: "Today's Summary",
    subtitle: "All important emails and reminders from the last 24 hours in one short read.",
    badge: "Single-Day",
    hours: 24,
    icon: Clock,
  },
  {
    key: "2d",
    title: "2-Day Catch-Up",
    subtitle: "Great after a busy couple of days — summarizes important updates from the past 48 hours.",
    badge: "2 Days",
    hours: 48,
    icon: Calendar,
  },
  {
    key: "7d",
    title: "7-Day Weekly Summary",
    subtitle: "A clean weekly roundup of key conversations, bills, and pending tasks from the past week.",
    badge: "7 Days",
    hours: 168,
    icon: CalendarDays,
  },
  {
    key: "important",
    title: "Most Important Only",
    subtitle: "Strictly urgent messages, direct personal conversations, and deadlines that need your reply.",
    badge: "Top Priority",
    hours: 72,
    icon: Star,
  },
];

const DIGEST_COOLDOWN_MS = 24 * 60 * 60 * 1000;

const SCHEDULE_OPTIONS: Array<{ key: DigestSchedule; label: string; hint: string }> = [
  { key: "manual", label: "Manual Only", hint: "Send on demand (once per 24 hours)" },
  { key: "daily", label: "Every Day", hint: "Automatic daily summary on WhatsApp" },
  { key: "every_2d", label: "Every 2 Days", hint: "Automatic 2-day catch-up summary" },
  { key: "weekly", label: "Every 7 Days", hint: "Automatic weekly summary" },
];

export function SummaryDigestsTab({
  messages,
  userSettings,
  onUpdateUserSettings,
  onNavigateSettings,
}: SummaryDigestsTabProps) {
  const [selectedPeriod, setSelectedPeriod] = useState<DigestPeriod>(
    userSettings?.digest_default_period || "1d",
  );
  const [schedule, setSchedule] = useState<DigestSchedule>(
    userSettings?.digest_schedule || "manual",
  );
  const [lastSentIso, setLastSentIso] = useState<string | null>(
    userSettings?.last_digest_sent_at || null,
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [sending, setSending] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (userSettings?.last_digest_sent_at !== undefined) {
      setLastSentIso(userSettings.last_digest_sent_at || null);
    }
  }, [userSettings?.last_digest_sent_at]);

  const lastSentMs = lastSentIso ? Date.parse(lastSentIso) : NaN;
  const cooldownRemainingMs = Number.isFinite(lastSentMs)
    ? Math.max(0, lastSentMs + DIGEST_COOLDOWN_MS - nowMs)
    : 0;
  const isDailyLimitReached = cooldownRemainingMs > 0;
  const remHrs = Math.floor(cooldownRemainingMs / 3_600_000);
  const remMins = Math.max(1, Math.ceil((cooldownRemainingMs % 3_600_000) / 60_000));
  const unlockCountdown = remHrs > 0 ? `${remHrs}h ${remMins}m` : `${remMins}m`;

  // Refresh the unlock countdown every 30 seconds while daily limit is active
  useEffect(() => {
    if (!isDailyLimitReached) return;
    const timer = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [isDailyLimitReached]);

  const hasWhatsApp = Boolean(userSettings?.whatsapp_destination);
  const activeTemplate = DIGEST_TEMPLATES.find((t) => t.key === selectedPeriod) || DIGEST_TEMPLATES[0];

  // Build real preview items from the user's actual inbox (zero fake placeholder emails)
  const previewEmails = useMemo(() => {
    const cutoffMs = Date.now() - activeTemplate.hours * 3600 * 1000;
    return messages
      .filter((m) => {
        if (m.processing_status === "DISCARDED") return false;
        if (m.ai_category === "spam" || m.ai_category === "promotional") return false;
        if (m.received_at && Date.parse(m.received_at) < cutoffMs) return false;
        if (selectedPeriod === "important") {
          return m.ai_category === "important" || (m.ai_importance ?? 0) >= 0.7;
        }
        return true;
      })
      .slice(0, 4);
  }, [messages, activeTemplate.hours, selectedPeriod]);

  async function handle_send_digest_now() {
    if (isDailyLimitReached) return;
    if (!hasWhatsApp) {
      setFeedback({
        kind: "err",
        text: "Add your WhatsApp number in Settings first so we can deliver your summary.",
      });
      return;
    }
    setSending(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/whatsapp/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_digest",
          period: selectedPeriod,
          schedule,
        }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        message?: string;
        error?: string;
        last_digest_sent_at?: string;
      };
      if (res.ok && data.success) {
        const stamped = data.last_digest_sent_at || new Date().toISOString();
        setLastSentIso(stamped);
        setNowMs(Date.now());
        onUpdateUserSettings({
          digest_schedule: schedule,
          digest_default_period: selectedPeriod,
          last_digest_sent_at: stamped,
        });
        setFeedback({
          kind: "ok",
          text: data.message || `Sent ${activeTemplate.title} to your WhatsApp!`,
        });
      } else {
        if (res.status === 429 && data.last_digest_sent_at) {
          setLastSentIso(data.last_digest_sent_at);
          setNowMs(Date.now());
          onUpdateUserSettings({ last_digest_sent_at: data.last_digest_sent_at });
        }
        setFeedback({
          kind: "err",
          text: data.error || "Could not send summary right now. Please try again.",
        });
      }
    } catch {
      setFeedback({ kind: "err", text: "Could not send summary right now. Please try again." });
    } finally {
      setSending(false);
    }
  }

  async function handle_save_schedule(nextSchedule: DigestSchedule) {
    setSchedule(nextSchedule);
    setSavingSchedule(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/whatsapp/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_digest_schedule",
          period: selectedPeriod,
          schedule: nextSchedule,
        }),
      });
      const data = (await res.json()) as { success?: boolean; message?: string; error?: string };
      if (res.ok && data.success) {
        onUpdateUserSettings({
          digest_schedule: nextSchedule,
          digest_default_period: selectedPeriod,
        });
        setFeedback({ kind: "ok", text: "Saved your summary schedule preference." });
      }
    } finally {
      setSavingSchedule(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <style>{`
        .dg-split { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 18px; align-items: start; }
        .dg-left { grid-column: span 7; display: flex; flex-direction: column; gap: 16px; min-width: 0; }
        .dg-right { grid-column: span 5; position: sticky; top: 88px; display: flex; flex-direction: column; gap: 16px; min-width: 0; }
        .dg-card { background: var(--surface); border: 1px solid var(--line); border-radius: 14px; padding: 20px; box-shadow: var(--card-shadow); display: flex; flex-direction: column; gap: 14px; }
        .dg-tpl-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
        @media (max-width: 1080px) {
          .dg-left, .dg-right { grid-column: span 12; position: static; }
        }
        @media (max-width: 620px) {
          .dg-tpl-grid { grid-template-columns: 1fr; }
        }
      `}</style>

      {/* Page Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "1.45rem", fontWeight: 750, letterSpacing: "-0.02em", color: "var(--ink)" }}>
            Summary Digests
          </h1>
          <p style={{ margin: "3px 0 0", fontSize: "0.86rem", color: "var(--muted)" }}>
            Pick a 1-day, 2-day, or 7-day summary format to receive one clean overview of your inbox per day on WhatsApp.
          </p>
        </div>

        <button
          type="button"
          className="primary-button"
          disabled={sending || isDailyLimitReached}
          onClick={() => void handle_send_digest_now()}
          style={{
            padding: "9px 18px",
            borderRadius: 9,
            fontSize: "0.85rem",
            fontWeight: 700,
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
            opacity: isDailyLimitReached ? 0.68 : 1,
            cursor: isDailyLimitReached ? "not-allowed" : "pointer",
          }}
        >
          {isDailyLimitReached ? (
            <>
              <Lock size={14} />
              <span>Used Today · Next in {unlockCountdown}</span>
            </>
          ) : (
            <>
              <Send size={15} />
              <span>{sending ? "Sending to WhatsApp…" : `Send ${activeTemplate.title} Now`}</span>
            </>
          )}
        </button>
      </div>

      {isDailyLimitReached && (
        <div
          style={{
            padding: "13px 16px",
            borderRadius: 12,
            border: "1px solid var(--line)",
            background: "var(--surface-muted)",
            display: "flex",
            alignItems: "center",
            gap: 10,
            fontSize: "0.84rem",
            color: "var(--ink)",
          }}
        >
          <Clock size={16} style={{ color: "var(--brand-plum)", flexShrink: 0 }} />
          <div>
            <strong>Daily summary used for today.</strong>{" "}
            <span style={{ color: "var(--muted)" }}>
              Summary template messages are single-use per 24 hours so your WhatsApp stays distraction-free. Your next summary unlocks in{" "}
              <strong style={{ color: "var(--ink)" }}>{unlockCountdown}</strong>.
            </span>
          </div>
        </div>
      )}

      {!hasWhatsApp && (
        <div
          style={{
            padding: "13px 16px",
            borderRadius: 12,
            border: "1px solid var(--priority-line)",
            background: "var(--priority-surface)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: "0.85rem", color: "var(--ink)" }}>
            <MessageCircle size={17} style={{ color: "var(--brand-plum)", flexShrink: 0 }} />
            <span>Add your WhatsApp number in Settings first so Strike can deliver summary digests to your phone.</span>
          </div>
          <button
            type="button"
            className="secondary-button"
            onClick={onNavigateSettings}
            style={{ padding: "7px 13px", borderRadius: 8, fontSize: "0.8rem", fontWeight: 650, display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <Settings2 size={14} /> Add WhatsApp Number
          </button>
        </div>
      )}

      {feedback && (
        <div
          style={{
            padding: "11px 14px",
            borderRadius: 10,
            fontSize: "0.84rem",
            fontWeight: 600,
            display: "flex",
            alignItems: "center",
            gap: 8,
            background: feedback.kind === "ok" ? "var(--priority-surface)" : "rgba(194, 84, 74, 0.12)",
            border: `1px solid ${feedback.kind === "ok" ? "var(--priority-line)" : "rgba(194, 84, 74, 0.35)"}`,
            color: feedback.kind === "ok" ? "var(--ink)" : "#b83b31",
          }}
        >
          {feedback.kind === "ok" ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="dg-split">
        {/* LEFT COLUMN: Summary Template Picker + Auto-Schedule */}
        <div className="dg-left">
          <section className="dg-card">
            <div>
              <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 700, color: "var(--ink)", display: "inline-flex", alignItems: "center", gap: 7 }}>
                <FileText size={16} /> 1. Choose Summary Template
              </h2>
              <p style={{ margin: "3px 0 0", fontSize: "0.8rem", color: "var(--muted)" }}>
                Select how far back you want Strike to summarize your important emails.
              </p>
            </div>

            <div className="dg-tpl-grid">
              {DIGEST_TEMPLATES.map((tpl) => {
                const Icon = tpl.icon;
                const active = selectedPeriod === tpl.key;
                return (
                  <button
                    key={tpl.key}
                    type="button"
                    onClick={() => setSelectedPeriod(tpl.key)}
                    style={{
                      textAlign: "left",
                      padding: "15px 16px",
                      borderRadius: 12,
                      border: active ? "2px solid var(--brand-plum)" : "1px solid var(--line)",
                      background: active ? "var(--priority-surface)" : "var(--surface-muted)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                      cursor: "pointer",
                      transition: "border-color 0.15s ease, background 0.15s ease",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <span
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 9,
                          background: active ? "var(--brand-plum)" : "var(--surface)",
                          color: active ? "var(--brand-plum-text)" : "var(--brand-plum)",
                          display: "grid",
                          placeItems: "center",
                        }}
                      >
                        <Icon size={16} />
                      </span>
                      <span
                        style={{
                          fontSize: "0.7rem",
                          fontWeight: 700,
                          padding: "3px 9px",
                          borderRadius: 999,
                          background: "var(--surface)",
                          color: "var(--brand-plum)",
                          border: "1px solid var(--line)",
                        }}
                      >
                        {tpl.badge}
                      </span>
                    </div>
                    <strong style={{ fontSize: "0.92rem", color: "var(--ink)" }}>{tpl.title}</strong>
                    <span style={{ fontSize: "0.78rem", color: "var(--muted)", lineHeight: 1.45 }}>
                      {tpl.subtitle}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="dg-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 700, color: "var(--ink)", display: "inline-flex", alignItems: "center", gap: 7 }}>
                  <Calendar size={16} /> 2. Automatic Repeat Schedule
                </h2>
                <p style={{ margin: "3px 0 0", fontSize: "0.8rem", color: "var(--muted)" }}>
                  Want this summary sent to your WhatsApp automatically on a regular schedule?
                </p>
              </div>
              {savingSchedule && (
                <span style={{ fontSize: "0.75rem", color: "var(--muted)" }}>Saving…</span>
              )}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10 }}>
              {SCHEDULE_OPTIONS.map((opt) => {
                const active = schedule === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => void handle_save_schedule(opt.key)}
                    style={{
                      textAlign: "left",
                      padding: "12px 14px",
                      borderRadius: 10,
                      border: active ? "2px solid var(--brand-plum)" : "1px solid var(--line)",
                      background: active ? "var(--priority-surface)" : "var(--surface-muted)",
                      cursor: "pointer",
                    }}
                  >
                    <strong style={{ display: "block", fontSize: "0.85rem", color: "var(--ink)" }}>
                      {opt.label}
                    </strong>
                    <span style={{ fontSize: "0.74rem", color: "var(--muted)" }}>{opt.hint}</span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN: Live WhatsApp Digest Preview */}
        <aside className="dg-right" aria-label="WhatsApp digest preview">
          <div className="dg-card" style={{ padding: 0, overflow: "hidden" }}>
            <div
              style={{
                padding: "14px 18px",
                background: "#1e2821",
                color: "#f2f6ec",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: "50%",
                    background: "#d6f58a",
                    color: "#1e2821",
                    display: "grid",
                    placeItems: "center",
                  }}
                >
                  <Zap size={15} />
                </div>
                <div>
                  <strong style={{ display: "block", fontSize: "0.86rem" }}>Strike Alerts</strong>
                  <span style={{ fontSize: "0.72rem", color: "#b4c0a7" }}>WhatsApp Digest Preview</span>
                </div>
              </div>
              <span
                style={{
                  fontSize: "0.7rem",
                  padding: "3px 8px",
                  borderRadius: 999,
                  background: "rgba(214,245,138,0.16)",
                  color: "#d6f58a",
                  fontWeight: 700,
                }}
              >
                {activeTemplate.badge}
              </span>
            </div>

            <div style={{ padding: 18, background: "var(--surface-muted)" }}>
              <div
                style={{
                  background: "var(--surface)",
                  border: "1px solid var(--line)",
                  borderRadius: "4px 14px 14px 14px",
                  overflow: "hidden",
                  boxShadow: "0 4px 14px rgba(0,0,0,0.05)",
                }}
              >
                <div style={{ padding: "14px 16px", fontSize: "0.81rem", lineHeight: 1.5, color: "var(--ink)" }}>
                  <div style={{ fontWeight: 750, marginBottom: 10 }}>
                    {activeTemplate.title} ({previewEmails.length})
                  </div>

                  {previewEmails.length === 0 ? (
                    <div style={{ color: "var(--muted)", padding: "8px 0" }}>
                      <Mail size={15} style={{ verticalAlign: "text-bottom", marginRight: 6 }} />
                      No important emails in this time range right now — your inbox is all caught up.
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      {previewEmails.map((em, idx) => {
                        const senderClean = (em.sender?.raw || "Sender").split("<")[0]?.trim() || "Sender";
                        const shortGist = decode_html_entities(
                          em.summary?.summary_text || em.snippet || "Tap Expand in WhatsApp to read full details.",
                        ).slice(0, 105);
                        return (
                          <div
                            key={em.id}
                            style={{
                              paddingBottom: idx < previewEmails.length - 1 ? 9 : 0,
                              borderBottom: idx < previewEmails.length - 1 ? "1px solid var(--line)" : "none",
                            }}
                          >
                            <div style={{ fontWeight: 700 }}>
                              {idx + 1}. {decode_html_entities(em.subject) || "(No Subject)"}
                            </div>
                            <div style={{ fontSize: "0.75rem", color: "var(--muted)" }}>From: {senderClean}</div>
                            <div style={{ fontSize: "0.78rem", color: "var(--ink)", marginTop: 2 }}>
                              {shortGist}
                              {shortGist.length >= 105 ? "…" : ""}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {previewEmails.length > 0 && (
                  <div
                    style={{
                      padding: "10px 14px",
                      borderTop: "1px solid var(--line)",
                      textAlign: "center",
                      fontSize: "0.79rem",
                      fontWeight: 700,
                      color: "var(--brand-plum)",
                      background: "var(--priority-surface)",
                    }}
                  >
                    Expand Any Email (1-Tap in WhatsApp)
                  </div>
                )}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
