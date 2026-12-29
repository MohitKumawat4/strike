/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Connected Mailboxes Tab
 *
 * Clean multi-Gmail management with slot count, per-mailbox synced stats,
 * plain-English sync health, privacy promise, and mandatory <ConfirmModal />
 * on disconnect. Zero redundant profile card, zero internal OAuth jargon.
 * ═══════════════════════════════════════════════════════════════════════════ */
"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BellOff,
  CheckCircle2,
  Clock,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import type { ConnectedAccount, EmailMessage, UserSettings } from "../dashboard-shell";
import { ConfirmModal } from "../confirm-modal";
import {
  format_mailbox_display_name,
  MAILBOX_EMOJI_PRESETS,
  MAILBOX_NAME_PRESETS,
  MAILBOX_NUMBER_PRESETS,
  resolve_account_provider_label,
  type MailboxCustomSetting,
  type MailboxDeliveryMode,
  type MailboxSettingsMap,
} from "@/shared/labels";

type AccountsTabProps = {
  accounts: ConnectedAccount[];
  messages: EmailMessage[];
  userSettings?: UserSettings | null;
  onUpdateUserSettings?: (updates: Partial<UserSettings>) => void;
  maxMailboxes?: number;
  onConnectGmail: () => void;
};

const STATUS_META: Record<string, { icon: typeof CheckCircle2; label: string; tone: "ok" | "warn" | "err" }> = {
  connected: { icon: CheckCircle2, label: "Live Sync Active", tone: "ok" },
  active: { icon: CheckCircle2, label: "Live Sync Active", tone: "ok" },
  unhealthy: { icon: AlertTriangle, label: "Reconnect Needed", tone: "warn" },
  disconnected: { icon: XCircle, label: "Disconnected", tone: "err" },
};

export function AccountsTab({
  accounts,
  messages,
  userSettings = null,
  onUpdateUserSettings,
  maxMailboxes = 5,
  onConnectGmail,
}: AccountsTabProps) {
  const router = useRouter();
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [disconnectingId, setDisconnectingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [accountToDisconnect, setAccountToDisconnect] = useState<{ id: string; email: string } | null>(null);

  // Per-mailbox custom settings state (label, number tag, emoji, delivery mode)
  const [localMailboxSettings, setLocalMailboxSettings] = useState<MailboxSettingsMap>(
    userSettings?.mailbox_settings || {},
  );
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [draftLabel, setDraftLabel] = useState("");
  const [draftEmoji, setDraftEmoji] = useState("");
  const [draftNumber, setDraftNumber] = useState("");
  const [draftMode, setDraftMode] = useState<MailboxDeliveryMode>("all_non_spam");
  const [savingSettingsId, setSavingSettingsId] = useState<string | null>(null);
  const [cardFeedback, setCardFeedback] = useState<{
    accountId: string;
    kind: "ok" | "err";
    text: string;
  } | null>(null);
  const [pendingModeConfirm, setPendingModeConfirm] = useState<{
    accountId: string;
    email: string;
    nextMode: MailboxDeliveryMode;
  } | null>(null);

  useEffect(() => {
    setLocalMailboxSettings(userSettings?.mailbox_settings || {});
  }, [userSettings?.mailbox_settings]);

  function openMailboxEditor(account: ConnectedAccount) {
    if (editingAccountId === account.id) {
      setEditingAccountId(null);
      return;
    }
    const existing: MailboxCustomSetting = localMailboxSettings[account.id] || {};
    setDraftLabel(existing.label || "");
    setDraftEmoji(existing.emoji || "");
    setDraftNumber(existing.number_tag || "");
    setDraftMode(existing.delivery_mode || "all_non_spam");
    setCardFeedback(null);
    setEditingAccountId(account.id);
  }

  async function persistMailboxSettings(accountId: string, email: string) {
    setSavingSettingsId(accountId);
    setCardFeedback(null);
    try {
      const res = await fetch("/api/settings/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mailbox_setting: {
            account_id: accountId,
            label: draftLabel.trim(),
            emoji: draftEmoji.trim(),
            number_tag: draftNumber.trim().replace(/^#+/, ""),
            delivery_mode: draftMode,
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        error?: string;
        mailbox_settings?: MailboxSettingsMap;
      };
      if (!res.ok || !data.success || !data.mailbox_settings) {
        setCardFeedback({
          accountId,
          kind: "err",
          text: data.error || "Could not save mailbox settings. Please try again.",
        });
        return;
      }

      setLocalMailboxSettings(data.mailbox_settings);
      onUpdateUserSettings?.({ mailbox_settings: data.mailbox_settings });
      setEditingAccountId(null);
      setCardFeedback({
        accountId,
        kind: "ok",
        text: `Saved settings for ${format_mailbox_display_name(email, data.mailbox_settings[accountId])}.`,
      });
      router.refresh();
      setTimeout(() => {
        setCardFeedback((prev) => (prev?.accountId === accountId && prev.kind === "ok" ? null : prev));
      }, 3800);
    } catch {
      setCardFeedback({
        accountId,
        kind: "err",
        text: "Network error while saving mailbox settings. Please try again.",
      });
    } finally {
      setSavingSettingsId(null);
      setPendingModeConfirm(null);
    }
  }

  function handleSaveClick(account: ConnectedAccount) {
    const prevMode: MailboxDeliveryMode =
      localMailboxSettings[account.id]?.delivery_mode || "all_non_spam";
    // Changing delivery mode alters which emails reach WhatsApp, so ask for confirmation first
    if (draftMode !== prevMode) {
      setPendingModeConfirm({
        accountId: account.id,
        email: account.email_address,
        nextMode: draftMode,
      });
      return;
    }
    void persistMailboxSettings(account.id, account.email_address);
  }

  const countByAccount = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of messages) {
      map.set(m.account_id, (map.get(m.account_id) || 0) + 1);
    }
    return map;
  }, [messages]);

  async function handleSync(accountId?: string) {
    setSyncingId(accountId || "all");
    setStatusMessage("Syncing your inbox…");
    try {
      const res = await fetch("/api/accounts/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId }),
      });
      const data = (await res.json()) as { success?: boolean; message?: string; error?: string };
      if (data.success) {
        setStatusMessage(data.message || "Inbox synced successfully.");
        router.refresh();
      } else {
        setStatusMessage(data.error || "Could not sync mailbox right now.");
      }
    } catch {
      setStatusMessage("Could not sync mailbox right now.");
    } finally {
      setTimeout(() => {
        setSyncingId(null);
        setStatusMessage(null);
      }, 2800);
    }
  }

  async function executeDisconnect() {
    if (!accountToDisconnect) return;
    setDisconnectingId(accountToDisconnect.id);
    try {
      const res = await fetch("/api/accounts/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: accountToDisconnect.id }),
      });
      const data = (await res.json()) as { success?: boolean; error?: string };
      if (data.success) {
        setAccountToDisconnect(null);
        setStatusMessage(`Disconnected ${accountToDisconnect.email}.`);
        router.refresh();
      } else {
        setStatusMessage(data.error || "Could not disconnect mailbox.");
      }
    } finally {
      setDisconnectingId(null);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "1.45rem", fontWeight: 750, letterSpacing: "-0.02em", color: "var(--ink)" }}>
            Connected Mailboxes
          </h1>
          <p style={{ margin: "3px 0 0", fontSize: "0.86rem", color: "var(--muted)" }}>
            Connect Gmail, Microsoft 365, Hostinger, Zoho, Yahoo, or any company email and monitor them all from one WhatsApp chat.
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {accounts.length > 0 && (
            <button
              type="button"
              className="secondary-button"
              disabled={Boolean(syncingId)}
              onClick={() => void handleSync()}
              style={{ padding: "8px 14px", borderRadius: 9, fontSize: "0.82rem", fontWeight: 650, display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <RefreshCw size={14} className={syncingId === "all" ? "spin-icon" : ""} />
              <span>{syncingId === "all" ? "Syncing…" : "Sync All"}</span>
            </button>
          )}
          <button
            type="button"
            className="primary-button"
            onClick={onConnectGmail}
            style={{ padding: "8px 16px", borderRadius: 9, fontSize: "0.82rem", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <Plus size={15} />
            <span>Connect Mailbox</span>
          </button>
        </div>
      </div>

      {/* Slot Usage + Privacy Promise Strip */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
          gap: 14,
        }}
      >
        <div style={{ padding: "16px 18px", borderRadius: 14, border: "1px solid var(--line)", background: "var(--surface)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div>
            <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Mailbox Slots
            </div>
            <div style={{ fontSize: "1.25rem", fontWeight: 750, color: "var(--ink)", marginTop: 4 }}>
              {accounts.length} <span style={{ fontSize: "0.86rem", fontWeight: 500, color: "var(--muted)" }}>of {maxMailboxes} connected</span>
            </div>
          </div>
          <div style={{ width: 38, height: 38, borderRadius: 10, background: "var(--tint-rose-bg)", color: "var(--tint-rose-icon)", display: "grid", placeItems: "center" }}>
            <Mail size={18} />
          </div>
        </div>

        <div style={{ padding: "16px 18px", borderRadius: 14, border: "1px solid var(--priority-line)", background: "var(--priority-surface)", display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 38, height: 38, borderRadius: 10, background: "var(--surface)", color: "var(--brand-plum)", display: "grid", placeItems: "center", flexShrink: 0 }}>
            <Lock size={17} />
          </div>
          <div>
            <strong style={{ display: "block", fontSize: "0.86rem", color: "var(--ink)" }}>Your Privacy Promise</strong>
            <span style={{ fontSize: "0.78rem", color: "var(--muted)", lineHeight: 1.45 }}>
              Your emails are encrypted and never used to train external models. Disconnect any mailbox with one click.
            </span>
          </div>
        </div>
      </div>

      {statusMessage && (
        <div style={{ padding: "10px 14px", borderRadius: 10, background: "var(--surface-muted)", border: "1px solid var(--line)", fontSize: "0.84rem", fontWeight: 600, color: "var(--ink)" }}>
          {statusMessage}
        </div>
      )}

      {/* Connected Accounts Grid */}
      {accounts.length === 0 ? (
        <div style={{ padding: "48px 24px", borderRadius: 14, border: "1px solid var(--line)", background: "var(--surface)", textAlign: "center" }}>
          <Mail size={34} style={{ color: "var(--muted)", marginBottom: 10 }} />
          <h2 style={{ margin: "0 0 6px", fontSize: "1.08rem", color: "var(--ink)" }}>No mailboxes connected yet</h2>
          <p style={{ margin: "0 auto 18px", maxWidth: 460, fontSize: "0.86rem", color: "var(--muted)", lineHeight: 1.5 }}>
            Connect Gmail, Microsoft 365, Hostinger, Zoho, Yahoo, or your company email (`hr@`, `info@`) in under 60 seconds to receive short summaries on WhatsApp.
          </p>
          <button
            type="button"
            className="primary-button"
            onClick={onConnectGmail}
            style={{ padding: "9px 18px", borderRadius: 9, fontSize: "0.86rem", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <Plus size={15} /> Connect Mailbox
          </button>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 16 }}>
          {accounts.map((account) => {
            const meta = STATUS_META[account.connection_status.toLowerCase()] || STATUS_META.disconnected;
            const StatusIcon = meta.icon;
            const isSyncing = syncingId === account.id || syncingId === "all";
            const isDisconnecting = disconnectingId === account.id;
            const recentCount = countByAccount.get(account.id) || 0;

            const connectedSince = account.created_at
              ? new Date(account.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
              : "—";
            const lastSync = account.last_successful_sync_at
              ? new Date(account.last_successful_sync_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
              : "Not synced yet";
            const setting: MailboxCustomSetting = localMailboxSettings[account.id] || {
              delivery_mode: "all_non_spam",
            };
            const isEditing = editingAccountId === account.id;
            const isSavingSettings = savingSettingsId === account.id;
            const mode = setting.delivery_mode || "all_non_spam";
            const feedbackForCard = cardFeedback?.accountId === account.id ? cardFeedback : null;
            const previewLabel = format_mailbox_display_name(
              account.email_address,
              {
                label: draftLabel,
                emoji: draftEmoji,
                number_tag: draftNumber,
              },
              { include_email: true },
            );

            return (
              <article
                key={account.id}
                style={{
                  background: "var(--surface)",
                  border: isEditing ? "1.5px solid var(--brand-plum)" : "1px solid var(--line)",
                  borderRadius: 14,
                  padding: 20,
                  display: "flex",
                  flexDirection: "column",
                  gap: 14,
                  boxShadow: "var(--card-shadow)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 10,
                      background: "var(--tint-rose-bg)",
                      color: "var(--tint-rose-icon)",
                      display: "grid",
                      placeItems: "center",
                      flexShrink: 0,
                      fontSize: setting.emoji ? "1.22rem" : undefined,
                      lineHeight: 1,
                    }}
                  >
                    {setting.emoji ? <span>{setting.emoji}</span> : <Mail size={19} />}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      {setting.number_tag && (
                        <span
                          style={{
                            fontSize: "0.68rem",
                            fontWeight: 800,
                            padding: "2px 7px",
                            borderRadius: 999,
                            background: "var(--surface-pill)",
                            color: "var(--brand-plum)",
                          }}
                        >
                          #{setting.number_tag}
                        </span>
                      )}
                      <strong
                        style={{
                          fontSize: "0.94rem",
                          color: "var(--ink)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {setting.label || account.email_address}
                      </strong>
                    </div>
                    {setting.label && (
                      <div
                        style={{
                          fontSize: "0.78rem",
                          color: "var(--muted)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          marginTop: 1,
                        }}
                      >
                        {account.email_address}
                      </div>
                    )}
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: 5 }}>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          fontSize: "0.72rem",
                          fontWeight: 700,
                          padding: "2px 9px",
                          borderRadius: 999,
                          background: meta.tone === "ok" ? "var(--tint-rose-bg)" : meta.tone === "warn" ? "var(--tint-peach-bg)" : "rgba(194, 84, 74, 0.14)",
                          color: meta.tone === "ok" ? "var(--success)" : meta.tone === "warn" ? "var(--warning)" : "#b83b31",
                        }}
                      >
                        <StatusIcon size={12} /> {meta.label}
                      </span>
                      <span
                        style={{
                          fontSize: "0.7rem",
                          fontWeight: 650,
                          padding: "2px 8px",
                          borderRadius: 999,
                          border: "1px solid var(--line)",
                          background: "var(--surface-muted)",
                          color: "var(--muted)",
                        }}
                      >
                        {resolve_account_provider_label(account)}
                      </span>
                      {mode === "strict_important" && (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            fontSize: "0.69rem",
                            fontWeight: 750,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: "var(--brand-plum)",
                            color: "var(--brand-plum-text)",
                          }}
                        >
                          <Sparkles size={10} /> Strict Important Only
                        </span>
                      )}
                      {mode === "mute_whatsapp" && (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            fontSize: "0.69rem",
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: "var(--tint-peach-bg)",
                            color: "var(--warning)",
                          }}
                        >
                          <BellOff size={10} /> WhatsApp Muted
                        </span>
                      )}
                      {mode === "all_non_spam" && (
                        <span
                          style={{
                            fontSize: "0.69rem",
                            fontWeight: 650,
                            padding: "2px 8px",
                            borderRadius: 999,
                            border: "1px solid var(--line)",
                            background: "var(--surface)",
                            color: "var(--muted)",
                          }}
                        >
                          All Non-Spam → WhatsApp
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {feedbackForCard && (
                  <div
                    role="status"
                    style={{
                      padding: "9px 12px",
                      borderRadius: 9,
                      fontSize: "0.79rem",
                      fontWeight: 600,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      background:
                        feedbackForCard.kind === "ok"
                          ? "var(--priority-surface)"
                          : "rgba(184, 59, 49, 0.12)",
                      border: `1px solid ${
                        feedbackForCard.kind === "ok"
                          ? "var(--priority-line)"
                          : "rgba(184, 59, 49, 0.35)"
                      }`,
                      color: feedbackForCard.kind === "ok" ? "var(--ink)" : "#b83b31",
                    }}
                  >
                    <span>{feedbackForCard.text}</span>
                    <button
                      type="button"
                      aria-label="Dismiss status message"
                      onClick={() => setCardFeedback(null)}
                      style={{ border: 0, background: "transparent", color: "inherit", padding: 2, cursor: "pointer" }}
                    >
                      <X size={13} />
                    </button>
                  </div>
                )}

                <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: "12px 14px", borderRadius: 10, background: "var(--surface-muted)", fontSize: "0.8rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", color: "var(--muted)" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Clock size={13} /> Last synced</span>
                    <strong style={{ color: "var(--ink)" }}>{lastSync}</strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", color: "var(--muted)" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><ShieldCheck size={13} /> Connected on</span>
                    <strong style={{ color: "var(--ink)" }}>{connectedSince}</strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", color: "var(--muted)" }}>
                    <span>Recent emails tracked</span>
                    <strong style={{ color: "var(--ink)" }}>{recentCount}</strong>
                  </div>
                </div>

                {/* Inline Simple Mailbox Settings Panel */}
                {isEditing && (
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      background: "var(--surface-muted)",
                      border: "1px solid var(--line)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 13,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <strong style={{ fontSize: "0.84rem", color: "var(--ink)" }}>
                        Mailbox Settings
                      </strong>
                      <button
                        type="button"
                        aria-label="Close mailbox settings"
                        onClick={() => setEditingAccountId(null)}
                        style={{ border: 0, background: "transparent", color: "var(--muted)", padding: 2, cursor: "pointer" }}
                      >
                        <X size={14} />
                      </button>
                    </div>

                    {/* 1. Mailbox Name Presets + Custom */}
                    <div>
                      <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--ink)", marginBottom: 6 }}>
                        Mailbox Name
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 7 }}>
                        {MAILBOX_NAME_PRESETS.map((preset) => {
                          const active = draftLabel.trim().toLowerCase() === preset.toLowerCase();
                          return (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setDraftLabel(active ? "" : preset)}
                              style={{
                                padding: "4px 10px",
                                borderRadius: 999,
                                fontSize: "0.72rem",
                                fontWeight: 650,
                                border: active ? "1px solid var(--brand-plum)" : "1px solid var(--line)",
                                background: active ? "var(--brand-plum)" : "var(--surface)",
                                color: active ? "var(--brand-plum-text)" : "var(--ink)",
                                cursor: "pointer",
                              }}
                            >
                              {preset}
                            </button>
                          );
                        })}
                      </div>
                      <input
                        type="text"
                        value={draftLabel}
                        maxLength={40}
                        onChange={(e) => setDraftLabel(e.target.value)}
                        placeholder="Or type any custom name (e.g. Client Inbox)…"
                        style={{
                          width: "100%",
                          padding: "7px 10px",
                          borderRadius: 8,
                          border: "1px solid var(--field-border)",
                          background: "var(--surface)",
                          color: "var(--ink)",
                          fontSize: "0.8rem",
                        }}
                      />
                    </div>

                    {/* 2. Mailbox Number Presets + Custom */}
                    <div>
                      <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--ink)", marginBottom: 6 }}>
                        Mailbox Number (Optional)
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 5, alignItems: "center" }}>
                        <button
                          type="button"
                          onClick={() => setDraftNumber("")}
                          style={{
                            padding: "4px 9px",
                            borderRadius: 999,
                            fontSize: "0.72rem",
                            fontWeight: 650,
                            border: !draftNumber ? "1px solid var(--brand-plum)" : "1px solid var(--line)",
                            background: !draftNumber ? "var(--brand-plum)" : "var(--surface)",
                            color: !draftNumber ? "var(--brand-plum-text)" : "var(--ink)",
                            cursor: "pointer",
                          }}
                        >
                          None
                        </button>
                        {MAILBOX_NUMBER_PRESETS.map((num) => {
                          const active = draftNumber === num;
                          return (
                            <button
                              key={num}
                              type="button"
                              onClick={() => setDraftNumber(active ? "" : num)}
                              style={{
                                padding: "4px 9px",
                                borderRadius: 999,
                                fontSize: "0.72rem",
                                fontWeight: 650,
                                border: active ? "1px solid var(--brand-plum)" : "1px solid var(--line)",
                                background: active ? "var(--brand-plum)" : "var(--surface)",
                                color: active ? "var(--brand-plum-text)" : "var(--ink)",
                                cursor: "pointer",
                              }}
                            >
                              #{num}
                            </button>
                          );
                        })}
                        <input
                          type="text"
                          value={draftNumber}
                          maxLength={8}
                          onChange={(e) => setDraftNumber(e.target.value.replace(/^#+/, ""))}
                          placeholder="Custom #"
                          style={{
                            width: 82,
                            padding: "4px 8px",
                            borderRadius: 8,
                            border: "1px solid var(--field-border)",
                            background: "var(--surface)",
                            color: "var(--ink)",
                            fontSize: "0.76rem",
                          }}
                        />
                      </div>
                    </div>

                    {/* 3. Emoji Badge Presets + Custom */}
                    <div>
                      <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--ink)", marginBottom: 6 }}>
                        Emoji Badge (Optional)
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 5, alignItems: "center" }}>
                        <button
                          type="button"
                          onClick={() => setDraftEmoji("")}
                          style={{
                            padding: "4px 9px",
                            borderRadius: 999,
                            fontSize: "0.72rem",
                            fontWeight: 650,
                            border: !draftEmoji ? "1px solid var(--brand-plum)" : "1px solid var(--line)",
                            background: !draftEmoji ? "var(--brand-plum)" : "var(--surface)",
                            color: !draftEmoji ? "var(--brand-plum-text)" : "var(--ink)",
                            cursor: "pointer",
                          }}
                        >
                          None
                        </button>
                        {MAILBOX_EMOJI_PRESETS.map((em) => {
                          const active = draftEmoji === em;
                          return (
                            <button
                              key={em}
                              type="button"
                              aria-label={`Use emoji ${em}`}
                              onClick={() => setDraftEmoji(active ? "" : em)}
                              style={{
                                width: 30,
                                height: 28,
                                borderRadius: 8,
                                fontSize: "0.95rem",
                                lineHeight: 1,
                                display: "grid",
                                placeItems: "center",
                                border: active ? "1.5px solid var(--brand-plum)" : "1px solid var(--line)",
                                background: active ? "var(--priority-surface)" : "var(--surface)",
                                cursor: "pointer",
                              }}
                            >
                              {em}
                            </button>
                          );
                        })}
                        <input
                          type="text"
                          value={draftEmoji}
                          maxLength={8}
                          onChange={(e) => setDraftEmoji(e.target.value)}
                          placeholder="Custom"
                          aria-label="Custom mailbox emoji"
                          style={{
                            width: 68,
                            padding: "4px 8px",
                            borderRadius: 8,
                            border: "1px solid var(--field-border)",
                            background: "var(--surface)",
                            color: "var(--ink)",
                            fontSize: "0.76rem",
                          }}
                        />
                      </div>
                    </div>

                    {/* 4. WhatsApp Delivery Mode for This Mailbox */}
                    <div>
                      <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--ink)", marginBottom: 6 }}>
                        WhatsApp Alerts for This Mailbox
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        {(
                          [
                            {
                              value: "all_non_spam" as const,
                              title: "All Non-Spam & Non-Promo (Default)",
                              desc: "Filters spam and promotions automatically; summarizes and sends every other email straight to WhatsApp.",
                            },
                            {
                              value: "strict_important" as const,
                              title: "Strict Important Only",
                              desc: "Only high-priority, action-needed, or VIP emails from this mailbox reach WhatsApp.",
                            },
                            {
                              value: "mute_whatsapp" as const,
                              title: "Mute WhatsApp",
                              desc: "Keep syncing emails here on your dashboard, but pause WhatsApp alerts for this mailbox.",
                            },
                          ]
                        ).map((opt) => {
                          const active = draftMode === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => setDraftMode(opt.value)}
                              style={{
                                textAlign: "left",
                                padding: "9px 11px",
                                borderRadius: 9,
                                border: active ? "1.5px solid var(--brand-plum)" : "1px solid var(--line)",
                                background: active ? "var(--priority-surface)" : "var(--surface)",
                                cursor: "pointer",
                                display: "flex",
                                flexDirection: "column",
                                gap: 2,
                              }}
                            >
                              <strong style={{ fontSize: "0.79rem", color: "var(--ink)" }}>
                                {opt.title}
                              </strong>
                              <span style={{ fontSize: "0.72rem", color: "var(--muted)", lineHeight: 1.4 }}>
                                {opt.desc}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Live Display Preview */}
                    <div
                      style={{
                        padding: "7px 10px",
                        borderRadius: 8,
                        background: "var(--surface)",
                        border: "1px dashed var(--line)",
                        fontSize: "0.75rem",
                        color: "var(--muted)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      Preview: <strong style={{ color: "var(--ink)" }}>{previewLabel}</strong>
                    </div>

                    {/* Save / Cancel */}
                    <div style={{ display: "flex", justifyContent: "flex-end", gap: 7 }}>
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={isSavingSettings}
                        onClick={() => setEditingAccountId(null)}
                        style={{ padding: "6px 12px", borderRadius: 8, fontSize: "0.76rem", fontWeight: 600 }}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="primary-button"
                        disabled={isSavingSettings}
                        onClick={() => handleSaveClick(account)}
                        style={{ padding: "6px 14px", borderRadius: 8, fontSize: "0.76rem", fontWeight: 700 }}
                      >
                        {isSavingSettings ? "Saving…" : "Save Settings"}
                      </button>
                    </div>
                  </div>
                )}

                <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, paddingTop: 4 }}>
                  <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={isSyncing || isDisconnecting}
                      onClick={() => void handleSync(account.id)}
                      style={{ padding: "7px 12px", borderRadius: 8, fontSize: "0.78rem", fontWeight: 650, display: "inline-flex", alignItems: "center", gap: 5 }}
                    >
                      <RefreshCw size={13} className={isSyncing ? "spin-icon" : ""} />
                      <span>{isSyncing ? "Syncing…" : "Sync Now"}</span>
                    </button>
                    <button
                      type="button"
                      className={isEditing ? "primary-button" : "secondary-button"}
                      disabled={isDisconnecting}
                      onClick={() => openMailboxEditor(account)}
                      style={{ padding: "7px 12px", borderRadius: 8, fontSize: "0.78rem", fontWeight: 650, display: "inline-flex", alignItems: "center", gap: 5 }}
                    >
                      <Settings2 size={13} />
                      <span>{isEditing ? "Close Settings" : "Mailbox Settings"}</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={isSyncing || isDisconnecting}
                    onClick={() => setAccountToDisconnect({ id: account.id, email: account.email_address })}
                    style={{ padding: "7px 12px", borderRadius: 8, fontSize: "0.78rem", fontWeight: 650, color: "#b83b31", display: "inline-flex", alignItems: "center", gap: 5 }}
                  >
                    <Trash2 size={13} />
                    <span>{isDisconnecting ? "Removing…" : "Disconnect"}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {pendingModeConfirm && (
        <ConfirmModal
          isOpen={Boolean(pendingModeConfirm)}
          title={
            pendingModeConfirm.nextMode === "strict_important"
              ? "Switch to Strict Important Only?"
              : pendingModeConfirm.nextMode === "mute_whatsapp"
                ? "Mute WhatsApp alerts for this mailbox?"
                : "Deliver all non-spam emails to WhatsApp?"
          }
          description={
            pendingModeConfirm.nextMode === "strict_important"
              ? `Only urgent, action-needed, or VIP emails from ${pendingModeConfirm.email} will be sent to WhatsApp.`
              : pendingModeConfirm.nextMode === "mute_whatsapp"
                ? `Emails from ${pendingModeConfirm.email} will keep syncing to your dashboard, but WhatsApp alerts from this mailbox will be paused.`
                : `Spam and promotions from ${pendingModeConfirm.email} will still be skipped automatically, and every other summarized email will be delivered to WhatsApp.`
          }
          confirmLabel="Confirm"
          cancelLabel="Cancel"
          isDestructive={pendingModeConfirm.nextMode === "mute_whatsapp"}
          isLoading={Boolean(savingSettingsId)}
          icon={
            pendingModeConfirm.nextMode === "strict_important" ? (
              <Sparkles size={20} />
            ) : pendingModeConfirm.nextMode === "mute_whatsapp" ? (
              <BellOff size={20} />
            ) : (
              <Settings2 size={20} />
            )
          }
          onConfirm={() => void persistMailboxSettings(pendingModeConfirm.accountId, pendingModeConfirm.email)}
          onClose={() => setPendingModeConfirm(null)}
        />
      )}

      {accountToDisconnect && (
        <ConfirmModal
          isOpen={Boolean(accountToDisconnect)}
          title="Disconnect mailbox?"
          description={`Stop syncing new emails from ${accountToDisconnect.email}? You can reconnect it anytime.`}
          confirmLabel="Disconnect"
          cancelLabel="Cancel"
          isDestructive={true}
          isLoading={Boolean(disconnectingId)}
          onConfirm={() => void executeDisconnect()}
          onClose={() => setAccountToDisconnect(null)}
        />
      )}
    </div>
  );
}
