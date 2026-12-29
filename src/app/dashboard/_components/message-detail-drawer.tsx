"use client";

import { useEffect, useMemo } from "react";
import {
  X,
  Mail,
  Sparkles,
  CheckCircle2,
  User,
  Calendar,
  FileText,
  ArrowUpRight,
} from "lucide-react";

import type { ConnectedAccount, EmailMessage } from "./dashboard-shell";
import {
  decode_html_entities,
  extract_readable_email_body,
} from "@/shared/email-sanitizer";
import { build_webmail_open_url, get_category_label } from "@/shared/labels";

type MessageDetailDrawerProps = {
  message: EmailMessage | null;
  accounts: ConnectedAccount[];
  onClose: () => void;
};

export function MessageDetailDrawer({
  message,
  accounts,
  onClose,
}: MessageDetailDrawerProps) {
  // Close on Escape key press
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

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
            <span className="drawer-eyebrow">EMAIL DETAILS</span>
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
                  <span>{connectedAccount.email_address}</span>
                </div>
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
    </div>
  );
}
