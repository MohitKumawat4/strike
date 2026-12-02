/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Client App Inbox (Notifications from Strike)
 *
 * Dedicated module for app-level messages: maintenance updates, 7-day trial
 * and plan reminders, credit alerts, and offers. Separate from Gmail emails.
 * ═══════════════════════════════════════════════════════════════════════════ */
"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck, Gift, Info, Sparkles, Wrench } from "lucide-react";
import type { UserNotification } from "@/shared/types";

export function NotificationsTab({
  onUnreadChange,
}: {
  onUnreadChange?: (count: number) => void;
}) {
  const [items, setItems] = useState<UserNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [marking, setMarking] = useState(false);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/notifications");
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
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: "1.4rem", fontWeight: 700, color: "var(--ink)" }}>
            App Inbox
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: "0.9rem", color: "var(--muted)" }}>
            Important updates from Strike about your 7-day trial, plan reminders, and maintenance.
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            className="secondary-button"
            disabled={marking}
            onClick={markAllRead}
            style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 8 }}
          >
            <CheckCheck size={15} />
            <span>{marking ? "Updating…" : "Mark all as read"}</span>
          </button>
        )}
      </div>

      {loading ? (
        <div style={{ padding: 32, textAlign: "center", color: "var(--muted)" }}>
          Loading your notifications…
        </div>
      ) : items.length === 0 ? (
        <div
          style={{
            padding: 40,
            borderRadius: 14,
            border: "1px solid var(--line)",
            background: "var(--surface)",
            textAlign: "center",
          }}
        >
          <Bell size={28} style={{ color: "var(--muted)", marginBottom: 10 }} />
          <h3 style={{ margin: "0 0 6px", color: "var(--ink)" }}>You are all caught up</h3>
          <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--muted)" }}>
            Maintenance notices, trial reminders, and special offers from Strike will appear here.
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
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
                  padding: "16px 18px",
                  borderRadius: 12,
                  border: `1px solid ${item.is_read ? "var(--line)" : "var(--brand-plum)"}`,
                  background: "var(--surface)",
                  cursor: item.is_read ? "default" : "pointer",
                  display: "flex",
                  gap: 14,
                  alignItems: "flex-start",
                }}
              >
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: item.is_read ? "rgba(128,128,128,0.1)" : "rgba(80,45,85,0.14)",
                    color: item.is_read ? "var(--muted)" : "var(--brand-plum)",
                    flexShrink: 0,
                  }}
                >
                  <Icon size={17} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                    <strong style={{ color: "var(--ink)", fontSize: "0.95rem" }}>
                      {item.title}
                      {!item.is_read && (
                        <span
                          style={{
                            marginLeft: 8,
                            fontSize: "0.7rem",
                            padding: "2px 6px",
                            borderRadius: 999,
                            background: "var(--brand-plum)",
                            color: "#fff",
                          }}
                        >
                          New
                        </span>
                      )}
                    </strong>
                    <span style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                      {new Date(item.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p style={{ margin: "6px 0 0", fontSize: "0.88rem", color: "var(--muted)", lineHeight: 1.5 }}>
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
