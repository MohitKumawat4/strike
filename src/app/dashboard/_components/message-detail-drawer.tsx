"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  X,
  Mail,
  Sparkles,
  CheckCircle2,
  User,
  Calendar,
  FileText,
  ArrowUpRight,
  Star,
  Ban,
} from "lucide-react";

import type { ConnectedAccount, EmailMessage, UserSettings } from "./dashboard-shell";
import { ConfirmModal } from "./confirm-modal";
import {
  decode_html_entities,
  extract_readable_email_body,
} from "@/shared/email-sanitizer";
import {
  build_webmail_open_url,
  extract_sender_email,
  format_mailbox_display_name,
  get_category_label,
  match_sender_priority_rules,
} from "@/shared/labels";

type MessageDetailDrawerProps = {
  message: EmailMessage | null;
  accounts: ConnectedAccount[];
  userSettings?: UserSettings | null;
  onUpdateUserSettings?: (updates: Partial<UserSettings>) => void;
  onClose: () => void;
};

type DrawerRuleAction = {
  kind: "add_vip" | "remove_vip" | "add_ignore" | "remove_ignore";
  value: string;
  matchedEntry?: string | null;
};

function normalize_entry(entry: string): string {
  return entry.trim().toLowerCase().replace(/^<|>$/g, "");
}

export function MessageDetailDrawer({
  message,
  accounts,
  userSettings = null,
  onUpdateUserSettings,
  onClose,
}: MessageDetailDrawerProps) {
  const router = useRouter();
  const [ruleSaving, setRuleSaving] = useState(false);
  const [ruleFeedback, setRuleFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [pendingRule, setPendingRule] = useState<DrawerRuleAction | null>(null);
  const [localRules, setLocalRules] = useState<{
    instructions: string;
    vipSenders: string[];
    ignoreKeywords: string[];
  }>({
    instructions: userSettings?.custom_priority_rules?.instructions || "",
    vipSenders: userSettings?.custom_priority_rules?.vipSenders || [],
    ignoreKeywords: userSettings?.custom_priority_rules?.ignoreKeywords || [],
  });

  useEffect(() => {
    setLocalRules({
      instructions: userSettings?.custom_priority_rules?.instructions || "",
      vipSenders: userSettings?.custom_priority_rules?.vipSenders || [],
      ignoreKeywords: userSettings?.custom_priority_rules?.ignoreKeywords || [],
    });
  }, [userSettings?.custom_priority_rules]);

  useEffect(() => {
    setRuleFeedback(null);
  }, [message?.id]);

  // Close on Escape key press
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !pendingRule) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, pendingRule]);

  async function applyDrawerSenderRule() {
    if (!pendingRule) return;
    setRuleSaving(true);
    setRuleFeedback(null);
    try {
      const targetNorm = normalize_entry(pendingRule.value);
      const matchedNorm = pendingRule.matchedEntry ? normalize_entry(pendingRule.matchedEntry) : "";

      let nextVip = [...localRules.vipSenders];
      let nextIgnore = [...localRules.ignoreKeywords];

      if (pendingRule.kind === "add_vip") {
        if (!nextVip.some((e) => normalize_entry(e) === targetNorm)) {
          nextVip.push(targetNorm);
        }
        nextIgnore = nextIgnore.filter((e) => {
          const n = normalize_entry(e);
          return n !== targetNorm && (!matchedNorm || n !== matchedNorm);
        });
      } else if (pendingRule.kind === "remove_vip") {
        nextVip = nextVip.filter((e) => {
          const n = normalize_entry(e);
          return n !== targetNorm && (!matchedNorm || n !== matchedNorm);
        });
      } else if (pendingRule.kind === "add_ignore") {
        if (!nextIgnore.some((e) => normalize_entry(e) === targetNorm)) {
          nextIgnore.push(targetNorm);
        }
        nextVip = nextVip.filter((e) => {
          const n = normalize_entry(e);
          return n !== targetNorm && (!matchedNorm || n !== matchedNorm);
        });
      } else if (pendingRule.kind === "remove_ignore") {
        nextIgnore = nextIgnore.filter((e) => {
          const n = normalize_entry(e);
          return n !== targetNorm && (!matchedNorm || n !== matchedNorm);
        });
      }

      const nextRules = {
        instructions: localRules.instructions || "",
        vipSenders: nextVip,
        ignoreKeywords: nextIgnore,
      };

      const res = await fetch("/api/settings/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ custom_priority_rules: nextRules }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        error?: string;
        custom_priority_rules?: {
          instructions: string;
          vipSenders: string[];
          ignoreKeywords: string[];
        };
      };

      if (!res.ok || !data.success) {
        setRuleFeedback({
          kind: "err",
          text: data.error || "Could not update sender rule. Please try again.",
        });
        return;
      }

      const savedRules = data.custom_priority_rules || nextRules;
      setLocalRules(savedRules);
      onUpdateUserSettings?.({ custom_priority_rules: savedRules });
      router.refresh();

      const feedbackText =
        pendingRule.kind === "add_vip"
          ? `"${pendingRule.value}" is now marked as a VIP Sender.`
          : pendingRule.kind === "remove_vip"
            ? `Removed "${pendingRule.value}" from your VIP Senders list.`
            : pendingRule.kind === "add_ignore"
              ? `"${pendingRule.value}" is now ignored.`
              : `Removed "${pendingRule.value}" from your Ignored list.`;

      setRuleFeedback({ kind: "ok", text: feedbackText });
    } catch {
      setRuleFeedback({
        kind: "err",
        text: "Network error while saving sender rule. Please try again.",
      });
    } finally {
      setRuleSaving(false);
      setPendingRule(null);
    }
  }

  const cleanSubject = useMemo(() => {
    return decode_html_entities(message?.subject) || "(No Subject)";
  }, [message?.subject]);

  const cleanSender = useMemo(() => {
    return decode_html_entities(message?.sender?.raw) || "Unknown Sender";
  }, [message?.sender?.raw]);

  const cleanExecutiveSummary = useMemo(() => {
    return decode_html_entities(message?.summary?.summary_text)
      .replace(/^(Executive\s+summary|Summary|Brief):\s*/i, "")
      .trim();
  }, [message?.summary?.summary_text]);

  const cleanFormattedBody = useMemo(() => {
    if (!message) return "(No content available)";
    return (
      extract_readable_email_body({
        body_text: message.body_text,
        body_html: message.body_html,
        snippet: message.snippet,
      }) || "(No content available)"
    );
  }, [message]);

  if (!message) return null;

  const connectedAccount = accounts.find((a) => a.id === message.account_id);
  const senderDisplay = cleanSender;
  const receivedFormatted = message.received_at
    ? new Date(message.received_at).toLocaleString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Unknown Date";

  const importanceScore = typeof message.ai_importance === "number"
    ? Math.round(message.ai_importance * 100)
    : null;

  const category = message.ai_category || "uncategorized";
  const senderRule = match_sender_priority_rules({
    sender_raw: message.sender?.raw,
    vip_senders: localRules.vipSenders,
    ignore_keywords: localRules.ignoreKeywords,
  });
  const senderEmail = senderRule.sender_email || extract_sender_email(message.sender?.raw);

  return (
    <div className="drawer-overlay" onClick={onClose} aria-modal="true" role="dialog">
      <div
        className="drawer-panel"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Drag Handle */}
        <div className="md:hidden w-full flex justify-center pt-2 pb-1">
          <div className="w-10 h-1 rounded-full bg-[var(--line)]" />
        </div>

        {/* Drawer Header */}
        <div className="drawer-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px" }}>
          <div className="drawer-header-left" style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="drawer-eyebrow">EMAIL DETAILS</span>
              {senderRule.is_vip && (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: "0.66rem",
                    fontWeight: 750,
                    letterSpacing: "0.05em",
                    textTransform: "uppercase",
                    padding: "2px 8px",
                    borderRadius: 999,
                    background: "var(--brand-plum)",
                    color: "var(--brand-plum-text)",
                  }}
                >
                  <Star size={10} fill="currentColor" /> VIP Sender
                </span>
              )}
              {senderRule.is_ignored_sender && (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: "0.66rem",
                    fontWeight: 750,
                    letterSpacing: "0.05em",
                    textTransform: "uppercase",
                    padding: "2px 8px",
                    borderRadius: 999,
                    background: "rgba(184, 59, 49, 0.14)",
                    color: "#b83b31",
                  }}
                >
                  <Ban size={10} /> Ignored Sender
                </span>
              )}
            </div>
            <h2>{cleanSubject}</h2>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
            {(() => {
              const openTarget = build_webmail_open_url({
                providerMessageId: message.provider_message_id,
                threadId: message.thread_id,
                mailboxEmail: connectedAccount?.email_address,
                provider: connectedAccount?.provider,
                grantedScopes: connectedAccount?.granted_scopes,
                subject: message.subject,
              });
              if (!openTarget) return null;
              return (
                <a
                  href={openTarget.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="primary-button"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    fontSize: "12px",
                    fontWeight: 600,
                    height: "32px",
                    padding: "0 12px",
                    borderRadius: "8px",
                    textDecoration: "none",
                  }}
                >
                  <Mail size={13} />
                  <span>{openTarget.label}</span>
                  <ArrowUpRight size={13} />
                </a>
              );
            })()}
            <button
              aria-label="Close drawer"
              className="icon-button drawer-close-btn"
              onClick={onClose}
              type="button"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Drawer Scrollable Body */}
        <div className="drawer-body">
          {/* Metadata Row */}
          <div className="drawer-meta-card">
            <div className="drawer-meta-item">
              <User size={15} className="drawer-meta-icon" />
              <div>
                <strong>From</strong>
                <span>{senderDisplay}</span>
              </div>
            </div>

            <div className="drawer-meta-item">
              <Calendar size={15} className="drawer-meta-icon" />
              <div>
                <strong>Date Received</strong>
                <span>{receivedFormatted}</span>
              </div>
            </div>

            {connectedAccount && (
              <div className="drawer-meta-item">
                <Mail size={15} className="drawer-meta-icon" />
                <div>
                  <strong>Mailbox</strong>
                  <span>
                    {format_mailbox_display_name(
                      connectedAccount.email_address,
                      userSettings?.mailbox_settings?.[connectedAccount.id],
                      { include_email: true },
                    )}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* 1-Click VIP / Ignore Sender Toggle Controls */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                aria-pressed={senderRule.is_vip}
                className={senderRule.is_vip ? undefined : "secondary-button"}
                disabled={ruleSaving || !senderEmail}
                style={{
                  padding: "6px 12px",
                  borderRadius: 8,
                  fontSize: "0.78rem",
                  fontWeight: 700,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  cursor: ruleSaving ? "not-allowed" : "pointer",
                  ...(senderRule.is_vip
                    ? {
                        background: "var(--brand-plum)",
                        color: "var(--brand-plum-text)",
                        border: "1px solid var(--brand-plum)",
                      }
                    : {}),
                }}
                onClick={() =>
                  setPendingRule({
                    kind: senderRule.is_vip ? "remove_vip" : "add_vip",
                    value: senderEmail,
                    matchedEntry: senderRule.matched_vip_entry,
                  })
                }
              >
                <Star size={13} fill={senderRule.is_vip ? "currentColor" : "none"} />
                <span>{senderRule.is_vip ? "VIP Sender" : "Mark VIP"}</span>
              </button>
              <button
                type="button"
                aria-pressed={senderRule.is_ignored_sender}
                className={senderRule.is_ignored_sender ? undefined : "secondary-button"}
                disabled={ruleSaving || !senderEmail}
                style={{
                  padding: "6px 12px",
                  borderRadius: 8,
                  fontSize: "0.78rem",
                  fontWeight: 700,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  cursor: ruleSaving ? "not-allowed" : "pointer",
                  ...(senderRule.is_ignored_sender
                    ? {
                        background: "rgba(184, 59, 49, 0.14)",
                        color: "#b83b31",
                        border: "1px solid rgba(184, 59, 49, 0.38)",
                      }
                    : {}),
                }}
                onClick={() =>
                  setPendingRule({
                    kind: senderRule.is_ignored_sender ? "remove_ignore" : "add_ignore",
                    value: senderEmail,
                    matchedEntry: senderRule.matched_ignore_entry,
                  })
                }
              >
                <Ban size={13} />
                <span>{senderRule.is_ignored_sender ? "Sender Ignored" : "Ignore Sender"}</span>
              </button>
            </div>

            {ruleFeedback && (
              <div
                role="status"
                aria-live="polite"
                style={{
                  padding: "9px 12px",
                  borderRadius: 9,
                  background: ruleFeedback.kind === "ok" ? "var(--priority-surface)" : "rgba(184, 59, 49, 0.12)",
                  border: `1px solid ${ruleFeedback.kind === "ok" ? "var(--priority-line)" : "rgba(184, 59, 49, 0.35)"}`,
                  color: ruleFeedback.kind === "ok" ? "var(--ink)" : "#b83b31",
                  fontSize: "0.8rem",
                  fontWeight: 600,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  {ruleFeedback.kind === "ok" ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                  <span>{ruleFeedback.text}</span>
                </span>
                <button
                  type="button"
                  aria-label="Dismiss status message"
                  onClick={() => setRuleFeedback(null)}
                  style={{ border: 0, background: "transparent", color: "inherit", padding: 2, cursor: "pointer" }}
                >
                  <X size={13} />
                </button>
              </div>
            )}
          </div>

          {/* Smart Summary & Priority Card */}
          <div className="drawer-ai-card">
            <div className="drawer-card-header">
              <div className="drawer-card-title">
                <Sparkles size={16} className="sparkle-icon" />
                <h3>Priority &amp; Type</h3>
              </div>
              <span
                className={`status-badge ${
                  category === "important"
                    ? "badge-success"
                    : category === "promotional"
                    ? "badge-waiting"
                    : category === "spam"
                    ? "badge-error"
                    : "badge-processing"
                }`}
              >
                {get_category_label(category)}
              </span>
            </div>

            {/* Importance Gauge */}
            {importanceScore !== null && (
              <div className="drawer-gauge-row">
                <div className="gauge-label-group">
                  <span>Priority Level</span>
                  <strong>{importanceScore}%</strong>
                </div>
                <div className="drawer-gauge-track">
                  <div
                    className={`drawer-gauge-fill ${
                      importanceScore >= 70
                        ? "gauge-high"
                        : importanceScore >= 40
                        ? "gauge-medium"
                        : "gauge-low"
                    }`}
                    style={{ width: `${importanceScore}%` }}
                  />
                </div>
              </div>
            )}

            {/* Plain-English Reason */}
            {message.ai_reason && (
              <div className="drawer-reason-box">
                <p>
                  <strong>Why:</strong> {decode_html_entities(message.ai_reason)}
                </p>
              </div>
            )}
          </div>

          {/* Smart Summary Card */}
          {message.summary && (
            <div className="drawer-summary-card">
              <div className="drawer-card-header">
                <div className="drawer-card-title">
                  <FileText size={16} />
                  <h3>Smart Summary</h3>
                </div>
              </div>
              <p className="drawer-summary-text">{cleanExecutiveSummary}</p>

              {/* Extracted Action Items */}
              {Array.isArray(message.summary.extracted_items) &&
                message.summary.extracted_items.length > 0 && (
                  <div className="drawer-actions-list">
                    <h4>Things To Do</h4>
                    <ul>
                      {message.summary.extracted_items.map((item, idx) => (
                        <li key={idx} className="drawer-action-item">
                          <CheckCircle2 size={15} className="action-check-icon" />
                          <div className="action-item-content">
                            <strong>{decode_html_entities(item.action)}</strong>
                            {item.deadline && item.deadline !== "None" && (
                              <small>Due: {decode_html_entities(item.deadline)}</small>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
            </div>
          )}

          {/* Clean Email Message Body (Zero raw JSON / developer views) */}
          <div className="drawer-content-section">
            <div className="drawer-card-header" style={{ marginBottom: 10 }}>
              <div className="drawer-card-title">
                <FileText size={15} />
                <h3>Message</h3>
              </div>
            </div>
            <div className="drawer-email-body">
              <div className="email-body-text" style={{ whiteSpace: "pre-line", wordBreak: "break-word" }}>
                {cleanFormattedBody}
              </div>
            </div>
          </div>
        </div>
      </div>

      <ConfirmModal
        isOpen={Boolean(pendingRule)}
        title={
          pendingRule?.kind === "add_vip"
            ? "Mark sender as VIP?"
            : pendingRule?.kind === "remove_vip"
              ? "Remove sender from VIP?"
              : pendingRule?.kind === "add_ignore"
                ? "Ignore future emails from this sender?"
                : "Stop ignoring this sender?"
        }
        description={
          pendingRule?.kind === "add_vip"
            ? `Always treat emails from "${pendingRule.value}" as important and send instant WhatsApp alerts?`
            : pendingRule?.kind === "remove_vip"
              ? `Stop giving "${pendingRule.value}" VIP priority?`
              : pendingRule?.kind === "add_ignore"
                ? `Automatically skip future emails from "${pendingRule.value}" so they don't alert you or use your email allowance?`
                : `Allow future emails from "${pendingRule?.value || ""}" to be summarized normally again?`
        }
        confirmLabel="Confirm"
        cancelLabel="Cancel"
        isDestructive={pendingRule?.kind === "add_ignore" || pendingRule?.kind === "remove_vip"}
        isLoading={ruleSaving}
        icon={pendingRule?.kind.includes("vip") ? <Star size={20} /> : <Ban size={20} />}
        onConfirm={() => void applyDrawerSenderRule()}
        onClose={() => setPendingRule(null)}
      />
    </div>
  );
}
