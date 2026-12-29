/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Unlimited Date-Range Email Browser (Master-Detail Split View)
 *
 * The single, dedicated place to browse, search, filter, and read emails:
 *  - Fixed Strike CSS tokens (zero broken var(--bg) references)
 *  - Unlimited date presets + custom calendar + mailbox + type + WhatsApp + To-Do filters
 *  - Desktop Master-Detail Split View (42% list / 58% clean live reader),
 *    falling back cleanly to slide-over drawer on mobile/tablet
 *  - 1-click "Mark Sender VIP" & "Ignore Sender" right inside the reader
 * ═══════════════════════════════════════════════════════════════════════════ */
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowUpRight,
  Ban,
  Calendar,
  CheckCircle2,
  ChevronDown,
  FileText,
  Inbox,
  Mail,
  MessageCircle,
  Search,
  Sparkles,
  Star,
  User,
  X,
} from "lucide-react";
import type { ConnectedAccount, EmailMessage, UserSettings } from "../dashboard-shell";
import { ConfirmModal } from "../confirm-modal";
import type { ClientEmailItem, PaginatedEmailsResponse } from "@/shared/types";
import { decode_html_entities } from "@/shared/email-sanitizer";
import {
  build_webmail_open_url,
  extract_sender_email,
  format_mailbox_display_name,
  get_category_label,
  match_sender_priority_rules,
} from "@/shared/labels";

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

type PendingRuleAction = {
  kind: "add_vip" | "remove_vip" | "add_ignore" | "remove_ignore";
  value: string;
  matchedEntry?: string | null;
};

function normalize_entry(entry: string): string {
  return entry.trim().toLowerCase().replace(/^<|>$/g, "");
}

export function EmailsBrowserTab({
  accounts,
  userSettings,
  onUpdateUserSettings,
  onSelectMessageMobile,
  onConnectGmail,
}: {
  accounts: ConnectedAccount[];
  userSettings: UserSettings | null;
  onUpdateUserSettings?: (updates: Partial<UserSettings>) => void;
  onSelectMessageMobile: (msg: EmailMessage) => void;
  onConnectGmail: () => void;
}) {
  const router = useRouter();
  const [items, setItems] = useState<ClientEmailItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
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
  const [onlyWhatsApp, setOnlyWhatsApp] = useState(false);
  const [onlyActionItems, setOnlyActionItems] = useState(false);
  const [searchText, setSearchText] = useState("");

  const [ruleFeedback, setRuleFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [ruleSaving, setRuleSaving] = useState(false);
  const [pendingRule, setPendingRule] = useState<PendingRuleAction | null>(null);
  const [localRules, setLocalRules] = useState<{
    instructions: string;
    vipSenders: string[];
    ignoreKeywords: string[];
  }>({
    instructions: userSettings?.custom_priority_rules?.instructions || "",
    vipSenders: userSettings?.custom_priority_rules?.vipSenders || [],
    ignoreKeywords: userSettings?.custom_priority_rules?.ignoreKeywords || [],
  });

  // Keep local rule badges in sync when parent settings update (e.g., from Settings tab or Drawer)
  useEffect(() => {
    setLocalRules({
      instructions: userSettings?.custom_priority_rules?.instructions || "",
      vipSenders: userSettings?.custom_priority_rules?.vipSenders || [],
      ignoreKeywords: userSettings?.custom_priority_rules?.ignoreKeywords || [],
    });
  }, [userSettings?.custom_priority_rules]);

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
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchEmails]);

  const visibleItems = useMemo(() => {
    return items.filter((item) => {
      if (onlyWhatsApp && !item.whatsapp_sent) return false;
      if (onlyActionItems && (!item.action_items || item.action_items.length === 0)) return false;
      return true;
    });
  }, [items, onlyWhatsApp, onlyActionItems]);

  const activeItem = useMemo(() => {
    if (visibleItems.length === 0) return null;
    return visibleItems.find((i) => i.id === selectedId) || visibleItems[0];
  }, [visibleItems, selectedId]);

  const vipSenders = localRules.vipSenders;
  const ignoreKeywords = localRules.ignoreKeywords;

  async function applySenderRule() {
    if (!pendingRule) return;
    setRuleSaving(true);
    setRuleFeedback(null);
    try {
      const targetNorm = normalize_entry(pendingRule.value);
      const matchedNorm = pendingRule.matchedEntry ? normalize_entry(pendingRule.matchedEntry) : "";

      let nextVip = [...vipSenders];
      let nextIgnore = [...ignoreKeywords];

      if (pendingRule.kind === "add_vip") {
        if (!nextVip.some((e) => normalize_entry(e) === targetNorm)) {
          nextVip.push(targetNorm);
        }
        // Mutual exclusivity: remove from Ignored when marking as VIP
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
        // Mutual exclusivity: remove from VIP when ignoring sender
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
              ? `"${pendingRule.value}" is now ignored. Future emails from this sender will be skipped.`
              : `Removed "${pendingRule.value}" from your Ignored list.`;

      setRuleFeedback({ kind: "ok", text: feedbackText });
      setTimeout(() => setRuleFeedback((prev) => (prev?.text === feedbackText ? null : prev)), 4000);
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

  function handleSelectRow(item: ClientEmailItem) {
    setSelectedId(item.id);
    if (typeof window !== "undefined" && window.innerWidth < 1080) {
      onSelectMessageMobile(toEmailDrawerShape(item));
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <style>{`
        .eb-toolbar {
          display: flex; flex-wrap: wrap; gap: 10px; padding: 14px; border-radius: 14px;
          border: 1px solid var(--line); background: var(--surface); align-items: center;
        }
        .eb-input, .eb-select {
          padding: 8px 11px; border-radius: 8px; border: 1px solid var(--field-border);
          background: var(--field); color: var(--ink); font-size: 0.84rem;
        }
        .eb-chip {
          padding: 6px 11px; border-radius: 8px; font-size: 0.78rem; font-weight: 600;
          border: 1px solid var(--line); background: var(--surface-muted); color: var(--ink); cursor: pointer;
          display: inline-flex; align-items: center; gap: 5px;
        }
        .eb-chip[data-active="true"] {
          background: var(--brand-plum); color: var(--brand-plum-text); border-color: var(--brand-plum);
        }
        .eb-split {
          display: grid; grid-template-columns: minmax(320px, 42%) minmax(0, 58%); gap: 16px; align-items: start;
        }
        .eb-list-pane {
          display: flex; flex-direction: column; gap: 8px; max-height: calc(100svh - 240px); overflow-y: auto; padding-right: 4px;
        }
        .eb-row {
          text-align: left; width: 100%; padding: 13px 15px; border-radius: 12px;
          border: 1px solid var(--line); background: var(--surface); cursor: pointer;
          display: flex; flex-direction: column; gap: 5px; transition: border-color 0.14s ease, background 0.14s ease;
        }
        .eb-row:hover { border-color: var(--focus-ring); }
        .eb-row[data-selected="true"] {
          border-color: var(--brand-plum); background: var(--priority-surface);
        }
        .eb-reader-pane {
          position: sticky; top: 88px; max-height: calc(100svh - 120px); overflow-y: auto;
          background: var(--surface); border: 1px solid var(--line); border-radius: 14px;
          padding: 22px; box-shadow: var(--card-shadow); display: flex; flex-direction: column; gap: 16px;
        }
        @media (max-width: 1080px) {
          .eb-split { grid-template-columns: 1fr; }
          .eb-list-pane { max-height: none; overflow: visible; padding-right: 0; }
          .eb-reader-pane { display: none; }
        }
      `}</style>

      {/* Page Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: "1.45rem", fontWeight: 750, letterSpacing: "-0.02em", color: "var(--ink)" }}>
            Your Emails
          </h1>
          <p style={{ margin: "3px 0 0", fontSize: "0.86rem", color: "var(--muted)" }}>
            Browse all synced emails across any date range ({totalMatching.toLocaleString()} found).
          </p>
        </div>
        {accounts.length === 0 && (
          <button type="button" className="primary-button" onClick={onConnectGmail} style={{ padding: "8px 16px", borderRadius: 9 }}>
            Connect Gmail
          </button>
        )}
      </div>

      {/* Filter Toolbar */}
      <div className="eb-toolbar">
        <div style={{ position: "relative", flex: "1 1 220px", minWidth: 180 }}>
          <Search
            size={15}
            style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }}
          />
          <input
            type="text"
            className="eb-input"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search subject, sender, or keywords…"
            style={{ width: "100%", paddingLeft: 32 }}
          />
        </div>

        {/* Date Presets */}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <Calendar size={14} style={{ color: "var(--muted)" }} />
          {(
            [
              ["all", "All Dates"],
              ["today", "Today"],
              ["7d", "7D"],
              ["30d", "30D"],
              ["custom", "Custom"],
            ] as Array<[DatePreset, string]>
          ).map(([key, label]) => (
            <button key={key} type="button" className="eb-chip" data-active={String(preset === key)} onClick={() => setPreset(key)}>
              {label}
            </button>
          ))}
        </div>

        {preset === "custom" && (
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <input type="date" className="eb-input" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} aria-label="From date" />
            <span style={{ color: "var(--muted)", fontSize: "0.8rem" }}>to</span>
            <input type="date" className="eb-input" value={customTo} onChange={(e) => setCustomTo(e.target.value)} aria-label="To date" />
          </div>
        )}

        {accounts.length > 1 && (
          <select className="eb-select" value={accountId} onChange={(e) => setAccountId(e.target.value)} aria-label="Filter by mailbox">
            <option value="">All Mailboxes</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {format_mailbox_display_name(
                  acc.email_address,
                  userSettings?.mailbox_settings?.[acc.id],
                  { include_email: true },
                )}
              </option>
            ))}
          </select>
        )}

        <select className="eb-select" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by type">
          <option value="all">All Types</option>
          <option value="important">Important</option>
          <option value="normal">Regular</option>
          <option value="promotional">Offers &amp; Promos</option>
        </select>

        <button type="button" className="eb-chip" data-active={String(onlyWhatsApp)} onClick={() => setOnlyWhatsApp((v) => !v)}>
          <MessageCircle size={12} /> Sent to WhatsApp
        </button>

        <button type="button" className="eb-chip" data-active={String(onlyActionItems)} onClick={() => setOnlyActionItems((v) => !v)}>
          <CheckCircle2 size={12} /> Has To-Dos
        </button>
      </div>

      {/* Master-Detail Content */}
      {loading ? (
        <div style={{ padding: 40, textAlign: "center", color: "var(--muted)", background: "var(--surface)", borderRadius: 14, border: "1px solid var(--line)" }}>
          Loading your emails…
        </div>
      ) : visibleItems.length === 0 ? (
        <div style={{ padding: 44, borderRadius: 14, border: "1px solid var(--line)", background: "var(--surface)", textAlign: "center" }}>
          <Inbox size={28} style={{ color: "var(--muted)", marginBottom: 10 }} />
          <h3 style={{ margin: "0 0 6px", color: "var(--ink)" }}>No emails match these filters</h3>
          <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--muted)" }}>
            Try selecting a wider date range or clearing your search filters.
          </p>
        </div>
      ) : (
        <div className="eb-split">
          {/* Left: Scrollable Email List */}
          <div className="eb-list-pane">
            {visibleItems.map((item) => {
              const isSelected = activeItem?.id === item.id;
              const rowRule = match_sender_priority_rules({
                sender_raw: item.sender_raw,
                vip_senders: vipSenders,
                ignore_keywords: ignoreKeywords,
              });
              return (
                <button
                  key={item.id}
                  type="button"
                  className="eb-row"
                  data-selected={String(isSelected)}
                  onClick={() => handleSelectRow(item)}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <strong style={{ color: "var(--ink)", fontSize: "0.86rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {item.sender_name}
                    </strong>
                    <span style={{ fontSize: "0.74rem", color: "var(--muted)", whiteSpace: "nowrap" }}>
                      {new Date(item.received_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                    </span>
                  </div>

                  <div style={{ fontWeight: 650, color: "var(--ink)", fontSize: "0.9rem", lineHeight: 1.3 }}>
                    {item.subject}
                  </div>

                  <div style={{ fontSize: "0.8rem", color: "var(--muted)", lineHeight: 1.4, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                    {item.summary_text || item.preview_text || "Open to read full email."}
                  </div>

                  <div style={{ display: "flex", gap: 7, flexWrap: "wrap", alignItems: "center", marginTop: 2 }}>
                    <span style={{ fontSize: "0.7rem", fontWeight: 650, padding: "2px 8px", borderRadius: 999, background: "var(--surface-muted)", color: "var(--ink)" }}>
                      {get_category_label(item.category)}
                    </span>
                    {rowRule.is_vip && (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 3,
                          fontSize: "0.7rem",
                          fontWeight: 700,
                          padding: "2px 8px",
                          borderRadius: 999,
                          background: "var(--brand-plum)",
                          color: "var(--brand-plum-text)",
                        }}
                      >
                        <Star size={10} fill="currentColor" /> VIP
                      </span>
                    )}
                    {rowRule.is_ignored_sender && (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 3,
                          fontSize: "0.7rem",
                          fontWeight: 700,
                          padding: "2px 8px",
                          borderRadius: 999,
                          background: "rgba(184, 59, 49, 0.14)",
                          color: "#b83b31",
                        }}
                      >
                        <Ban size={10} /> Ignored
                      </span>
                    )}
                    {item.summary_text && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: "0.72rem", color: "var(--brand-plum)", fontWeight: 600 }}>
                        <Sparkles size={11} /> Summary
                      </span>
                    )}
                    {item.whatsapp_sent && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: "0.72rem", color: "var(--success)", fontWeight: 600 }}>
                        <MessageCircle size={11} /> WhatsApp
                      </span>
                    )}
                  </div>
                </button>
              );
            })}

            {hasMore && (
              <button
                type="button"
                className="secondary-button"
                disabled={loadingMore}
                onClick={() => void fetchEmails(true, nextCursor)}
                style={{ alignSelf: "center", marginTop: 6, padding: "9px 18px", borderRadius: 9, display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 650, fontSize: "0.82rem" }}
              >
                <ChevronDown size={15} />
                <span>{loadingMore ? "Loading older emails…" : "Load older emails"}</span>
              </button>
            )}
          </div>

          {/* Right: Sticky Desktop Live Reader Pane */}
          {activeItem && (() => {
            const activeRule = match_sender_priority_rules({
              sender_raw: activeItem.sender_raw,
              vip_senders: vipSenders,
              ignore_keywords: ignoreKeywords,
            });
            const senderEmail = activeRule.sender_email || extract_sender_email(activeItem.sender_raw);
            return (
            <article className="eb-reader-pane" aria-label="Selected email details">
              {/* Subject & Quick Actions */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", paddingBottom: 14, borderBottom: "1px solid var(--line)" }}>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.08em", color: "var(--eyebrow)", textTransform: "uppercase" }}>
                      {get_category_label(activeItem.category)}
                    </span>
                    {activeRule.is_vip && (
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
                    {activeRule.is_ignored_sender && (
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
                  <h2 style={{ margin: "4px 0 0", fontSize: "1.18rem", fontWeight: 750, color: "var(--ink)", lineHeight: 1.3 }}>
                    {decode_html_entities(activeItem.subject)}
                  </h2>
                </div>
                {(() => {
                  const matchedAccount = accounts.find((a) => a.id === activeItem.account_id);
                  const openTarget = build_webmail_open_url({
                    providerMessageId: activeItem.provider_message_id,
                    threadId: activeItem.thread_id,
                    mailboxEmail: activeItem.mailbox_email || matchedAccount?.email_address,
                    provider: matchedAccount?.provider,
                    grantedScopes: matchedAccount?.granted_scopes,
                    subject: activeItem.subject,
                  });
                  if (!openTarget) return null;
                  return (
                    <a
                      href={openTarget.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="primary-button"
                      style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: "0.8rem", fontWeight: 700, padding: "7px 12px", borderRadius: 8, textDecoration: "none" }}
                    >
                      <Mail size={13} />
                      <span>{openTarget.label}</span>
                      <ArrowUpRight size={13} />
                    </a>
                  );
                })()}
              </div>

              {/* Metadata + 1-Click VIP / Ignore Sender Toggles */}
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "12px 14px", borderRadius: 10, background: "var(--surface-muted)" }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: "0.8rem" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--ink)", fontWeight: 650 }}>
                    <User size={13} /> {activeItem.sender_raw}
                  </span>
                  <span style={{ color: "var(--muted)" }}>
                    {new Date(activeItem.received_at).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                    {(() => {
                      const matchedAcc = accounts.find((a) => a.id === activeItem.account_id);
                      const label = format_mailbox_display_name(
                        matchedAcc?.email_address || activeItem.mailbox_email,
                        userSettings?.mailbox_settings?.[activeItem.account_id],
                        { include_email: true },
                      );
                      return label ? ` · via ${label}` : "";
                    })()}
                  </span>
                </div>

                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    aria-pressed={activeRule.is_vip}
                    className={activeRule.is_vip ? undefined : "secondary-button"}
                    disabled={ruleSaving || !senderEmail}
                    style={{
                      padding: "5px 11px",
                      borderRadius: 7,
                      fontSize: "0.75rem",
                      fontWeight: 700,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      cursor: ruleSaving ? "not-allowed" : "pointer",
                      ...(activeRule.is_vip
                        ? {
                            background: "var(--brand-plum)",
                            color: "var(--brand-plum-text)",
                            border: "1px solid var(--brand-plum)",
                          }
                        : {}),
                    }}
                    onClick={() =>
                      setPendingRule({
                        kind: activeRule.is_vip ? "remove_vip" : "add_vip",
                        value: senderEmail,
                        matchedEntry: activeRule.matched_vip_entry,
                      })
                    }
                  >
                    <Star size={12} fill={activeRule.is_vip ? "currentColor" : "none"} />
                    <span>{activeRule.is_vip ? "VIP Sender" : "Mark VIP"}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={activeRule.is_ignored_sender}
                    className={activeRule.is_ignored_sender ? undefined : "secondary-button"}
                    disabled={ruleSaving || !senderEmail}
                    style={{
                      padding: "5px 11px",
                      borderRadius: 7,
                      fontSize: "0.75rem",
                      fontWeight: 700,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      cursor: ruleSaving ? "not-allowed" : "pointer",
                      ...(activeRule.is_ignored_sender
                        ? {
                            background: "rgba(184, 59, 49, 0.14)",
                            color: "#b83b31",
                            border: "1px solid rgba(184, 59, 49, 0.38)",
                          }
                        : {}),
                    }}
                    onClick={() =>
                      setPendingRule({
                        kind: activeRule.is_ignored_sender ? "remove_ignore" : "add_ignore",
                        value: senderEmail,
                        matchedEntry: activeRule.matched_ignore_entry,
                      })
                    }
                  >
                    <Ban size={12} />
                    <span>{activeRule.is_ignored_sender ? "Sender Ignored" : "Ignore Sender"}</span>
                  </button>
                </div>
              </div>

              {/* Inline feedback banner directly below the sender bar so it is always visible */}
              {ruleFeedback && (
                <div
                  role="status"
                  aria-live="polite"
                  style={{
                    padding: "10px 13px",
                    borderRadius: 10,
                    background: ruleFeedback.kind === "ok" ? "var(--priority-surface)" : "rgba(184, 59, 49, 0.12)",
                    border: `1px solid ${ruleFeedback.kind === "ok" ? "var(--priority-line)" : "rgba(184, 59, 49, 0.35)"}`,
                    color: ruleFeedback.kind === "ok" ? "var(--ink)" : "#b83b31",
                    fontSize: "0.82rem",
                    fontWeight: 600,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                    {ruleFeedback.kind === "ok" ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                    <span>{ruleFeedback.text}</span>
                  </span>
                  <button
                    type="button"
                    aria-label="Dismiss status message"
                    onClick={() => setRuleFeedback(null)}
                    style={{ border: 0, background: "transparent", color: "inherit", padding: 2, cursor: "pointer" }}
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              {/* Smart Summary & Action Items */}
              {activeItem.summary_text && (
                <div style={{ padding: 16, borderRadius: 12, background: "var(--priority-surface)", border: "1px solid var(--priority-line)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.82rem", fontWeight: 700, color: "var(--brand-plum)", marginBottom: 8 }}>
                    <Sparkles size={14} /> Smart Summary
                  </div>
                  <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--ink)", lineHeight: 1.55 }}>
                    {activeItem.summary_text}
                  </p>
                  {activeItem.action_items.length > 0 && (
                    <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--priority-line)" }}>
                      <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--ink)", marginBottom: 6 }}>Things To Do</div>
                      <ul style={{ margin: 0, paddingLeft: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 6 }}>
                        {activeItem.action_items.map((act, idx) => (
                          <li key={idx} style={{ display: "flex", alignItems: "flex-start", gap: 7, fontSize: "0.83rem", color: "var(--ink)" }}>
                            <CheckCircle2 size={14} style={{ color: "var(--success)", flexShrink: 0, marginTop: 2 }} />
                            <span>
                              <strong>{decode_html_entities(act.action)}</strong>
                              {act.deadline && act.deadline !== "None" && (
                                <span style={{ color: "var(--muted)" }}> (Due: {decode_html_entities(act.deadline)})</span>
                              )}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* Clean Sanitized Message Body (Zero raw JSON / developer views) */}
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.82rem", fontWeight: 700, color: "var(--muted)", marginBottom: 8 }}>
                  <FileText size={14} /> Clean Message
                </div>
                <div
                  style={{
                    padding: 16,
                    borderRadius: 12,
                    border: "1px solid var(--line)",
                    background: "var(--canvas)",
                    color: "var(--ink)",
                    fontSize: "0.86rem",
                    lineHeight: 1.65,
                    whiteSpace: "pre-line",
                    wordBreak: "break-word",
                  }}
                >
                  {activeItem.clean_body || activeItem.preview_text || "(No content available)"}
                </div>
              </div>
            </article>
            );
          })()}
        </div>
      )}

      {/* Confirmation Modal for 1-Click VIP / Ignore Rule */}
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
            ? `Always treat emails from "${pendingRule.value}" as important and send instant WhatsApp alerts? If this sender was ignored, they will be removed from your Ignored list.`
            : pendingRule?.kind === "remove_vip"
              ? `Stop giving "${pendingRule.value}" VIP priority? Future emails from this sender will follow your normal summary rules.`
              : pendingRule?.kind === "add_ignore"
                ? `Automatically skip future emails from "${pendingRule.value}" so they don't alert you or use your email allowance? If this sender was VIP, they will be removed from your VIP list.`
                : `Allow future emails from "${pendingRule?.value || ""}" to be summarized normally again?`
        }
        confirmLabel="Confirm"
        cancelLabel="Cancel"
        isDestructive={pendingRule?.kind === "add_ignore" || pendingRule?.kind === "remove_vip"}
        isLoading={ruleSaving}
        icon={pendingRule?.kind.includes("vip") ? <Star size={20} /> : <Ban size={20} />}
        onConfirm={() => void applySenderRule()}
        onClose={() => setPendingRule(null)}
      />
    </div>
  );
}
