/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Connected Mailboxes Tab
 *
 * Clean multi-Gmail management with slot count, per-mailbox synced stats,
 * plain-English sync health, privacy promise, and mandatory <ConfirmModal />
 * on disconnect. Zero redundant profile card, zero internal OAuth jargon.
 * ═══════════════════════════════════════════════════════════════════════════ */
"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import type { ConnectedAccount, EmailMessage } from "../dashboard-shell";
import { ConfirmModal } from "../confirm-modal";
import { resolve_account_provider_label } from "@/shared/labels";

type AccountsTabProps = {
  accounts: ConnectedAccount[];
  messages: EmailMessage[];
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
  maxMailboxes = 5,
  onConnectGmail,
}: AccountsTabProps) {
  const router = useRouter();
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [disconnectingId, setDisconnectingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [accountToDisconnect, setAccountToDisconnect] = useState<{ id: string; email: string } | null>(null);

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

            return (
              <article
                key={account.id}
                style={{
                  background: "var(--surface)",
                  border: "1px solid var(--line)",
                  borderRadius: 14,
                  padding: 20,
                  display: "flex",
                  flexDirection: "column",
                  gap: 14,
                  boxShadow: "var(--card-shadow)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ width: 40, height: 40, borderRadius: 10, background: "var(--tint-rose-bg)", color: "var(--tint-rose-icon)", display: "grid", placeItems: "center", flexShrink: 0 }}>
                    <Mail size={19} />
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong style={{ display: "block", fontSize: "0.94rem", color: "var(--ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {account.email_address}
                    </strong>
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: 4 }}>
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
                    </div>
                  </div>
                </div>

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

                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, paddingTop: 4 }}>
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
