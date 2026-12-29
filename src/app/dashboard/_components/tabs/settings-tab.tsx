/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — WhatsApp & Smart Rules Tab (Clean Automation & Customizability)
 *
 * Replaces the old 1,368-line Settings monolith with a focused 7/5 split:
 *  - Left: WhatsApp phone setup + Test, Master Switches (ConfirmModal),
 *    Summary Style & Priority Sensitivity, Quiet Hours (DND) & Morning
 *    Briefing, VIP Senders, Ignored Words, Custom Plain-English Guidance.
 *  - Right: Live Interactive WhatsApp Alert Preview updating in real time.
 * Zero developer jargon (no "Pipeline", "AI Triage", "OAuth", "Heuristic").
 * ═══════════════════════════════════════════════════════════════════════════ */
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  MessageCircle,
  Moon,
  Plus,
  Send,
  ShieldCheck,
  Sliders,
  Sparkles,
  Star,
  Tag,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { createSupabaseBrowserClient } from "@/database/supabase/browser";
import { saveUserSettings } from "@/database/user-settings";
import type { PipelineControls } from "@/common/pipeline-controls";
import type { UserSettings } from "../dashboard-shell";
import { ConfirmModal } from "../confirm-modal";

const COUNTRY_CODES = [
  { code: "+91", label: "India (+91)" },
  { code: "+1", label: "US / Canada (+1)" },
  { code: "+44", label: "UK (+44)" },
  { code: "+971", label: "UAE (+971)" },
  { code: "+65", label: "Singapore (+65)" },
  { code: "+61", label: "Australia (+61)" },
  { code: "+49", label: "Germany (+49)" },
  { code: "+33", label: "France (+33)" },
  { code: "+81", label: "Japan (+81)" },
  { code: "+966", label: "Saudi Arabia (+966)" },
];

function parse_initial_phone(raw: string | null | undefined): { code: string; number: string } {
  if (!raw) return { code: "+91", number: "" };
  const cleaned = raw.trim();
  const withPlus = cleaned.startsWith("+") ? cleaned : `+${cleaned}`;
  const sorted = [...COUNTRY_CODES].sort((a, b) => b.code.length - a.code.length);
  const matched = sorted.find((c) => withPlus.startsWith(c.code));
  if (matched) {
    return { code: matched.code, number: withPlus.slice(matched.code.length).replace(/\D/g, "") };
  }
  const match = withPlus.match(/^(\+\d{1,4})(\d+)$/);
  if (match) return { code: match[1], number: match[2] };
  return { code: "+91", number: cleaned.replace(/\D/g, "") };
}

type SettingsTabProps = {
  email: string;
  userSettings: UserSettings | null;
  onUpdateUserSettings?: (settings: Partial<UserSettings>) => void;
};

export function SettingsTab({ email, userSettings, onUpdateUserSettings }: SettingsTabProps) {
  const router = useRouter();

  const initialPhone = parse_initial_phone(userSettings?.whatsapp_destination);
  const [countryCode, setCountryCode] = useState(initialPhone.code);
  const [phoneNumber, setPhoneNumber] = useState(initialPhone.number);
  const [savedDestination, setSavedDestination] = useState<string | null>(
    userSettings?.whatsapp_destination ?? null,
  );

  // Plain-English priority preset mapped cleanly to threshold
  const [importanceThreshold, setImportanceThreshold] = useState<number>(
    userSettings?.importance_threshold ?? 0.65,
  );
  const [summaryStyle, setSummaryStyle] = useState<"brief" | "standard" | "detailed">(
    userSettings?.summary_style || "standard",
  );
  // Action items on WhatsApp are OFF by default for shorter summaries; users can opt in here
  const [includeActionItems, setIncludeActionItems] = useState<boolean>(
    userSettings?.include_action_items === true,
  );
  const [quietEnabled, setQuietEnabled] = useState<boolean>(
    userSettings?.quiet_hours?.enabled === true,
  );
  const [quietStart, setQuietStart] = useState<string>(userSettings?.quiet_hours?.start || "22:00");
  const [quietEnd, setQuietEnd] = useState<string>(userSettings?.quiet_hours?.end || "08:00");
  const [briefingTime, setBriefingTime] = useState<string>(
    userSettings?.quiet_hours?.briefing_time || "08:00",
  );

  // VIP & Ignore rules
  const [customInstructions, setCustomInstructions] = useState(
    userSettings?.custom_priority_rules?.instructions ?? "",
  );
  const [vipSenders, setVipSenders] = useState<string[]>(
    userSettings?.custom_priority_rules?.vipSenders ?? [],
  );
  const [ignoreKeywords, setIgnoreKeywords] = useState<string[]>(
    userSettings?.custom_priority_rules?.ignoreKeywords ?? [],
  );
  const [vipInput, setVipInput] = useState("");
  const [ignoreInput, setIgnoreInput] = useState("");

  // Operation feedback
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [testingWa, setTestingWa] = useState(false);
  const [disconnectingWa, setDisconnectingWa] = useState(false);
  const [disconnectModalOpen, setDisconnectModalOpen] = useState(false);

  const [switchConfirm, setSwitchConfirm] = useState<{
    key: "use_ai" | "send_whatsapp" | "filter_unwanted";
    nextVal: boolean;
    title: string;
    description: string;
  } | null>(null);
  const [switchSaving, setSwitchSaving] = useState(false);

  useEffect(() => {
    if (!userSettings) return;
    setSavedDestination(userSettings.whatsapp_destination ?? null);
    if (userSettings.custom_priority_rules) {
      setVipSenders(userSettings.custom_priority_rules.vipSenders ?? []);
      setIgnoreKeywords(userSettings.custom_priority_rules.ignoreKeywords ?? []);
      setCustomInstructions(userSettings.custom_priority_rules.instructions ?? "");
    }
  }, [userSettings]);

  const controls: PipelineControls = userSettings?.pipeline || {
    receive_emails: true,
    filter_unwanted: true,
    use_ai: true,
    send_whatsapp: true,
  };

  const fullPhone = phoneNumber.trim() ? `${countryCode}${phoneNumber.trim().replace(/\D/g, "")}` : "";

  function addVip() {
    const val = vipInput.trim().toLowerCase().replace(/^@/, "");
    if (!val || vipSenders.includes(val)) {
      setVipInput("");
      return;
    }
    setVipSenders((prev) => [...prev, val]);
    setVipInput("");
  }

  function addIgnore() {
    const val = ignoreInput.trim().toLowerCase();
    if (!val || ignoreKeywords.includes(val)) {
      setIgnoreInput("");
      return;
    }
    setIgnoreKeywords((prev) => [...prev, val]);
    setIgnoreInput("");
  }

  async function applyMasterSwitch() {
    if (!switchConfirm) return;
    setSwitchSaving(true);
    const nextPipeline: PipelineControls = { ...controls, [switchConfirm.key]: switchConfirm.nextVal };
    try {
      const res = await fetch("/api/settings/pipeline", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nextPipeline),
      });
      if (res.ok) {
        onUpdateUserSettings?.({ pipeline: nextPipeline });
        setFeedback({ kind: "ok", text: "Updated your smart control switch." });
      } else {
        setFeedback({ kind: "err", text: "Could not update switch right now." });
      }
    } finally {
      setSwitchSaving(false);
      setSwitchConfirm(null);
    }
  }

  async function handleSaveAll() {
    setSaving(true);
    setFeedback(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Please sign in again.");

      const nextRules = {
        instructions: customInstructions.trim(),
        vipSenders,
        ignoreKeywords,
      };
      const nextQuiet = {
        enabled: quietEnabled,
        start: quietStart,
        end: quietEnd,
        briefing_time: briefingTime,
      };

      const { error } = await saveUserSettings(supabase, {
        user_id: user.id,
        whatsapp_destination: fullPhone || null,
        importance_threshold: importanceThreshold,
        custom_priority_rules: nextRules,
        notification_preferences: {
          notify_on_important: true,
          summary_style: summaryStyle,
          include_action_items: includeActionItems,
          include_gmail_labels: false,
          quiet_hours: nextQuiet,
        },
        updated_at: new Date().toISOString(),
      });

      if (error) throw error;

      const isNewlyConnectedNumber = Boolean(fullPhone && fullPhone !== savedDestination);
      setSavedDestination(fullPhone || null);
      onUpdateUserSettings?.({
        whatsapp_destination: fullPhone || null,
        importance_threshold: importanceThreshold,
        custom_priority_rules: nextRules,
        summary_style: summaryStyle,
        include_action_items: includeActionItems,
        include_gmail_labels: false,
        quiet_hours: nextQuiet,
      });

      // Automatically send the celebratory WhatsApp welcome confirmation when a new mobile number is connected
      if (isNewlyConnectedNumber) {
        void fetch("/api/whatsapp/test", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ destinationPhone: fullPhone }),
        }).catch(() => {});
      }

      setFeedback({
        kind: "ok",
        text: isNewlyConnectedNumber
          ? `Connected ${fullPhone} — check your WhatsApp for your welcome confirmation!`
          : "Saved your WhatsApp & Smart Rule preferences.",
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Could not save preferences.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleTestWhatsApp() {
    if (!fullPhone) {
      setFeedback({ kind: "err", text: "Enter your WhatsApp phone number first." });
      return;
    }
    setTestingWa(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/whatsapp/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ destinationPhone: fullPhone }),
      });
      const data = (await res.json()) as { success?: boolean; error?: string };
      if (res.ok && data.success) {
        setSavedDestination(fullPhone);
        onUpdateUserSettings?.({ whatsapp_destination: fullPhone });
        setFeedback({ kind: "ok", text: `Test alert sent to ${fullPhone}! Check your WhatsApp.` });
      } else {
        setFeedback({ kind: "err", text: data.error || "Could not send test alert. Make sure you've messaged Strike on WhatsApp recently." });
      }
    } finally {
      setTestingWa(false);
    }
  }

  async function handleDisconnectWhatsApp() {
    setDisconnectingWa(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        await saveUserSettings(supabase, {
          user_id: user.id,
          whatsapp_destination: null,
          updated_at: new Date().toISOString(),
        });
      }
      setSavedDestination(null);
      setPhoneNumber("");
      onUpdateUserSettings?.({ whatsapp_destination: null });
      setFeedback({ kind: "ok", text: "Disconnected your WhatsApp number." });
      router.refresh();
    } finally {
      setDisconnectingWa(false);
      setDisconnectModalOpen(false);
    }
  }

  const previewSummary =
    summaryStyle === "brief"
      ? "Client confirmed the Q3 design scope and requested the final invoice by Friday 5 PM."
      : summaryStyle === "detailed"
        ? "Aarav Mehta from Horizon Studio approved the revised Q3 deliverables and asked for the final GST invoice before Friday at 5:00 PM so finance can clear payment in this week's batch."
        : "Horizon Studio approved the Q3 scope and requested the final invoice by Friday 5 PM to process payment this week.";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <style>{`
        .wr-split { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 18px; align-items: start; }
        .wr-left { grid-column: span 7; display: flex; flex-direction: column; gap: 16px; min-width: 0; }
        .wr-right { grid-column: span 5; position: sticky; top: 88px; display: flex; flex-direction: column; gap: 16px; min-width: 0; }
        .wr-card { background: var(--surface); border: 1px solid var(--line); border-radius: 14px; padding: 20px; box-shadow: var(--card-shadow); display: flex; flex-direction: column; gap: 14px; }
        .wr-input, .wr-select, .wr-textarea {
          width: 100%; padding: 9px 12px; border-radius: 9px; border: 1px solid var(--field-border);
          background: var(--field); color: var(--ink); font-size: 0.86rem; font-family: inherit;
        }
        .wr-pill-btn {
          flex: 1; padding: 8px 10px; border-radius: 9px; border: 1px solid var(--line);
          background: var(--surface-muted); color: var(--ink); font-size: 0.8rem; font-weight: 600; cursor: pointer; text-align: center;
        }
        .wr-pill-btn[data-active="true"] {
          background: var(--brand-plum); color: var(--brand-plum-text); border-color: var(--brand-plum);
        }
        .wr-switch { position: relative; width: 42px; height: 24px; border-radius: 999px; border: 0; background: var(--line); transition: background 0.16s ease; flex-shrink: 0; padding: 0; cursor: pointer; }
        .wr-switch[data-on="true"] { background: var(--brand-plum); }
        .wr-switch-dot { position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #ffffff; transition: transform 0.16s ease; box-shadow: 0 1px 3px rgba(0,0,0,0.2); }
        .wr-switch[data-on="true"] .wr-switch-dot { transform: translateX(18px); }
        .wr-tag { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; background: var(--surface-pill); color: var(--brand-plum); font-size: 0.78rem; font-weight: 650; }
        @media (max-width: 1080px) {
          .wr-left, .wr-right { grid-column: span 12; position: static; }
        }
      `}</style>

      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "1.45rem", fontWeight: 750, letterSpacing: "-0.02em", color: "var(--ink)" }}>
            Settings
          </h1>
          <p style={{ margin: "3px 0 0", fontSize: "0.86rem", color: "var(--muted)" }}>
            Manage your WhatsApp number, message format, quiet hours, and important contacts in one familiar place.
          </p>
        </div>
        <button
          type="button"
          className="primary-button"
          disabled={saving}
          onClick={() => void handleSaveAll()}
          style={{ padding: "9px 18px", borderRadius: 9, fontSize: "0.85rem", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 7 }}
        >
          <CheckCircle2 size={15} />
          <span>{saving ? "Saving…" : "Save Preferences"}</span>
        </button>
      </div>

      {feedback && (
        <div
          style={{
            padding: "11px 14px",
            borderRadius: 10,
            fontSize: "0.84rem",
            fontWeight: 600,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: feedback.kind === "ok" ? "var(--priority-surface)" : "rgba(194, 84, 74, 0.12)",
            border: `1px solid ${feedback.kind === "ok" ? "var(--priority-line)" : "rgba(194, 84, 74, 0.35)"}`,
            color: feedback.kind === "ok" ? "var(--ink)" : "#b83b31",
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            {feedback.kind === "ok" ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)} style={{ background: "transparent", border: 0, color: "inherit" }}>
            <X size={14} />
          </button>
        </div>
      )}

      <div className="wr-split">
        {/* LEFT COLUMN: Controls & Rules */}
        <div className="wr-left">
          {/* 1. WhatsApp Delivery Setup */}
          <section className="wr-card" data-tour="whatsapp-number">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <div>
                <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 700, color: "var(--ink)", display: "inline-flex", alignItems: "center", gap: 7 }}>
                  <MessageCircle size={16} /> WhatsApp Number
                </h2>
                <p style={{ margin: "3px 0 0", fontSize: "0.8rem", color: "var(--muted)" }}>
                  Where Strike sends your instant email summaries
                </p>
              </div>
              <span
                style={{
                  fontSize: "0.72rem",
                  fontWeight: 700,
                  padding: "3px 10px",
                  borderRadius: 999,
                  background: savedDestination ? "var(--tint-rose-bg)" : "var(--tint-peach-bg)",
                  color: savedDestination ? "var(--success)" : "var(--warning)",
                }}
              >
                {savedDestination ? "Connected" : "Not Connected"}
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "155px 1fr", gap: 10 }}>
              <select className="wr-select" value={countryCode} onChange={(e) => setCountryCode(e.target.value)} aria-label="Country code">
                {COUNTRY_CODES.map((c) => (
                  <option key={c.code} value={c.code}>{c.label}</option>
                ))}
              </select>
              <input
                type="tel"
                className="wr-input"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value.replace(/\D/g, ""))}
                placeholder="9876543210"
              />
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="secondary-button"
                disabled={testingWa || !phoneNumber.trim()}
                onClick={() => void handleTestWhatsApp()}
                style={{ padding: "8px 13px", borderRadius: 8, fontSize: "0.8rem", fontWeight: 650, display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                <Send size={13} />
                <span>{testingWa ? "Sending test…" : "Send Test WhatsApp"}</span>
              </button>
              {savedDestination && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setDisconnectModalOpen(true)}
                  style={{ padding: "8px 13px", borderRadius: 8, fontSize: "0.8rem", fontWeight: 650, color: "#b83b31", display: "inline-flex", alignItems: "center", gap: 6 }}
                >
                  <Trash2 size={13} /> Disconnect
                </button>
              )}
            </div>
          </section>

          {/* 2. Main Switches */}
          <section className="wr-card">
            <div>
              <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 700, color: "var(--ink)", display: "inline-flex", alignItems: "center", gap: 7 }}>
                <ShieldCheck size={16} /> Main Switches
              </h2>
              <p style={{ margin: "3px 0 0", fontSize: "0.8rem", color: "var(--muted)" }}>
                Turn any feature on or off anytime — changes apply immediately to new emails.
              </p>
            </div>

            {(
              [
                {
                  key: "send_whatsapp" as const,
                  label: "WhatsApp Alerts",
                  sub: "Send important email summaries straight to your WhatsApp chat.",
                  val: controls.send_whatsapp,
                },
                {
                  key: "use_ai" as const,
                  label: "Short Email Summaries",
                  sub: "Turn long emails into clear, easy-to-read summaries automatically.",
                  val: controls.use_ai,
                },
                {
                  key: "filter_unwanted" as const,
                  label: "Skip Spam & Promotions",
                  sub: "Ignore marketing newsletters, ads, and junk mail for free so they never count toward your limit.",
                  val: controls.filter_unwanted,
                },
              ]
            ).map((item) => {
              const needsWhatsApp = !savedDestination && (item.key === "send_whatsapp" || item.key === "use_ai");
              const effectiveOn = needsWhatsApp ? false : item.val;
              return (
                <div
                  key={item.key}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    padding: "12px 14px",
                    borderRadius: 10,
                    background: "var(--surface-muted)",
                  }}
                >
                  <div>
                    <strong style={{ display: "block", fontSize: "0.86rem", color: "var(--ink)" }}>{item.label}</strong>
                    <span style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                      {needsWhatsApp
                        ? "Add and save your WhatsApp number above first — summaries start once WhatsApp is linked"
                        : item.sub}
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={effectiveOn}
                    data-on={String(effectiveOn)}
                    className="wr-switch"
                    onClick={() => {
                      if (needsWhatsApp) {
                        setFeedback({
                          kind: "err",
                          text: "Add and save your WhatsApp number above first to activate Short Email Summaries.",
                        });
                        return;
                      }
                      setSwitchConfirm({
                        key: item.key,
                        nextVal: !item.val,
                        title: `${!item.val ? "Turn on" : "Turn off"} ${item.label}?`,
                        description: !item.val
                          ? `Enable ${item.label.toLowerCase()} for incoming emails?`
                          : `Pause ${item.label.toLowerCase()}? Your existing synced emails will stay untouched.`,
                      });
                    }}
                  >
                    <span className="wr-switch-dot" />
                  </button>
                </div>
              );
            })}
          </section>

          {/* 3. WhatsApp Message Format */}
          <section className="wr-card">
            <div>
              <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 700, color: "var(--ink)", display: "inline-flex", alignItems: "center", gap: 7 }}>
                <Sliders size={16} /> WhatsApp Message Format
              </h2>
              <p style={{ margin: "3px 0 0", fontSize: "0.8rem", color: "var(--muted)" }}>
                Choose how short your summaries are, whether to attach a to-do list, and which emails notify you.
              </p>
            </div>

            <div>
              <div style={{ fontSize: "0.8rem", fontWeight: 650, color: "var(--ink)", marginBottom: 7 }}>Summary Length</div>
              <div style={{ display: "flex", gap: 8 }}>
                {(
                  [
                    ["brief", "Short (1 line)"],
                    ["standard", "Normal (2–3 lines)"],
                    ["detailed", "Detailed"],
                  ] as const
                ).map(([k, lbl]) => (
                  <button key={k} type="button" className="wr-pill-btn" data-active={String(summaryStyle === k)} onClick={() => setSummaryStyle(k)}>
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div style={{ fontSize: "0.8rem", fontWeight: 650, color: "var(--ink)", marginBottom: 7 }}>Which Emails Reach WhatsApp</div>
              <div style={{ display: "flex", gap: 8 }}>
                {(
                  [
                    [0.45, "All Except Junk"],
                    [0.65, "Important (Default)"],
                    [0.82, "Urgent Only"],
                  ] as Array<[number, string]>
                ).map(([val, lbl]) => {
                  const active = Math.abs(importanceThreshold - val) < 0.09;
                  return (
                    <button key={lbl} type="button" className="wr-pill-btn" data-active={String(active)} onClick={() => setImportanceThreshold(val)}>
                      {lbl}
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                padding: "12px 14px",
                borderRadius: 10,
                background: "var(--surface-muted)",
              }}
            >
              <div>
                <strong style={{ display: "block", fontSize: "0.86rem", color: "var(--ink)" }}>
                  Include To-Do List on WhatsApp
                </strong>
                <span style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                  Off by default to keep messages short. Turn on to attach a bulleted task list below the summary (long emails also include an Expand button in WhatsApp).
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={includeActionItems}
                aria-label="Include To-Do List on WhatsApp"
                data-on={String(includeActionItems)}
                className="wr-switch"
                onClick={() => setIncludeActionItems((prev) => !prev)}
              >
                <span className="wr-switch-dot" />
              </button>
            </div>
          </section>

          {/* 4. Quiet Hours (DND) & Morning Briefing */}
          <section className="wr-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 700, color: "var(--ink)", display: "inline-flex", alignItems: "center", gap: 7 }}>
                  <Moon size={16} /> Quiet Hours &amp; Morning Briefing
                </h2>
                <p style={{ margin: "3px 0 0", fontSize: "0.8rem", color: "var(--muted)" }}>
                  Hold non-urgent WhatsApp alerts overnight and receive a morning catch-up.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={quietEnabled}
                data-on={String(quietEnabled)}
                className="wr-switch"
                onClick={() => setQuietEnabled((v) => !v)}
              >
                <span className="wr-switch-dot" />
              </button>
            </div>

            {quietEnabled && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10 }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.76rem", fontWeight: 650, color: "var(--muted)", marginBottom: 4 }}>Quiet Starts</label>
                  <input type="time" className="wr-input" value={quietStart} onChange={(e) => setQuietStart(e.target.value)} />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "0.76rem", fontWeight: 650, color: "var(--muted)", marginBottom: 4 }}>Quiet Ends</label>
                  <input type="time" className="wr-input" value={quietEnd} onChange={(e) => setQuietEnd(e.target.value)} />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "0.76rem", fontWeight: 650, color: "var(--muted)", marginBottom: 4 }}>Morning Briefing</label>
                  <input type="time" className="wr-input" value={briefingTime} onChange={(e) => setBriefingTime(e.target.value)} />
                </div>
              </div>
            )}
          </section>

          {/* 5. Important Contacts & Blocked Words */}
          <section className="wr-card">
            <div>
              <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 700, color: "var(--ink)", display: "inline-flex", alignItems: "center", gap: 7 }}>
                <Sparkles size={16} /> Important Contacts &amp; Blocked Words
              </h2>
              <p style={{ margin: "3px 0 0", fontSize: "0.8rem", color: "var(--muted)" }}>
                Choose contacts whose emails should always notify you and words to always ignore.
              </p>
            </div>

            {/* VIP Senders */}
            <div>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.82rem", fontWeight: 650, marginBottom: 6 }}>
                <Star size={13} /> Important Senders (VIP)
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  className="wr-input"
                  value={vipInput}
                  onChange={(e) => setVipInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addVip(); } }}
                  placeholder="boss@company.com or clientdomain.com"
                />
                <button type="button" className="secondary-button" onClick={addVip} style={{ padding: "0 14px", borderRadius: 9, flexShrink: 0 }}>
                  <Plus size={15} />
                </button>
              </div>
              {vipSenders.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                  {vipSenders.map((v) => (
                    <span key={v} className="wr-tag">
                      {v}
                      <button type="button" onClick={() => setVipSenders((prev) => prev.filter((x) => x !== v))} style={{ border: 0, background: "transparent", color: "inherit", padding: 0 }}>
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Ignored Words */}
            <div>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.82rem", fontWeight: 650, marginBottom: 6 }}>
                <Tag size={13} /> Ignored Senders or Words
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  className="wr-input"
                  value={ignoreInput}
                  onChange={(e) => setIgnoreInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addIgnore(); } }}
                  placeholder="newsletter, webinar, digest"
                />
                <button type="button" className="secondary-button" onClick={addIgnore} style={{ padding: "0 14px", borderRadius: 9, flexShrink: 0 }}>
                  <Plus size={15} />
                </button>
              </div>
              {ignoreKeywords.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                  {ignoreKeywords.map((k) => (
                    <span key={k} className="wr-tag" style={{ background: "var(--surface-muted)", color: "var(--ink)" }}>
                      {k}
                      <button type="button" onClick={() => setIgnoreKeywords((prev) => prev.filter((x) => x !== k))} style={{ border: 0, background: "transparent", color: "inherit", padding: 0 }}>
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Custom Plain-English Instructions */}
            <div>
              <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 650, marginBottom: 6 }}>
                Personal Priority Note (Optional)
              </label>
              <textarea
                className="wr-textarea"
                rows={3}
                value={customInstructions}
                onChange={(e) => setCustomInstructions(e.target.value)}
                placeholder="Example: Always notify me about client invoices, bank transfers, and interview invites. Ignore job newsletters."
              />
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN: Live Interactive WhatsApp Alert Preview */}
        <aside className="wr-right" aria-label="Live WhatsApp alert preview">
          <div className="wr-card" style={{ padding: 0, overflow: "hidden" }}>
            <div style={{ padding: "14px 18px", background: "#1e2821", color: "#f2f6ec", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ width: 32, height: 32, borderRadius: "50%", background: "#d6f58a", color: "#1e2821", display: "grid", placeItems: "center", fontWeight: 800 }}>
                  <Zap size={15} />
                </div>
                <div>
                  <strong style={{ display: "block", fontSize: "0.86rem" }}>Strike Alerts</strong>
                  <span style={{ fontSize: "0.72rem", color: "#b4c0a7" }}>Live WhatsApp Preview</span>
                </div>
              </div>
              <span style={{ fontSize: "0.7rem", padding: "3px 8px", borderRadius: 999, background: "rgba(214,245,138,0.16)", color: "#d6f58a", fontWeight: 700 }}>
                {includeActionItems ? `${summaryStyle} · +to-dos` : `${summaryStyle} · summary only`}
              </span>
            </div>

            <div style={{ padding: 18, background: "var(--surface-muted)" }}>
              <div
                style={{
                  background: "var(--surface)",
                  border: "1px solid var(--line)",
                  borderRadius: "4px 14px 14px 14px",
                  padding: "14px 16px",
                  fontSize: "0.82rem",
                  lineHeight: 1.55,
                  color: "var(--ink)",
                  boxShadow: "0 4px 14px rgba(0,0,0,0.05)",
                }}
              >
                <div style={{ fontWeight: 750, marginBottom: 8 }}>New Email Summary</div>
                <div><strong>From:</strong> Aarav Mehta</div>
                <div><strong>Inbox:</strong> {email || "you@gmail.com"}</div>
                <div><strong>Received:</strong> 24 Dec 2026, 4:24 pm IST</div>
                <div><strong>Subject:</strong> Q3 Design Approval &amp; Invoice Request</div>
                <div style={{ marginTop: 10 }}>
                  <strong>Summary:</strong>
                  <div style={{ marginTop: 2, color: "var(--muted)" }}>{previewSummary}</div>
                </div>
                {includeActionItems && (
                  <div style={{ marginTop: 10 }}>
                    <strong>Action Items:</strong>
                    <div style={{ marginTop: 2 }}>• Send final GST invoice <em>(Due: Friday 5 PM)</em></div>
                  </div>
                )}
                <div style={{ marginTop: 10, fontSize: "0.75rem", color: "var(--brand-plum)", wordBreak: "break-all" }}>
                  Open in Gmail: mail.google.com/mail/u/0/#all/…
                </div>
                <div style={{ marginTop: 6, fontSize: "0.72rem", color: "var(--muted)", textAlign: "right" }}>
                  4:25 PM ✓✓
                </div>
              </div>

              {quietEnabled && (
                <div style={{ marginTop: 12, padding: "9px 12px", borderRadius: 9, background: "var(--surface)", border: "1px solid var(--line)", fontSize: "0.76rem", color: "var(--muted)", display: "flex", alignItems: "center", gap: 7 }}>
                  <Clock size={13} />
                  <span>
                    Quiet Hours active <strong>{quietStart} – {quietEnd}</strong> · Morning briefing at <strong>{briefingTime}</strong>
                  </span>
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Confirm Switch Modal */}
      <ConfirmModal
        isOpen={Boolean(switchConfirm)}
        title={switchConfirm?.title || "Confirm change"}
        description={switchConfirm?.description || ""}
        confirmLabel="Confirm"
        cancelLabel="Cancel"
        isLoading={switchSaving}
        onConfirm={() => void applyMasterSwitch()}
        onClose={() => setSwitchConfirm(null)}
      />

      {/* Confirm Disconnect WhatsApp Modal */}
      <ConfirmModal
        isOpen={disconnectModalOpen}
        title="Disconnect WhatsApp number?"
        description={`Stop sending email alerts to ${savedDestination}? You can reconnect a number anytime.`}
        confirmLabel="Disconnect"
        cancelLabel="Cancel"
        isDestructive={true}
        isLoading={disconnectingWa}
        onConfirm={() => void handleDisconnectWhatsApp()}
        onClose={() => setDisconnectModalOpen(false)}
      />
    </div>
  );
}
