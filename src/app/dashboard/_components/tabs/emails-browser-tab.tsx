/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Unlimited Date-Range Email Browser
 *
 * The single, dedicated place to browse, search, filter, and read emails.
 * Uses server-side cursor + date-range pagination via /api/v1/emails with
 * NO 100-message cap, plain everyday English, and zero developer leaks.
 * ═══════════════════════════════════════════════════════════════════════════ */
"use client";

import { useCallback, useEffect, useState } from "react";
import { Calendar, ChevronDown, Inbox, Mail, MessageCircle, Search, Sparkles } from "lucide-react";
import type { ConnectedAccount, EmailMessage } from "../dashboard-shell";
import type { ClientEmailItem, PaginatedEmailsResponse } from "@/shared/types";
import { get_category_label } from "@/shared/labels";

type DatePreset = "all" | "today" | "7d" | "30d" | "custom";

function toEmailDrawerShape(item: ClientEmailItem): EmailMessage {
  return {
    id: item.id,
    account_id: item.account_id,
    provider_message_id: item.provider_message_id,
    thread_id: item.thread_id,
    subject: item.subject,
    snippet: item.preview_text,
    body_text: item.clean_body || item.preview_text,
    sender: { raw: item.sender_raw },
    received_at: item.received_at,
    ai_category: item.category === "uncategorized" ? undefined : item.category,
    ai_importance: item.importance_percent !== null ? item.importance_percent / 100 : undefined,
    summary: item.summary_text
      ? { summary_text: item.summary_text, extracted_items: item.action_items }
      : undefined,
    delivery_status: item.whatsapp_sent ? "delivered" : undefined,
  };
}

export function EmailsBrowserTab({
  accounts,
  onSelectMessage,
  onConnectGmail,
}: {
  accounts: ConnectedAccount[];
  onSelectMessage: (msg: EmailMessage) => void;
  onConnectGmail: () => void;
}) {
  const [items, setItems] = useState<ClientEmailItem[]>([]);
  const [totalMatching, setTotalMatching] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [preset, setPreset] = useState<DatePreset>("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [accountId, setAccountId] = useState("");
  const [category, setCategory] = useState("all");
  const [searchText, setSearchText] = useState("");

  const buildQueryParams = useCallback(
    (cursor?: string | null) => {
      const qs = new URLSearchParams();
      qs.set("limit", "30");
      if (cursor) qs.set("cursor", cursor);
      if (accountId) qs.set("account_id", accountId);
      if (category !== "all") qs.set("category", category);
      if (searchText.trim()) qs.set("q", searchText.trim());

      const now = new Date();
      if (preset === "today") {
        const start = new Date(now);
        start.setHours(0, 0, 0, 0);
        qs.set("from", start.toISOString());
      } else if (preset === "7d") {
        qs.set("from", new Date(Date.now() - 7 * 86_400_000).toISOString());
      } else if (preset === "30d") {
        qs.set("from", new Date(Date.now() - 30 * 86_400_000).toISOString());
      } else if (preset === "custom") {
        if (customFrom) qs.set("from", new Date(`${customFrom}T00:00:00.000Z`).toISOString());
        if (customTo) qs.set("to", new Date(`${customTo}T23:59:59.999Z`).toISOString());
      }
      return qs.toString();
    },
    [accountId, category, customFrom, customTo, preset, searchText],
  );

  const fetchEmails = useCallback(
    async (append = false, cursor?: string | null) => {
      if (append) setLoadingMore(true);
      else setLoading(true);

      try {
        const res = await fetch(`/api/v1/emails?${buildQueryParams(cursor)}`);
        if (!res.ok) return;
        const data = (await res.json()) as PaginatedEmailsResponse;
        setItems((prev) => (append ? [...prev, ...data.items] : data.items));
        setTotalMatching(data.total_matching);
        setNextCursor(data.next_cursor);
        setHasMore(data.has_more);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [buildQueryParams],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchEmails(false, null);
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchEmails]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "1.4rem", fontWeight: 700, color: "var(--ink)" }}>
            Your Emails
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: "0.88rem", color: "var(--muted)" }}>
            Browse all synced emails from any date ({totalMatching.toLocaleString()} total found).
          </p>
        </div>
        {accounts.length === 0 && (
          <button type="button" className="primary-button" onClick={onConnectGmail} style={{ padding: "8px 16px", borderRadius: 8 }}>
            Connect Gmail
          </button>
        )}
      </div>

      {/* Filter Toolbar */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 10,
          padding: 14,
          borderRadius: 12,
          border: "1px solid var(--line)",
          background: "var(--surface)",
          alignItems: "center",
        }}
      >
        <div style={{ position: "relative", flex: "1 1 220px", minWidth: 180 }}>
          <Search
            size={15}
            style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }}
          />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search by subject or text…"
            style={{
              width: "100%",
              padding: "8px 12px 8px 32px",
              borderRadius: 8,
              border: "1px solid var(--line)",
              background: "var(--bg)",
              color: "var(--ink)",
              fontSize: "0.86rem",
            }}
          />
        </div>

        {/* Date Presets */}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <Calendar size={14} style={{ color: "var(--muted)" }} />
          {(
            [
              ["all", "All Dates"],
              ["today", "Today"],
              ["7d", "Last 7 Days"],
              ["30d", "Last 30 Days"],
              ["custom", "Custom Dates"],
            ] as Array<[DatePreset, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPreset(key)}
              style={{
                padding: "6px 10px",
                borderRadius: 8,
                fontSize: "0.8rem",
                fontWeight: preset === key ? 600 : 500,
                border: "1px solid var(--line)",
                background: preset === key ? "var(--ink)" : "transparent",
                color: preset === key ? "var(--bg)" : "var(--ink)",
                cursor: "pointer",
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {preset === "custom" && (
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              aria-label="From date"
              style={{ padding: "6px 8px", borderRadius: 8, border: "1px solid var(--line)", background: "var(--bg)", color: "var(--ink)", fontSize: "0.82rem" }}
            />
            <span style={{ color: "var(--muted)", fontSize: "0.8rem" }}>to</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              aria-label="To date"
              style={{ padding: "6px 8px", borderRadius: 8, border: "1px solid var(--line)", background: "var(--bg)", color: "var(--ink)", fontSize: "0.82rem" }}
            />
          </div>
        )}

        {/* Mailbox Filter */}
        {accounts.length > 1 && (
          <select
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            aria-label="Filter by mailbox"
            style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid var(--line)", background: "var(--bg)", color: "var(--ink)", fontSize: "0.82rem" }}
          >
            <option value="">All Mailboxes</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.email_address}
              </option>
            ))}
          </select>
        )}

        {/* Category Filter */}
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Filter by category"
          style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid var(--line)", background: "var(--bg)", color: "var(--ink)", fontSize: "0.82rem" }}
        >
          <option value="all">All Types</option>
          <option value="important">Important</option>
          <option value="normal">Regular</option>
          <option value="promotional">Offers &amp; Promos</option>
        </select>
      </div>

      {/* Email List */}
      {loading ? (
        <div style={{ padding: 36, textAlign: "center", color: "var(--muted)" }}>
          Loading emails…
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
          <Inbox size={28} style={{ color: "var(--muted)", marginBottom: 10 }} />
          <h3 style={{ margin: "0 0 6px", color: "var(--ink)" }}>No emails match these filters</h3>
          <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--muted)" }}>
            Try picking a wider date range or clearing your search text.
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectMessage(toEmailDrawerShape(item))}
              style={{
                textAlign: "left",
                width: "100%",
                padding: "14px 16px",
                borderRadius: 12,
                border: "1px solid var(--line)",
                background: "var(--surface)",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  <Mail size={14} style={{ color: "var(--muted)", flexShrink: 0 }} />
                  <strong style={{ color: "var(--ink)", fontSize: "0.9rem" }}>{item.sender_name}</strong>
                  {item.mailbox_email && (
                    <span style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                      ({item.mailbox_email})
                    </span>
                  )}
                </div>
                <span style={{ fontSize: "0.78rem", color: "var(--muted)", whiteSpace: "nowrap" }}>
                  {new Date(item.received_at).toLocaleString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>

              <div style={{ fontWeight: 600, color: "var(--ink)", fontSize: "0.94rem" }}>
                {item.subject}
              </div>

              <div style={{ fontSize: "0.85rem", color: "var(--muted)", lineHeight: 1.45 }}>
                {item.summary_text || item.preview_text || "Open to read full email."}
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 2 }}>
                <span
                  style={{
                    fontSize: "0.72rem",
                    fontWeight: 600,
                    padding: "2px 8px",
                    borderRadius: 999,
                    background: "rgba(128,128,128,0.12)",
                    color: "var(--ink)",
                  }}
                >
                  {get_category_label(item.category)}
                </span>
                {item.summary_text && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: "0.74rem", color: "var(--brand-plum)" }}>
                    <Sparkles size={12} /> Smart Summary
                  </span>
                )}
                {item.whatsapp_sent && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: "0.74rem", color: "#2e7846" }}>
                    <MessageCircle size={12} /> Sent to WhatsApp
                  </span>
                )}
              </div>
            </button>
          ))}

          {/* Unlimited Cursor Pagination */}
          {hasMore && (
            <button
              type="button"
              className="secondary-button"
              disabled={loadingMore}
              onClick={() => void fetchEmails(true, nextCursor)}
              style={{
                alignSelf: "center",
                marginTop: 8,
                padding: "10px 20px",
                borderRadius: 10,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontWeight: 600,
              }}
            >
              <ChevronDown size={16} />
              <span>{loadingMore ? "Loading older emails…" : "Load older emails"}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
