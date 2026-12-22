/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Client App Inbox (Slide-Over Drawer & Standalone View)
 *
 * Dedicated space for messages from Strike: trial reminders, maintenance
 * updates, and offers. Zero credit-system or developer jargon.
 * ═══════════════════════════════════════════════════════════════════════════ */
"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck, Gift, Info, Sparkles, Wrench, X } from "lucide-react";
import type { UserNotification } from "@/shared/types";

export function NotificationsTab({
  onUnreadChange,
  onClose,
}: {
  onUnreadChange?: (count: number) => void;
  onClose?: () => void;
}) {
  const [items, setItems] = useState<UserNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [marking, setMarking] = useState(false);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/notifications", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { items: UserNotification[]; unread_count: number };
        setItems(data.items || []);
        onUnreadChange?.(data.unread_count || 0);
      }
    } finally {
      setLoading(false);
    }
  }, [onUnreadChange]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  async function markAllRead() {
    setMarking(true);
    try {
      await fetch("/api/v1/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mark_all: true }),
      });
      await loadNotifications();
    } finally {
      setMarking(false);
    }
  }

  async function markOneRead(id: string) {
    await fetch("/api/v1/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: [id] }),
    });
    await loadNotifications();
  }

  const unreadCount = items.filter((n) => !n.is_read).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, height: "100%" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 750, color: "var(--ink)" }}>
            Updates from Strike
          </h2>
          <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: "var(--muted)" }}>
            Trial reminders, maintenance notices, and announcements
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {unreadCount > 0 && (
            <button
              type="button"
              className="secondary-button"
              disabled={marking}
              onClick={() => void markAllRead()}
              style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "6px 10px", borderRadius: 8, fontSize: "0.76rem", fontWeight: 650 }}
            >
              <CheckCheck size={14} />
              <span>{marking ? "…" : "Mark all read"}</span>
            </button>
          )}
          {onClose && (
            <button type="button" className="icon-button" onClick={onClose} aria-label="Close updates drawer">
              <X size={18} />
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div style={{ padding: 32, textAlign: "center", color: "var(--muted)", fontSize: "0.86rem" }}>
          Loading updates…
        </div>
      ) : items.length === 0 ? (
        <div style={{ padding: 36, borderRadius: 12, border: "1px solid var(--line)", background: "var(--surface-muted)", textAlign: "center" }}>
          <Bell size={24} style={{ color: "var(--muted)", marginBottom: 8 }} />
          <strong style={{ display: "block", color: "var(--ink)", fontSize: "0.92rem" }}>You&apos;re all caught up</strong>
          <p style={{ margin: "4px 0 0", fontSize: "0.82rem", color: "var(--muted)" }}>
            Trial alerts, maintenance updates, and new feature notices from Strike will show up here.
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, overflowY: "auto", flex: 1 }}>
          {items.map((item) => {
            const Icon =
              item.type === "maintenance"
                ? Wrench
                : item.type === "offer"
                  ? Gift
                  : item.type === "plan"
                    ? Sparkles
                    : Info;
            return (
              <div
                key={item.id}
                onClick={() => {
                  if (!item.is_read) void markOneRead(item.id);
                }}
                style={{
                  padding: "14px 15px",
                  borderRadius: 12,
                  border: `1px solid ${item.is_read ? "var(--line)" : "var(--brand-plum)"}`,
                  background: item.is_read ? "var(--surface)" : "var(--priority-surface)",
                  cursor: item.is_read ? "default" : "pointer",
                  display: "flex",
                  gap: 12,
                  alignItems: "flex-start",
                }}
              >
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 9,
                    display: "grid",
                    placeItems: "center",
                    background: item.is_read ? "var(--surface-muted)" : "var(--surface-pill)",
                    color: item.is_read ? "var(--muted)" : "var(--brand-plum)",
                    flexShrink: 0,
                  }}
                >
                  <Icon size={16} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                    <strong style={{ color: "var(--ink)", fontSize: "0.88rem" }}>
                      {item.title}
                      {!item.is_read && (
                        <span style={{ marginLeft: 7, fontSize: "0.68rem", padding: "2px 6px", borderRadius: 999, background: "var(--brand-plum)", color: "var(--brand-plum-text)" }}>
                          New
                        </span>
                      )}
                    </strong>
                    <span style={{ fontSize: "0.72rem", color: "var(--muted)" }}>
                      {new Date(item.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                    </span>
                  </div>
                  <p style={{ margin: "5px 0 0", fontSize: "0.82rem", color: "var(--muted)", lineHeight: 1.5 }}>
                    {item.body}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
