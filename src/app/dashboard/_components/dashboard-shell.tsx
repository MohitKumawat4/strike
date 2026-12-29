/* ══════ The Dashboard Shell feature starts here ══════ */
"use client";
import type { DashboardCounts } from "@/common/types/domain";
import type { PipelineControls } from "@/common/pipeline-controls";

import Link from "next/link";
import localFont from "next/font/local";
import { AnimatePresence, motion } from "framer-motion";
import { DashboardBrand } from "./dashboard-brand";
import styles from "./dashboard-shell.module.css";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "@/app/theme-provider";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Blocks,
  Building2,
  CheckCircle2,
  ChevronDown,
  Compass,
  Eye,
  EyeOff,
  ExternalLink,
  FileText,
  Globe,
  Inbox,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  Menu,
  MessageCircle,
  Moon,
  Plus,
  Search,
  Server,
  Settings2,
  ShieldCheck,
  Sparkles,
  Sun,
  User,
  X,
} from "lucide-react";

import { createSupabaseBrowserClient } from "@/database/supabase/browser";
import {
  format_mailbox_display_name,
  IMAP_PRESETS,
  type ImapPresetKey,
  type MailboxSettingsMap,
} from "@/shared/labels";
import { MessageDetailDrawer } from "./message-detail-drawer";
import { ConfirmModal } from "./confirm-modal";
import { TopNoticeStrip } from "@/app/_components/top-notice-strip";

/* Single-purpose V2 Client Dashboard tabs (6 focused tabs + Header Updates Drawer) */
import { HomeStatusTab } from "./tabs/home-status-tab";
import { EmailsBrowserTab } from "./tabs/emails-browser-tab";
import { SummaryDigestsTab } from "./tabs/processing-tab";
import { MiniAppsTab } from "./tabs/templates-tab";
import { NotificationsTab } from "./tabs/notifications-tab";
import { AccountsTab } from "./tabs/accounts-tab";
import { SettingsTab } from "./tabs/settings-tab";
import { AccountPlanTab } from "./tabs/overview-tab";

const dashboardFont = localFont({ src: "../../_fonts/geist-latin.woff2", display: "swap", variable: "--font-dashboard" });

/* ——————————————————————————————————————————————
 * Shared types exported for use by tab components
 * —————————————————————————————————————————————— */
export type ConnectedAccount = {
  id: string;
  provider: string;
  email_address: string;
  connection_status: string;
  last_successful_sync_at: string | null;
  created_at?: string;
  granted_scopes?: string[];
  history_id?: string;
};

export type EmailMessage = {
  id: string;
  account_id: string;
  provider_message_id?: string;
  thread_id?: string | null;
  subject: string;
  snippet?: string;
  body_text?: string;
  body_html?: string;
  sender?: { raw?: string };
  recipients?: Array<{ raw?: string }>;
  received_at: string | null;
  processing_status?: string;
  delivery_status?: string;
  ai_category?: string;
  ai_importance?: number;
  ai_reason?: string;
  summary?: {
    summary_text: string;
    extracted_items?: Array<{
      action: string;
      deadline?: string;
      assignee?: string;
    }>;
  };
};

export type ProcessingJob = {
  result?: { metadata?: { reason?: string } } | null;
  id: string;
  message_id: string;
  stage: string;
  status: string;
  current_stage?: string;
  attempts?: number;
  attempt_count?: number;
  started_at?: string;
  completed_at?: string;
};

export type CustomPriorityRules = {
  instructions?: string;
  vipSenders?: string[];
  ignoreKeywords?: string[];
};

export type UserSettings = {
  pipeline?: PipelineControls;
  importance_threshold?: number;
  raw_body_retention_days?: number;
  notify_on_important?: boolean;
  notify_on_failure?: boolean;
  whatsapp_destination?: string | null;
  custom_priority_rules?: CustomPriorityRules;
  disable_processing?: boolean;
  window_status?: "OPEN" | "CLOSED";
  window_expires_at?: string | null;
  summary_style?: "brief" | "standard" | "detailed";
  include_action_items?: boolean;
  include_gmail_labels?: boolean;
  quiet_hours?: {
    enabled: boolean;
    start: string;
    end: string;
    briefing_time: string;
  };
  mini_app_interests?: string[];
  digest_schedule?: "manual" | "daily" | "every_2d" | "weekly";
  digest_default_period?: "1d" | "2d" | "7d" | "important";
  last_digest_sent_at?: string | null;
  mailbox_settings?: MailboxSettingsMap;
};

/* Classic, Familiar Utility Dashboard Sidebar Tabs */
type TabKey = "overview" | "messages" | "digests" | "mini_apps" | "settings" | "accounts" | "account";

const WORKSPACE_NAV_ITEMS: { key: TabKey; label: string; icon: typeof Inbox; count?: boolean; pill?: string }[] = [
  { key: "overview", label: "Home", icon: LayoutDashboard },
  { key: "messages", label: "Emails", icon: Inbox, count: true },
  { key: "digests", label: "Summary Digests", icon: FileText },
  { key: "mini_apps", label: "Mini Apps", icon: Blocks, pill: "Soon" },
];

const SETUP_NAV_ITEMS: { key: TabKey; label: string; icon: typeof Inbox; count?: boolean; pill?: string }[] = [
  { key: "accounts", label: "Mailboxes", icon: Mail },
  { key: "settings", label: "Settings", icon: Settings2 },
  { key: "account", label: "Account & Plan", icon: User },
];

const ALL_NAV_ITEMS = [...WORKSPACE_NAV_ITEMS, ...SETUP_NAV_ITEMS];

/* Deterministic 4-point vector sparkle bursts from the top, left side, and right side of the trial celebration card */
const TRIAL_SPARKLE_PARTICLES: Array<{
  id: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  size: number;
  delay: number;
  color: string;
  rotate: number;
}> = [
  // Top burst (fanning upward & outward from top edge)
  { id: "t1", startX: -90, startY: -130, endX: -165, endY: -245, size: 18, delay: 0.02, color: "#d6f58a", rotate: 65 },
  { id: "t2", startX: -48, startY: -140, endX: -92, endY: -270, size: 14, delay: 0.08, color: "#f5c451", rotate: -55 },
  { id: "t3", startX: -12, startY: -145, endX: -22, endY: -285, size: 22, delay: 0.0, color: "#d6f58a", rotate: 90 },
  { id: "t4", startX: 24, startY: -145, endX: 46, endY: -278, size: 16, delay: 0.06, color: "#8fe388", rotate: 45 },
  { id: "t5", startX: 62, startY: -138, endX: 118, endY: -262, size: 20, delay: 0.04, color: "#f5c451", rotate: -80 },
  { id: "t6", startX: 104, startY: -128, endX: 182, endY: -238, size: 15, delay: 0.11, color: "#d6f58a", rotate: 70 },
  { id: "t7", startX: -130, startY: -118, endX: -220, endY: -215, size: 13, delay: 0.14, color: "#c996e8", rotate: -40 },
  { id: "t8", startX: 134, startY: -118, endX: 226, endY: -212, size: 14, delay: 0.13, color: "#8fe388", rotate: 50 },
  // Left-side burst (shooting outward from left edge)
  { id: "l1", startX: -195, startY: -85, endX: -325, endY: -145, size: 19, delay: 0.03, color: "#d6f58a", rotate: -75 },
  { id: "l2", startX: -205, startY: -42, endX: -348, endY: -74, size: 15, delay: 0.09, color: "#f5c451", rotate: 60 },
  { id: "l3", startX: -208, startY: 0, endX: -356, endY: -8, size: 21, delay: 0.01, color: "#8fe388", rotate: -95 },
  { id: "l4", startX: -205, startY: 44, endX: -338, endY: 62, size: 16, delay: 0.07, color: "#d6f58a", rotate: 45 },
  { id: "l5", startX: -195, startY: 88, endX: -312, endY: 132, size: 14, delay: 0.12, color: "#c996e8", rotate: -60 },
  { id: "l6", startX: -188, startY: -112, endX: -288, endY: -190, size: 13, delay: 0.16, color: "#f5c451", rotate: 85 },
  // Right-side burst (shooting outward from right edge)
  { id: "r1", startX: 195, startY: -85, endX: 328, endY: -145, size: 19, delay: 0.03, color: "#f5c451", rotate: 75 },
  { id: "r2", startX: 205, startY: -42, endX: 350, endY: -72, size: 16, delay: 0.08, color: "#d6f58a", rotate: -60 },
  { id: "r3", startX: 208, startY: 2, endX: 358, endY: -6, size: 22, delay: 0.01, color: "#d6f58a", rotate: 95 },
  { id: "r4", startX: 205, startY: 46, endX: 340, endY: 66, size: 15, delay: 0.07, color: "#8fe388", rotate: -45 },
  { id: "r5", startX: 195, startY: 90, endX: 314, endY: 134, size: 14, delay: 0.12, color: "#f5c451", rotate: 60 },
  { id: "r6", startX: 188, startY: -112, endX: 292, endY: -188, size: 13, delay: 0.15, color: "#c996e8", rotate: -85 },
];

/* ——————————————————————————————————————————————
 * Global Search Modal / Command Palette Component
 * —————————————————————————————————————————————— */
type GlobalSearchModalProps = {
  isOpen: boolean;
  onClose: () => void;
  messages: EmailMessage[];
  accounts: ConnectedAccount[];
  mailboxSettings?: MailboxSettingsMap;
  onNavigateToTab: (tabKey: TabKey) => void;
  onSelectMessage: (msg: EmailMessage) => void;
  onConnectGmail: () => void;
  onToggleTheme: () => void;
  currentTheme: string;
};

type TabSearchResult = {
  id: string;
  type: "tab";
  tabKey: TabKey;
  title: string;
  subtitle: string;
  icon: typeof LayoutDashboard;
  badge?: string;
};

type PageSearchResult = {
  id: string;
  type: "page";
  url: string;
  title: string;
  subtitle: string;
  icon: typeof Compass;
};

type ActionSearchResult = {
  id: string;
  type: "action";
  title: string;
  subtitle: string;
  icon: typeof Sparkles;
  action: () => void;
};

type EmailSearchResult = {
  id: string;
  type: "email";
  message: EmailMessage;
  title: string;
  sender: string;
  date: string;
  category?: string;
  importance?: number;
  mailbox: string;
};

type SearchResultItem =
  | TabSearchResult
  | PageSearchResult
  | ActionSearchResult
  | EmailSearchResult;

const NAVIGATION_TABS_LIST: Array<{
  key: TabKey;
  title: string;
  subtitle: string;
  icon: typeof LayoutDashboard;
}> = [
  { key: "overview", title: "Home", subtitle: "Quick shortcuts, main switches, trial status & latest highlights", icon: LayoutDashboard },
  { key: "messages", title: "Emails", subtitle: "Browse, search & read emails from any date", icon: Inbox },
  { key: "digests", title: "Summary Digests", subtitle: "Send 1-day, 2-day, or 7-day WhatsApp email summaries", icon: FileText },
  { key: "mini_apps", title: "Mini Apps", subtitle: "Upcoming Bill Radar, Travel Tracker, OTP Vault & Reply Drafts", icon: Blocks },
  { key: "accounts", title: "Mailboxes", subtitle: "Connect, sync, or remove your email accounts", icon: Mail },
  { key: "settings", title: "Settings", subtitle: "WhatsApp number, to-do list switch, quiet hours & important contacts", icon: Settings2 },
  { key: "account", title: "Account & Plan", subtitle: "Profile, 7-day trial, appearance, password & sign out", icon: User },
];

const STATIC_PAGES_LIST = [
  { url: "/pricing", title: "Plans & Pricing", subtitle: "7-Day Free Trial and upcoming plans", icon: Compass },
  { url: "/privacy", title: "Privacy Policy", subtitle: "How your data is protected", icon: Compass },
  { url: "/terms", title: "Terms of Service", subtitle: "Strike service terms", icon: Compass },
  { url: "/", title: "Strike Home", subtitle: "Public home page", icon: Compass },
];

function GlobalSearchModal({
  isOpen,
  onClose,
  messages,
  accounts,
  mailboxSettings,
  onNavigateToTab,
  onSelectMessage,
  onConnectGmail,
  onToggleTheme,
  currentTheme,
}: GlobalSearchModalProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const accountMap = useMemo(
    () =>
      new Map(
        accounts.map((a) => [
          a.id,
          format_mailbox_display_name(a.email_address, mailboxSettings?.[a.id], {
            include_email: true,
          }),
        ]),
      ),
    [accounts, mailboxSettings],
  );

  useEffect(() => {
    if (isOpen) {
      setQuery("");
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();

    // 1. Navigation Tabs
    const matchedTabs: TabSearchResult[] = NAVIGATION_TABS_LIST.filter((tab) => {
      if (!q) return true;
      return tab.title.toLowerCase().includes(q) || tab.subtitle.toLowerCase().includes(q) || tab.key.includes(q);
    }).map((tab) => ({
      id: `tab-${tab.key}`,
      type: "tab" as const,
      tabKey: tab.key,
      title: tab.title,
      subtitle: tab.subtitle,
      icon: tab.icon,
      badge: tab.key === "messages" && messages.length > 0 ? `${messages.length}` : undefined,
    }));

    // 2. Static Pages
    const matchedPages: PageSearchResult[] = STATIC_PAGES_LIST.filter((page) => {
      if (!q) return false;
      return page.title.toLowerCase().includes(q) || page.subtitle.toLowerCase().includes(q) || page.url.includes(q);
    }).map((page) => ({
      id: `page-${page.url}`,
      type: "page" as const,
      url: page.url,
      title: page.title,
      subtitle: page.subtitle,
      icon: page.icon,
    }));

    // 3. Quick Actions
    const quickActions: ActionSearchResult[] = [
      {
        id: "action-connect",
        type: "action" as const,
        title: "Connect New Gmail Account",
        subtitle: "Add another Gmail inbox to Strike",
        icon: Plus,
        action: onConnectGmail,
      },
      {
        id: "action-theme",
        type: "action" as const,
        title: currentTheme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme",
        subtitle: "Toggle dashboard interface color scheme",
        icon: currentTheme === "dark" ? Sun : Moon,
        action: onToggleTheme,
      },
      {
        id: "action-priority-rules",
        type: "action" as const,
        title: "Customize VIP Senders & Rules",
        subtitle: "Set important senders, ignored words & Quiet Hours",
        icon: Sparkles,
        action: () => onNavigateToTab("settings"),
      },
    ].filter((action) => {
      if (!q) return true;
      return action.title.toLowerCase().includes(q) || action.subtitle.toLowerCase().includes(q);
    });

    // 4. Matching Emails (auto-suggests after 3 letters or 2+)
    let matchedEmails: EmailSearchResult[] = [];
    if (q.length >= 2) {
      matchedEmails = messages
        .filter((msg) => {
          const subject = msg.subject?.toLowerCase() || "";
          const sender = msg.sender?.raw?.toLowerCase() || "";
          const snippet = msg.snippet?.toLowerCase() || "";
          const category = msg.ai_category?.toLowerCase() || "";
          const reason = msg.ai_reason?.toLowerCase() || "";
          const actionItems = (msg.summary?.extracted_items || []).map((i) => i.action.toLowerCase()).join(" ");

          return (
            subject.includes(q) ||
            sender.includes(q) ||
            snippet.includes(q) ||
            category.includes(q) ||
            reason.includes(q) ||
            actionItems.includes(q)
          );
        })
        .slice(0, 8)
        .map((msg) => ({
          id: `email-${msg.id}`,
          type: "email" as const,
          message: msg,
          title: msg.subject || "(No Subject)",
          sender: msg.sender?.raw?.split("<")[0]?.trim() || msg.sender?.raw || "Unknown Sender",
          date: msg.received_at
            ? new Date(msg.received_at).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
              })
            : "—",
          category: msg.ai_category,
          importance: msg.ai_importance,
          mailbox: accountMap.get(msg.account_id) || "Connected inbox",
        }));
    }

    return {
      tabs: matchedTabs,
      pages: matchedPages,
      actions: quickActions,
      emails: matchedEmails,
      allFlat: [...matchedTabs, ...matchedPages, ...quickActions, ...matchedEmails] as SearchResultItem[],
    };
  }, [query, messages, currentTheme, accountMap, onConnectGmail, onToggleTheme, onNavigateToTab]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % Math.max(1, results.allFlat.length));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + results.allFlat.length) % Math.max(1, results.allFlat.length));
      } else if (e.key === "Enter") {
        e.preventDefault();
        const selected = results.allFlat[selectedIndex];
        if (selected) {
          handleExecuteItem(selected);
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, selectedIndex, results.allFlat]);

  function handleExecuteItem(item: SearchResultItem) {
    if (item.type === "tab") {
      onNavigateToTab(item.tabKey);
      onClose();
    } else if (item.type === "page") {
      router.push(item.url);
      onClose();
    } else if (item.type === "action") {
      item.action();
      onClose();
    } else if (item.type === "email") {
      onSelectMessage(item.message);
      onClose();
    }
  }

  if (!isOpen) return null;

  let flatCounter = 0;

  return (
    <div className="global-search-backdrop" onClick={onClose}>
      <div className="global-search-modal" onClick={(e) => e.stopPropagation()}>
        {/* Search Header */}
        <div className="global-search-header">
          <Search size={18} className="global-search-icon" />
          <input
            ref={inputRef}
            type="text"
            className="global-search-input"
            placeholder="Search tabs, emails, VIP rules (type 3 letters for auto-suggestions)…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              className="global-search-clear"
              onClick={() => setQuery("")}
              aria-label="Clear query"
            >
              <X size={14} />
            </button>
          )}
          <kbd className="global-search-kbd">ESC</kbd>
        </div>

        {/* Results Body */}
        <div className="global-search-body">
          {query.length > 0 && query.length < 3 && (
            <div className="global-search-hint">
              <Sparkles size={13} />
              <span>Type at least 3 letters for instant deep inbox search & email suggestions</span>
            </div>
          )}

          {/* 1. Emails */}
          {results.emails.length > 0 && (
            <div className="global-search-section">
              <div className="global-search-section-title">
                <span>INBOX EMAILS & INTELLIGENCE</span>
                <span className="global-search-section-count">{results.emails.length} matches</span>
              </div>
              {results.emails.map((item) => {
                const currentIndex = flatCounter++;
                const isSelected = selectedIndex === currentIndex;
                const msg = item.message;

                return (
                  <div
                    key={item.id}
                    className={`global-search-item ${isSelected ? "selected" : ""}`}
                    onClick={() => handleExecuteItem(item)}
                    onMouseEnter={() => setSelectedIndex(currentIndex)}
                  >
                    <div className="global-search-item-avatar">
                      {(item.sender || "?")[0].toUpperCase()}
                    </div>
                    <div className="global-search-item-info">
                      <div className="global-search-item-top">
                        <span className="global-search-item-sender">{item.sender}</span>
                        <span className="global-search-item-date">{item.date}</span>
                      </div>
                      <div className="global-search-item-subject">
                        {item.title}
                      </div>
                      {msg.snippet && (
                        <div className="global-search-item-snippet">
                          {msg.snippet}
                        </div>
                      )}
                    </div>

                    <div className="global-search-item-badge-wrap">
                      {item.category && (
                        <span
                          className={`status-badge ${
                            item.category === "important"
                              ? "badge-success"
                              : item.category === "promotional"
                              ? "badge-waiting"
                              : item.category === "spam"
                              ? "badge-error"
                              : "badge-processing"
                          }`}
                          style={{ fontSize: "10.5px", padding: "1px 6px" }}
                        >
                          {item.category}
                        </span>
                      )}
                      <ArrowRight size={14} className="global-search-item-arrow" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 2. Tabs */}
          {results.tabs.length > 0 && (
            <div className="global-search-section">
              <div className="global-search-section-title">
                <span>NAVIGATION TABS</span>
              </div>
              {results.tabs.map((item) => {
                const currentIndex = flatCounter++;
                const isSelected = selectedIndex === currentIndex;
                const Icon = item.icon;

                return (
                  <div
                    key={item.id}
                    className={`global-search-item ${isSelected ? "selected" : ""}`}
                    onClick={() => handleExecuteItem(item)}
                    onMouseEnter={() => setSelectedIndex(currentIndex)}
                  >
                    <div className="global-search-item-icon-box">
                      <Icon size={16} />
                    </div>
                    <div className="global-search-item-info">
                      <div className="global-search-item-title">{item.title}</div>
                      <div className="global-search-item-subtitle">{item.subtitle}</div>
                    </div>
                    {item.badge && (
                      <span className="global-search-item-count">{item.badge}</span>
                    )}
                    <ArrowRight size={14} className="global-search-item-arrow" />
                  </div>
                );
              })}
            </div>
          )}

          {/* 3. Pages */}
          {results.pages.length > 0 && (
            <div className="global-search-section">
              <div className="global-search-section-title">
                <span>PAGES</span>
              </div>
              {results.pages.map((item) => {
                const currentIndex = flatCounter++;
                const isSelected = selectedIndex === currentIndex;
                const Icon = item.icon;

                return (
                  <div
                    key={item.id}
                    className={`global-search-item ${isSelected ? "selected" : ""}`}
                    onClick={() => handleExecuteItem(item)}
                    onMouseEnter={() => setSelectedIndex(currentIndex)}
                  >
                    <div className="global-search-item-icon-box">
                      <Icon size={16} />
                    </div>
                    <div className="global-search-item-info">
                      <div className="global-search-item-title">{item.title}</div>
                      <div className="global-search-item-subtitle">{item.subtitle}</div>
                    </div>
                    <ExternalLink size={13} className="global-search-item-arrow" />
                  </div>
                );
              })}
            </div>
          )}

          {/* 4. Quick Actions */}
          {results.actions.length > 0 && (
            <div className="global-search-section">
              <div className="global-search-section-title">
                <span>QUICK ACTIONS</span>
              </div>
              {results.actions.map((item) => {
                const currentIndex = flatCounter++;
                const isSelected = selectedIndex === currentIndex;
                const Icon = item.icon;

                return (
                  <div
                    key={item.id}
                    className={`global-search-item ${isSelected ? "selected" : ""}`}
                    onClick={() => handleExecuteItem(item)}
                    onMouseEnter={() => setSelectedIndex(currentIndex)}
                  >
                    <div className="global-search-item-icon-box" style={{ background: "rgba(80, 45, 85, 0.08)", color: "var(--brand-plum)" }}>
                      <Icon size={16} />
                    </div>
                    <div className="global-search-item-info">
                      <div className="global-search-item-title">{item.title}</div>
                      <div className="global-search-item-subtitle">{item.subtitle}</div>
                    </div>
                    <ArrowRight size={14} className="global-search-item-arrow" />
                  </div>
                );
              })}
            </div>
          )}

          {results.allFlat.length === 0 && (
            <div className="global-search-empty">
              <Search size={32} strokeWidth={1.5} />
              <p>No results found for &ldquo;{query}&rdquo;</p>
              <small>Try searching for a tab name, sender email, or keyword.</small>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="global-search-footer">
          <div className="global-search-footer-hint">
            <span>Navigate</span>
            <kbd>↑</kbd>
            <kbd>↓</kbd>
          </div>
          <div className="global-search-footer-hint">
            <span>Select</span>
            <kbd>↵</kbd>
          </div>
          <div className="global-search-footer-hint">
            <span>Close</span>
            <kbd>ESC</kbd>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ——————————————————————————————————————————————
 * DashboardShell Props — all data is server-fetched
 * and passed down as serialized props
 * —————————————————————————————————————————————— */
type DashboardShellProps = {
  email: string;
  fullName?: string;
  accounts?: ConnectedAccount[];
  receivedCount?: number;
  importantCount?: number;
  messages?: EmailMessage[];
  processingJobs?: ProcessingJob[];
  userSettings?: UserSettings | null;
  counts?: DashboardCounts;
  initialTab?: TabKey;
  microsoftOAuthReady?: boolean;
  aiResults?: Array<{
    message_id: string;
    category: string;
    importance: number | string;
    confidence: number | string;
    reason: string;
  }>;
};

export function DashboardShell({
  email,
  fullName = "",
  accounts = [],
  receivedCount = 0,
  importantCount: _importantCount = 0,
  messages = [],
  processingJobs: _processingJobs = [],
  userSettings = null,
  initialTab = "overview",
  counts,
  microsoftOAuthReady = false,
}: DashboardShellProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { resolvedTheme, setTheme } = useTheme();

  /* Active sidebar tab — defaults to Home (overview) */
  const [activeTab, setActiveTab] = useState<TabKey>(initialTab);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [isUpdatesOpen, setIsUpdatesOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [is_sign_out_modal_open, set_is_sign_out_modal_open] = useState(false);
  const [banner, setBanner] = useState<{ type: "error" | "success"; text: string } | null>(null);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const mobileNavRef = useRef<HTMLDivElement>(null);
  const mobileNavToggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isMobileNavOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const drawer = mobileNavRef.current;
    const toggle = mobileNavToggleRef.current;
    const focusable = () => Array.from(drawer?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), [tabindex="0"]') ?? []);
    focusable()[0]?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); setIsMobileNavOpen(false); }
      if (event.key === "Tab") {
        const elements = focusable();
        const first = elements[0];
        const last = elements[elements.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    const breakpoint = window.matchMedia("(min-width: 769px)");
    const onBreakpoint = () => { if (breakpoint.matches) setIsMobileNavOpen(false); };
    document.addEventListener("keydown", onKeyDown);
    breakpoint.addEventListener("change", onBreakpoint);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      breakpoint.removeEventListener("change", onBreakpoint);
      toggle?.focus();
    };
  }, [isMobileNavOpen]);

  /* Global Search State & Selected Email Drawer */
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [selectedGlobalMessage, setSelectedGlobalMessage] = useState<EmailMessage | null>(null);

  const [currentUserSettings, setCurrentUserSettings] = useState<UserSettings | null>(userSettings);
  const [connectPromptSnoozed, setConnectPromptSnoozed] = useState(false);

  /* Multi-Provider Mailbox Onboarding Modal State */
  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false);
  const [connectModalStep, setConnectModalStep] = useState<"choose" | "imap">("choose");
  const [imapPreset, setImapPreset] = useState<ImapPresetKey>("hostinger");
  const [imapEmail, setImapEmail] = useState("");
  const [imapPassword, setImapPassword] = useState("");
  const [showImapPassword, setShowImapPassword] = useState(false);
  const [imapHost, setImapHost] = useState(IMAP_PRESETS.hostinger.host);
  const [imapPort, setImapPort] = useState("993");
  const [showAdvancedImap, setShowAdvancedImap] = useState(false);
  const [imapSubmitting, setImapSubmitting] = useState(false);
  const [imapFeedback, setImapFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  /* Celebratory 7-Day Free Trial Claimed Popup State (fires once user connects first mailbox) */
  const [isTrialCelebrationOpen, setIsTrialCelebrationOpen] = useState(false);
  const [celebratedMailbox, setCelebratedMailbox] = useState<string>("");

  /* Option B: 2-Step Interactive Spotlight Tour (1. Connect Mail -> 2. WhatsApp Number) */
  const [spotlightStep, setSpotlightStep] = useState<"connect_mail" | "whatsapp_number" | null>(null);
  const [spotlightRect, setSpotlightRect] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({ width: 1280, height: 800 });

  const tourStorageKey = `strike_spotlight_tour_done_${(email || "user").toLowerCase()}`;

  const dismissSpotlightTour = useCallback(() => {
    setSpotlightStep(null);
    setSpotlightRect(null);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(tourStorageKey, "1");
    }
  }, [tourStorageKey]);

  const startSpotlightStep = useCallback((step: "connect_mail" | "whatsapp_number") => {
    if (step === "whatsapp_number") {
      setActiveTab("settings");
    }
    setSpotlightStep(step);
  }, []);

  const triggerTrialCelebrationIfFirstTime = useCallback(
    (connectedAddress?: string | null, forceShow = false) => {
      if (typeof window === "undefined") return;
      const storageKey = `strike_7d_trial_claimed_${(email || "user").toLowerCase()}`;
      const alreadyClaimed = window.localStorage.getItem(storageKey) === "1";
      if (!forceShow && alreadyClaimed) return;
      window.localStorage.setItem(storageKey, "1");
      if (connectedAddress) {
        setCelebratedMailbox(connectedAddress);
      }
      setIsTrialCelebrationOpen(true);
    },
    [email],
  );

  useEffect(() => {
    setCurrentUserSettings(userSettings);
  }, [userSettings]);

  // Recurring gentle reminder: if a new user still has 0 connected mailboxes and snoozes the bottom card,
  // resurface it after 2 minutes (120s) until their first mailbox is connected.
  useEffect(() => {
    if (accounts.length > 0 || !connectPromptSnoozed) return;
    const timer = setTimeout(() => {
      setConnectPromptSnoozed(false);
    }, 120_000);
    return () => clearTimeout(timer);
  }, [accounts.length, connectPromptSnoozed]);

  // Auto-launch Option B 2-step Spotlight Tour for first-time users (or when ?tour=1 is visited)
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (isConnectModalOpen || isTrialCelebrationOpen) return;

    const forceTour = searchParams.get("tour") === "1";
    const alreadyFinished = window.localStorage.getItem(tourStorageKey) === "1";

    if (forceTour) {
      const timer = setTimeout(() => startSpotlightStep("connect_mail"), 350);
      return () => clearTimeout(timer);
    }
    if (alreadyFinished) return;

    if (accounts.length === 0) {
      const timer = setTimeout(() => startSpotlightStep("connect_mail"), 650);
      return () => clearTimeout(timer);
    }
    if (!currentUserSettings?.whatsapp_destination) {
      const timer = setTimeout(() => startSpotlightStep("whatsapp_number"), 650);
      return () => clearTimeout(timer);
    }
  }, [
    accounts.length,
    currentUserSettings?.whatsapp_destination,
    isConnectModalOpen,
    isTrialCelebrationOpen,
    searchParams,
    tourStorageKey,
    startSpotlightStep,
  ]);

  // Auto-complete Step 2 as soon as the user saves their WhatsApp number
  useEffect(() => {
    if (spotlightStep === "whatsapp_number" && currentUserSettings?.whatsapp_destination) {
      dismissSpotlightTour();
    }
  }, [spotlightStep, currentUserSettings?.whatsapp_destination, dismissSpotlightTour]);

  // Measure highlighted target element coordinates for the cleanly grayed-out spotlight cutout
  useEffect(() => {
    if (!spotlightStep || typeof window === "undefined") {
      setSpotlightRect(null);
      return;
    }

    const selector =
      spotlightStep === "connect_mail"
        ? '[data-tour="connect-mail"]'
        : '[data-tour="whatsapp-number"]';

    const updateRect = () => {
      setViewportSize({ width: window.innerWidth, height: window.innerHeight });
      const el = document.querySelector<HTMLElement>(selector);
      if (!el) {
        setSpotlightRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      const pad = 8;
      setSpotlightRect({
        top: Math.max(4, r.top - pad),
        left: Math.max(4, r.left - pad),
        width: Math.min(window.innerWidth - 8, r.width + pad * 2),
        height: r.height + pad * 2,
      });
    };

    const initialMeasure = setTimeout(() => {
      const el = document.querySelector<HTMLElement>(selector);
      if (el && spotlightStep === "whatsapp_number") {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      updateRect();
    }, 120);

    const followUpMeasure = setTimeout(updateRect, 420);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismissSpotlightTour();
    };

    window.addEventListener("resize", updateRect);
    window.addEventListener("scroll", updateRect, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(initialMeasure);
      clearTimeout(followUpMeasure);
      window.removeEventListener("resize", updateRect);
      window.removeEventListener("scroll", updateRect, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [spotlightStep, activeTab, dismissSpotlightTour]);

  // Global Keyboard Shortcut: ⌘ K or Ctrl K to open search
  useEffect(() => {
    function handleGlobalKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, []);

  // Read URL status messages from OAuth redirect (Google, Microsoft 365, and tab deep-links)
  useEffect(() => {
    const errorParam = searchParams.get("error");
    const successParam = searchParams.get("success");
    const connectedParam = searchParams.get("connected");
    const accountParam = searchParams.get("account");
    const tabParam = searchParams.get("tab") as TabKey | null;

    if (tabParam && ALL_NAV_ITEMS.some((n) => n.key === tabParam)) {
      setActiveTab(tabParam);
    }

    if (errorParam === "google_oauth_denied") {
      setBanner({
        type: "error",
        text: "Sign-in was canceled or access was denied. Please retry whenever you are ready.",
      });
    } else if (errorParam === "google_auth_failed") {
      setBanner({
        type: "error",
        text: "Mailbox authentication failed. Please check your credentials and try again.",
      });
    } else if (errorParam) {
      setBanner({
        type: "error",
        text: errorParam,
      });
    } else if (connectedParam === "true" || successParam === "account_connected") {
      setBanner({
        type: "success",
        text: accountParam
          ? `Connected ${accountParam} and started syncing your recent emails.`
          : "Mailbox connected and monitoring enabled.",
      });
      // Launch celebratory 7-day trial popup on first mailbox connection and clean URL params
      triggerTrialCelebrationIfFirstTime(accountParam || accounts[0]?.email_address || null);
      if (typeof window !== "undefined") {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete("connected");
        cleanUrl.searchParams.delete("success");
        cleanUrl.searchParams.delete("account");
        window.history.replaceState({}, "", cleanUrl.pathname + cleanUrl.search);
      }
    } else if (searchParams.get("celebrate") === "trial") {
      triggerTrialCelebrationIfFirstTime(accounts[0]?.email_address || email, true);
    }
  }, [searchParams, accounts, email, triggerTrialCelebrationIfFirstTime]);

  // Silent background delta sync: automatically pulls newly arrived emails from Gmail API
  const isBackgroundSyncingRef = useRef(false);

  const triggerBackgroundSync = useCallback(async () => {
    if (isBackgroundSyncingRef.current) return;
    if (typeof document !== "undefined" && document.visibilityState !== "visible") return;

    isBackgroundSyncingRef.current = true;
    try {
      const res = await fetch("/api/accounts/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (res.ok) {
        // Just trigger a router refresh to show the new data after successful sync
        router.refresh();
      }
    } catch (err) {
      console.debug("Silent background sync non-fatal error:", err);
    } finally {
      isBackgroundSyncingRef.current = false;
    }
  }, [router]);

  // Supabase Realtime & Continuous Background Sync
  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const channel = supabase
      .channel("strike-dashboard-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "email_messages" },
        () => {
          router.refresh();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "processing_jobs" },
        () => {
          router.refresh();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "email_accounts" },
        () => {
          router.refresh();
        }
      )
      .subscribe();

    // 1. Initial background sync 1.5s after dashboard load
    const initialTimer = setTimeout(() => {
      void triggerBackgroundSync();
      router.refresh();
    }, 1500);

    // 2. Periodic background delta sync every 120 seconds
    const syncInterval = setInterval(() => {
      void triggerBackgroundSync();
      router.refresh();
    }, 120_000);

    // 3. Read fresh data when the browser returns to the foreground
    const handleVisibilityOrFocus = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void triggerBackgroundSync();
        router.refresh();
      }
    };

    window.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(syncInterval);
      window.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      void supabase.removeChannel(channel);
    };
  }, [router, triggerBackgroundSync]);

  // Connect Gmail Action Trigger
  function handleConnectGmail() {
    if (spotlightStep === "connect_mail") {
      setSpotlightStep(null);
    }
    setConnectModalStep("choose");
    setImapFeedback(null);
    setIsConnectModalOpen(true);
  }

  function handleSelectImapPreset(nextPreset: ImapPresetKey) {
    setImapPreset(nextPreset);
    setImapHost(IMAP_PRESETS[nextPreset].host);
    setImapPort(String(IMAP_PRESETS[nextPreset].port));
    setShowAdvancedImap(nextPreset === "custom");
    setImapFeedback(null);
  }

  async function handleConnectImapSubmit(e: React.FormEvent) {
    e.preventDefault();
    setImapSubmitting(true);
    setImapFeedback(null);
    try {
      const res = await fetch("/api/accounts/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "connect_imap",
          preset: imapPreset,
          email: imapEmail.trim(),
          password: imapPassword,
          host: imapHost.trim(),
          port: Number(imapPort) || 993,
        }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        message?: string;
        error?: string;
        emailAddress?: string;
      };
      if (res.ok && data.success) {
        const connectedAddr = data.emailAddress || imapEmail.trim();
        const wasFirstMailbox = accounts.length === 0;
        setImapFeedback({
          kind: "ok",
          text: data.message || `Connected ${connectedAddr}!`,
        });
        setImapPassword("");
        setBanner({
          type: "success",
          text: data.message || `Connected ${connectedAddr} and synced recent emails.`,
        });
        router.refresh();
        setTimeout(() => {
          setIsConnectModalOpen(false);
          setImapFeedback(null);
          if (wasFirstMailbox) {
            triggerTrialCelebrationIfFirstTime(connectedAddr);
          } else {
            triggerTrialCelebrationIfFirstTime(connectedAddr, false);
          }
        }, 450);
      } else {
        setImapFeedback({
          kind: "err",
          text: data.error || "Could not connect to this mailbox. Check your email and password.",
        });
      }
    } catch {
      setImapFeedback({
        kind: "err",
        text: "Network error while verifying mailbox. Please try again.",
      });
    } finally {
      setImapSubmitting(false);
    }
  }

  /* Derive user initials for avatar display */
  const initials = useMemo(() => {
    if (!email) return "ST";
    const parts = email.split("@")[0].split(/[._-]/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return email.slice(0, 2).toUpperCase();
  }, [email]);

  /* Sign out handler - redirects to landing page */
  async function signOut() {
    setIsSigningOut(true);
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    router.replace("/");
    router.refresh();
  }

  function handleTabSelect(key: TabKey) {
    setActiveTab(key);
    setIsMobileNavOpen(false);
  }

  // Load unread App Inbox count for badge display
  useEffect(() => {
    let active = true;
    void fetch("/api/v1/notifications")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { unread_count?: number } | null) => {
        if (active && typeof data?.unread_count === "number") {
          setUnreadNotifications(data.unread_count);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const safeCounts: DashboardCounts = counts || {
    received: receivedCount,
    triaged: 0,
    important: 0,
    delivered: 0,
    filtered: 0,
    failed: 0,
    delivery_attention: 0,
  };

  /* Render the active single-purpose tab content */
  function renderTabContent() {
    switch (activeTab) {
      case "overview":
        return (
          <HomeStatusTab
            email={email}
            fullName={fullName}
            accounts={accounts}
            messages={messages}
            counts={safeCounts}
            userSettings={currentUserSettings}
            onUpdateUserSettings={(updates) =>
              setCurrentUserSettings((prev) => ({ ...(prev || {}), ...updates }))
            }
            onNavigate={(tab) => handleTabSelect(tab)}
            onSelectMessage={setSelectedGlobalMessage}
            onConnectGmail={handleConnectGmail}
          />
        );
      case "messages":
        return (
          <EmailsBrowserTab
            accounts={accounts}
            userSettings={currentUserSettings}
            onUpdateUserSettings={(updates) =>
              setCurrentUserSettings((prev) => ({ ...(prev || {}), ...updates }))
            }
            onSelectMessageMobile={setSelectedGlobalMessage}
            onConnectGmail={handleConnectGmail}
          />
        );
      case "digests":
        return (
          <SummaryDigestsTab
            messages={messages}
            userSettings={currentUserSettings}
            onUpdateUserSettings={(updates) =>
              setCurrentUserSettings((prev) => ({ ...(prev || {}), ...updates }))
            }
            onNavigateSettings={() => handleTabSelect("settings")}
          />
        );
      case "mini_apps":
        return (
          <MiniAppsTab
            userSettings={currentUserSettings}
            onUpdateUserSettings={(updates) =>
              setCurrentUserSettings((prev) => ({ ...(prev || {}), ...updates }))
            }
          />
        );
      case "settings":
        return (
          <SettingsTab
            email={email}
            userSettings={currentUserSettings}
            onUpdateUserSettings={(updates) =>
              setCurrentUserSettings((prev) => ({ ...(prev || {}), ...updates }))
            }
          />
        );
      case "accounts":
        return (
          <AccountsTab
            accounts={accounts}
            messages={messages}
            userSettings={currentUserSettings}
            onUpdateUserSettings={(updates) =>
              setCurrentUserSettings((prev) => ({ ...(prev || {}), ...updates }))
            }
            onConnectGmail={handleConnectGmail}
          />
        );
      case "account":
        return <AccountPlanTab email={email} initialFullName={fullName || email.split("@")[0]} />;
      default:
        return null;
    }
  }

  return (
    <div className={`dashboard-app ${styles.shell} ${dashboardFont.variable}`}>
      <TopNoticeStrip />
      {/* =========================================================================
          UNIFIED FULL-WIDTH STICKY TOP NAVBAR (CONNECTED TO STRIKE LOGO)
          ========================================================================= */}
      <header className="dashboard-header">
        {/* Left: Strike Brand Lockup & Mobile Toggle */}
        <div className="header-left">
          <button
            type="button"
            onClick={() => setIsMobileNavOpen(true)}
            className="mobile-nav-toggle"
            ref={mobileNavToggleRef}
            aria-expanded={isMobileNavOpen}
            aria-controls="dashboard-mobile-navigation"
            aria-label="Open navigation drawer"
          >
            <Menu size={18} />
          </button>

          <div className={styles.mobileBrand}><DashboardBrand /></div>
          <div className={styles.breadcrumb}><span>Strike</span><span>/</span><strong>{ALL_NAV_ITEMS.find((item) => item.key === activeTab)?.label ?? "Home"}</strong></div>
        </div>

        {/* Center: Global Search Bar & Command Palette */}
        <div className="header-center">
          <button
            type="button"
            className="search-box"
            onClick={() => setIsSearchOpen(true)}
            aria-label="Search emails, tabs, and VIP rules"
          >
            <Search size={15} aria-hidden="true" />
            <span className="search-placeholder">
              Search tabs, emails, VIP rules…
            </span>
            <kbd className="search-kbd">⌘ K</kbd>
          </button>
        </div>

        {/* Right: Permanent Connect Mail CTA + Guided Tour Trigger + WhatsApp Status + Actions */}
        <div className="header-actions">
          <button
            type="button"
            data-tour="connect-mail"
            onClick={handleConnectGmail}
            title="Connect a new email inbox"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "5px 11px",
              borderRadius: 999,
              border: "1px solid var(--brand-plum)",
              background: "var(--brand-plum)",
              color: "var(--brand-plum-text)",
              fontSize: "0.74rem",
              fontWeight: 700,
              whiteSpace: "nowrap",
              cursor: "pointer",
            }}
          >
            <Plus size={13} />
            <span>Connect Mail</span>
          </button>
          <button
            type="button"
            onClick={() => startSpotlightStep("connect_mail")}
            title="Replay 2-step quick setup guide"
            aria-label="Replay 2-step quick setup guide"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 30,
              height: 30,
              borderRadius: "50%",
              border: "1px solid var(--line)",
              background: "var(--surface)",
              color: "var(--muted)",
              cursor: "pointer",
            }}
          >
            <Compass size={15} />
          </button>
          <button
            type="button"
            onClick={() => handleTabSelect("settings")}
            title={currentUserSettings?.whatsapp_destination ? `WhatsApp: ${currentUserSettings.whatsapp_destination}` : "Set up WhatsApp alerts"}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "5px 10px",
              borderRadius: 999,
              border: "1px solid var(--line)",
              background: "var(--surface)",
              color: "var(--ink)",
              fontSize: "0.74rem",
              fontWeight: 600,
              whiteSpace: "nowrap",
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                // Green whenever WhatsApp number is linked and alerts are ON; muted grey only if paused or unconfigured
                background: currentUserSettings?.whatsapp_destination
                  ? currentUserSettings?.pipeline?.send_whatsapp !== false
                    ? "#547e40"
                    : "#8d9986"
                  : "#94a38f",
              }}
            />
            <span>
              {currentUserSettings?.whatsapp_destination
                ? currentUserSettings?.pipeline?.send_whatsapp !== false
                  ? "WhatsApp Active"
                  : "WhatsApp Paused"
                : "Add WhatsApp"}
            </span>
          </button>
          <button
            aria-label={resolvedTheme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            className="icon-button theme-toggle"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            title={resolvedTheme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            type="button"
          >
            {resolvedTheme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button
            aria-label="Open updates from Strike"
            className="icon-button"
            onClick={() => setIsUpdatesOpen(true)}
            title="Updates from Strike"
            type="button"
          >
            <Bell size={18} />
            {unreadNotifications > 0 && <span className="notification-dot" />}
          </button>
          <button
            type="button"
            className="header-avatar"
            onClick={() => handleTabSelect("account")}
            title={email}
            style={{ cursor: "pointer" }}
          >
            {initials}
          </button>
        </div>
      </header>

      {/* =========================================================================
          DASHBOARD BODY (SIDEBAR + MAIN CONTENT AREA)
          ========================================================================= */}
      <div className="dashboard-body">
        {/* Desktop Sidebar Navigation */}
        <aside className={`dashboard-sidebar ${styles.sidebarSurface}`}>
          <div className={styles.sidebarIntro}>
            <DashboardBrand />
          </div>
          <p className={styles.navLabel}>WORKSPACE</p>
          <nav aria-label="Workspace navigation" className="sidebar-nav">
            {WORKSPACE_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  className={`nav-item ${activeTab === item.key ? "active" : ""}`}
                  aria-current={activeTab === item.key ? "page" : undefined}
                  key={item.key}
                  onClick={() => handleTabSelect(item.key)}
                  type="button"
                >
                  <Icon size={18} />
                  <span>{item.label}</span>
                  {item.count && <span className="nav-count">{receivedCount}</span>}
                  {item.pill && <span className="nav-count">{item.pill}</span>}
                </button>
              );
            })}
          </nav>

          <p className={styles.navLabel} style={{ marginTop: 22 }}>SETTINGS &amp; ACCOUNT</p>
          <nav aria-label="Automation and account navigation" className="sidebar-nav">
            {SETUP_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  className={`nav-item ${activeTab === item.key ? "active" : ""}`}
                  aria-current={activeTab === item.key ? "page" : undefined}
                  key={item.key}
                  onClick={() => handleTabSelect(item.key)}
                  type="button"
                >
                  <Icon size={18} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Sidebar Footer with Connected Mailboxes & User Profile */}
          <div className={styles.sidebarConnection}><Mail size={16} /><div><strong>{accounts.length} connected mailbox{accounts.length !== 1 ? "es" : ""}</strong><small>Your inbox, in the loop.</small></div><span /></div>
          <div className="sidebar-footer">
            <div className="sidebar-user-row">
              <span className="sidebar-user-avatar">{initials}</span>
              <div className="sidebar-user-info">
                <span className="sidebar-user-name">{fullName || (email ? email.split("@")[0] : "User")}</span>
                <span className="sidebar-user-email">{email}</span>
              </div>
              <button
                type="button"
                onClick={() => set_is_sign_out_modal_open(true)}
                disabled={isSigningOut}
                className="sidebar-signout-btn"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut size={15} />
              </button>
            </div>
          </div>
        </aside>

        {/* Mobile navigation retains the exact same 6 tabs and account actions. */}
        {isMobileNavOpen && (
          <div className="mobile-nav-overlay" onClick={() => setIsMobileNavOpen(false)}>
            <div id="dashboard-mobile-navigation" ref={mobileNavRef} role="dialog" aria-modal="true" aria-label="Dashboard navigation" className={`mobile-nav-drawer ${styles.sidebarSurface}`} onClick={(e) => e.stopPropagation()}>
              <div className={styles.mobileDrawerHeading}><DashboardBrand /><button type="button" onClick={() => setIsMobileNavOpen(false)} className="icon-button" aria-label="Close drawer"><X size={20} /></button></div>
              <p className={styles.navLabel}>WORKSPACE</p>
              <nav className="sidebar-nav" aria-label="Mobile workspace navigation">
                {WORKSPACE_NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.key;
                  return <button key={item.key} type="button" onClick={() => handleTabSelect(item.key)} className={`nav-item ${isActive ? "active" : ""}`} aria-current={isActive ? "page" : undefined}><Icon size={18} /><span>{item.label}</span>{item.count && <span className="nav-count">{receivedCount}</span>}{item.pill && <span className="nav-count">{item.pill}</span>}</button>;
                })}
              </nav>
              <p className={styles.navLabel} style={{ marginTop: 18 }}>SETTINGS &amp; ACCOUNT</p>
              <nav className="sidebar-nav" aria-label="Mobile account navigation">
                {SETUP_NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.key;
                  return <button key={item.key} type="button" onClick={() => handleTabSelect(item.key)} className={`nav-item ${isActive ? "active" : ""}`} aria-current={isActive ? "page" : undefined}><Icon size={18} /><span>{item.label}</span></button>;
                })}
              </nav>
              <div className="sidebar-footer">
                <div className="sidebar-user-row"><span className="sidebar-user-avatar">{initials}</span><div className="sidebar-user-info"><span className="sidebar-user-name">{fullName || (email ? email.split("@")[0] : "User")}</span><span className="sidebar-user-email">{email}</span></div><button type="button" onClick={() => set_is_sign_out_modal_open(true)} disabled={isSigningOut} className="sidebar-signout-btn" title="Sign out" aria-label="Sign out"><LogOut size={16} /></button></div>
              </div>
            </div>
          </div>
        )}

        {/* Main Content Area */}
        <main className="dashboard-main">
          <section className="dashboard-content">
          {/* Persistent Top Onboarding Prompt until the user connects their first mailbox */}
          {accounts.length === 0 && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 12,
                padding: "13px 18px",
                borderRadius: 12,
                marginBottom: 16,
                background: "var(--forest, #1e2821)",
                color: "#f5f6f0",
                boxShadow: "0 10px 26px rgba(30, 40, 33, 0.16)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
                <span
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 9,
                    background: "#d6f58a",
                    color: "#1e2821",
                    display: "grid",
                    placeItems: "center",
                    flexShrink: 0,
                  }}
                >
                  <Mail size={16} />
                </span>
                <div>
                  <strong style={{ display: "block", fontSize: "0.88rem" }}>
                    Connect your email inbox now to activate your 7-day free trial
                  </strong>
                  <span style={{ fontSize: "0.78rem", color: "#c2ccb9" }}>
                    Link your Gmail in 30 seconds so Strike can summarize important emails and send updates to your WhatsApp.
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleConnectGmail}
                style={{
                  padding: "8px 15px",
                  borderRadius: 9,
                  border: 0,
                  background: "#d6f58a",
                  color: "#1e2821",
                  fontSize: "0.81rem",
                  fontWeight: 750,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  cursor: "pointer",
                }}
              >
                <Plus size={15} />
                <span>Connect Your Mailbox Now</span>
              </button>
            </div>
          )}
          {banner && (
            <div
              className={`dashboard-banner ${banner.type === "error" ? "banner-error" : "banner-success"}`}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "12px 16px",
                borderRadius: "10px",
                marginBottom: "20px",
                background: banner.type === "error" ? "rgba(199, 98, 50, 0.15)" : "rgba(46, 120, 70, 0.15)",
                border: `1px solid ${banner.type === "error" ? "var(--peach-line)" : "#2e7846"}`,
                color: "var(--ink)",
                fontSize: "0.85rem",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                {banner.type === "error" ? (
                  <AlertCircle size={18} style={{ color: "var(--peach-glow)", flexShrink: 0 }} />
                ) : (
                  <CheckCircle2 size={18} style={{ color: "#2e7846", flexShrink: 0 }} />
                )}
                <span>{banner.text}</span>
              </div>
              <button
                aria-label="Dismiss message"
                className="icon-button"
                onClick={() => setBanner(null)}
                style={{ width: 24, height: 24 }}
                type="button"
              >
                <X size={14} />
              </button>
            </div>
          )}
          {renderTabContent()}

          {/* Dashboard Footer with Privacy and Terms Links */}
          <footer className="dashboard-footer">
            <span className="dashboard-footer-copy">
              © {new Date().getFullYear()} Strike. All rights reserved.
            </span>
            <div className="dashboard-footer-links">
              <Link className="dashboard-footer-link" href="/privacy">
                Privacy Policy
              </Link>
              <span className="dashboard-footer-divider">•</span>
              <Link className="dashboard-footer-link" href="/terms">
                Terms of Service
              </Link>
            </div>
          </footer>
        </section>
      </main>
    </div>

      {/* Global Search & Command Palette Modal */}
      <GlobalSearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        messages={messages}
        accounts={accounts}
        mailboxSettings={currentUserSettings?.mailbox_settings}
        onNavigateToTab={handleTabSelect}
        onSelectMessage={(msg) => {
          setSelectedGlobalMessage(msg);
        }}
        onConnectGmail={handleConnectGmail}
        onToggleTheme={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
        currentTheme={resolvedTheme || "light"}
      />

      {/* Header Bell Slide-Over Updates Drawer (App Inbox) */}
      {isUpdatesOpen && (
        <div
          className="drawer-overlay"
          onClick={() => setIsUpdatesOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Updates from Strike"
        >
          <div
            className="drawer-panel"
            style={{ maxWidth: 440, padding: 22 }}
            onClick={(e) => e.stopPropagation()}
          >
            <NotificationsTab
              onUnreadChange={setUnreadNotifications}
              onClose={() => setIsUpdatesOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Global Selected Message Detail Drawer */}
      {selectedGlobalMessage && (
        <MessageDetailDrawer
          accounts={accounts}
          message={selectedGlobalMessage}
          userSettings={currentUserSettings}
          onUpdateUserSettings={(updates) =>
            setCurrentUserSettings((prev) => ({ ...(prev || {}), ...updates }))
          }
          onClose={() => setSelectedGlobalMessage(null)}
        />
      )}

      {/* Recurring Bottom-Right Onboarding Popup until the user connects their first mailbox (2-minute snooze) */}
      {accounts.length === 0 && !connectPromptSnoozed && !spotlightStep && !isConnectModalOpen && !isTrialCelebrationOpen && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: "fixed",
            right: 20,
            bottom: 20,
            zIndex: 60,
            maxWidth: 350,
            width: "calc(100vw - 40px)",
            padding: "16px 18px",
            borderRadius: 14,
            background: "var(--surface)",
            border: "2px solid var(--brand-plum)",
            boxShadow: "0 18px 42px rgba(0, 0, 0, 0.18)",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 8,
                  background: "var(--priority-surface)",
                  color: "var(--brand-plum)",
                  display: "grid",
                  placeItems: "center",
                  flexShrink: 0,
                }}
              >
                <Mail size={15} />
              </span>
              <strong style={{ fontSize: "0.88rem", color: "var(--ink)" }}>
                Start your 7-day free trial
              </strong>
            </div>
            <button
              type="button"
              aria-label="Remind me in a moment"
              onClick={() => setConnectPromptSnoozed(true)}
              style={{ border: 0, background: "transparent", color: "var(--muted)", padding: 2, cursor: "pointer" }}
            >
              <X size={15} />
            </button>
          </div>
          <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--muted)", lineHeight: 1.45 }}>
            Connect your first mailbox now to start receiving short email summaries on WhatsApp.
          </p>
          <button
            type="button"
            className="primary-button"
            onClick={handleConnectGmail}
            style={{
              width: "100%",
              padding: "9px 14px",
              borderRadius: 9,
              fontSize: "0.82rem",
              fontWeight: 700,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
            }}
          >
            <Plus size={15} />
            <span>Connect New Mailbox</span>
          </button>
        </div>
      )}

      {/* 3-Method Connect Mailbox Onboarding Modal (Google, Microsoft 365, Business Hosting / Webmail) */}
      {isConnectModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="connect-mailbox-title"
          onClick={() => !imapSubmitting && setIsConnectModalOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 95,
            background: "rgba(16, 22, 18, 0.56)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: 540,
              maxHeight: "92vh",
              overflowY: "auto",
              background: "var(--surface)",
              border: "1px solid var(--line)",
              borderRadius: 18,
              padding: "22px 22px 20px",
              boxShadow: "0 24px 64px rgba(0, 0, 0, 0.24)",
              display: "flex",
              flexDirection: "column",
              gap: 16,
            }}
          >
            {/* Modal Header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                {connectModalStep === "imap" && (
                  <button
                    type="button"
                    disabled={imapSubmitting}
                    onClick={() => {
                      setConnectModalStep("choose");
                      setImapFeedback(null);
                    }}
                    aria-label="Back to provider choices"
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 9,
                      border: "1px solid var(--line)",
                      background: "var(--surface-muted)",
                      color: "var(--ink)",
                      display: "grid",
                      placeItems: "center",
                      cursor: "pointer",
                    }}
                  >
                    <ArrowLeft size={15} />
                  </button>
                )}
                <div>
                  <h2 id="connect-mailbox-title" style={{ margin: 0, fontSize: "1.18rem", fontWeight: 750, color: "var(--ink)" }}>
                    {connectModalStep === "choose" ? "Connect Your Mailbox" : "Connect Company or Webmail Inbox"}
                  </h2>
                  <p style={{ margin: "3px 0 0", fontSize: "0.81rem", color: "var(--muted)" }}>
                    {connectModalStep === "choose"
                      ? "Choose where you normally read your personal or company emails."
                      : "Read-only encrypted connection for Hostinger, Zoho, Yahoo, GoDaddy, and custom company domains."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={imapSubmitting}
                onClick={() => setIsConnectModalOpen(false)}
                aria-label="Close modal"
                style={{ border: 0, background: "transparent", color: "var(--muted)", padding: 4, cursor: "pointer" }}
              >
                <X size={18} />
              </button>
            </div>

            {connectModalStep === "choose" ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
                {/* Method 1: Google Gmail & Google Workspace */}
                <button
                  type="button"
                  onClick={() => {
                    window.location.href = "/api/auth/google?provider=google";
                  }}
                  style={{
                    textAlign: "left",
                    padding: "15px 16px",
                    borderRadius: 13,
                    border: "1px solid var(--line)",
                    background: "var(--surface-muted)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 14,
                    cursor: "pointer",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                    <span
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 10,
                        background: "var(--priority-surface)",
                        color: "var(--brand-plum)",
                        display: "grid",
                        placeItems: "center",
                        flexShrink: 0,
                      }}
                    >
                      <Mail size={18} />
                    </span>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                        <strong style={{ fontSize: "0.93rem", color: "var(--ink)" }}>
                          Google / Gmail &amp; Google Workspace
                        </strong>
                        <span
                          style={{
                            fontSize: "0.68rem",
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: "var(--priority-surface)",
                            color: "var(--brand-plum)",
                          }}
                        >
                          1-Click Instant Push
                        </span>
                      </div>
                      <span style={{ display: "block", marginTop: 3, fontSize: "0.78rem", color: "var(--muted)", lineHeight: 1.45 }}>
                        Personal <strong>@gmail.com</strong> accounts or company emails (<strong>hr@company.com</strong>, <strong>info@company.com</strong>) that open inside Gmail.
                      </span>
                    </div>
                  </div>
                  <ArrowRight size={16} style={{ color: "var(--muted)", flexShrink: 0 }} />
                </button>

                {/* Method 2: Microsoft Outlook & Microsoft 365 */}
                <button
                  type="button"
                  onClick={() => {
                    if (!microsoftOAuthReady) {
                      setImapFeedback({
                        kind: "err",
                        text: "Microsoft 1-click sign-in is being activated. Once MICROSOFT_CLIENT_ID is added, Outlook & Microsoft 365 connect here with one click.",
                      });
                      return;
                    }
                    window.location.href = "/api/auth/google?provider=microsoft";
                  }}
                  style={{
                    textAlign: "left",
                    padding: "15px 16px",
                    borderRadius: 13,
                    border: "1px solid var(--line)",
                    background: "var(--surface-muted)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 14,
                    cursor: "pointer",
                    opacity: microsoftOAuthReady ? 1 : 0.86,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                    <span
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 10,
                        background: "var(--surface)",
                        border: "1px solid var(--line)",
                        color: "var(--ink)",
                        display: "grid",
                        placeItems: "center",
                        flexShrink: 0,
                      }}
                    >
                      <Building2 size={18} />
                    </span>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                        <strong style={{ fontSize: "0.93rem", color: "var(--ink)" }}>
                          Microsoft Outlook &amp; Microsoft 365
                        </strong>
                        <span
                          style={{
                            fontSize: "0.68rem",
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: 999,
                            border: "1px solid var(--line)",
                            background: "var(--surface)",
                            color: "var(--muted)",
                          }}
                        >
                          {microsoftOAuthReady ? "1-Click Sign-In" : "Setup Pending"}
                        </span>
                      </div>
                      <span style={{ display: "block", marginTop: 3, fontSize: "0.78rem", color: "var(--muted)", lineHeight: 1.45 }}>
                        Personal <strong>@outlook.com</strong> / <strong>@hotmail.com</strong> or corporate <strong>Microsoft 365</strong> work domains.
                      </span>
                    </div>
                  </div>
                  <ArrowRight size={16} style={{ color: "var(--muted)", flexShrink: 0 }} />
                </button>

                {/* Method 3: Business Hosting & Webmail (Hostinger, Zoho, Yahoo, GoDaddy, Custom Company Domain) */}
                <button
                  type="button"
                  onClick={() => {
                    setImapFeedback(null);
                    setConnectModalStep("imap");
                  }}
                  style={{
                    textAlign: "left",
                    padding: "15px 16px",
                    borderRadius: 13,
                    border: "1.5px solid var(--priority-line)",
                    background: "var(--priority-surface)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 14,
                    cursor: "pointer",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                    <span
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 10,
                        background: "var(--surface)",
                        color: "var(--brand-plum)",
                        display: "grid",
                        placeItems: "center",
                        flexShrink: 0,
                      }}
                    >
                      <Globe size={18} />
                    </span>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                        <strong style={{ fontSize: "0.93rem", color: "var(--ink)" }}>
                          Hostinger, Zoho, Yahoo &amp; Company Mail
                        </strong>
                        <span
                          style={{
                            fontSize: "0.68rem",
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: "var(--surface)",
                            color: "var(--brand-plum)",
                          }}
                        >
                          Custom Domains Ready
                        </span>
                      </div>
                      <span style={{ display: "block", marginTop: 3, fontSize: "0.78rem", color: "var(--muted)", lineHeight: 1.45 }}>
                        Connect <strong>hr@</strong>, <strong>info@</strong>, or business emails hosted on <strong>Hostinger</strong>, <strong>Zoho Mail</strong>, <strong>Yahoo</strong>, <strong>GoDaddy</strong>, or cPanel.
                      </span>
                    </div>
                  </div>
                  <ArrowRight size={16} style={{ color: "var(--brand-plum)", flexShrink: 0 }} />
                </button>

                {imapFeedback && (
                  <div
                    style={{
                      padding: "10px 12px",
                      borderRadius: 10,
                      fontSize: "0.79rem",
                      background: "var(--surface-muted)",
                      border: "1px solid var(--line)",
                      color: "var(--ink)",
                    }}
                  >
                    {imapFeedback.text}
                  </div>
                )}

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    paddingTop: 4,
                    fontSize: "0.75rem",
                    color: "var(--muted)",
                  }}
                >
                  <ShieldCheck size={15} style={{ color: "var(--brand-plum)", flexShrink: 0 }} />
                  <span>Read-only access — Strike never sends, deletes, or modifies emails in your inbox.</span>
                </div>
              </div>
            ) : (
              <form onSubmit={(e) => void handleConnectImapSubmit(e)} style={{ display: "flex", flexDirection: "column", gap: 13 }}>
                {/* Provider Quick-Select Pills */}
                <div>
                  <label style={{ display: "block", fontSize: "0.76rem", fontWeight: 700, color: "var(--ink)", marginBottom: 6 }}>
                    Select Email Host
                  </label>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {(Object.keys(IMAP_PRESETS) as ImapPresetKey[]).map((key) => {
                      const active = imapPreset === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => handleSelectImapPreset(key)}
                          style={{
                            padding: "6px 12px",
                            borderRadius: 999,
                            fontSize: "0.77rem",
                            fontWeight: 700,
                            border: active ? "1.5px solid var(--brand-plum)" : "1px solid var(--line)",
                            background: active ? "var(--priority-surface)" : "var(--surface-muted)",
                            color: active ? "var(--brand-plum)" : "var(--ink)",
                            cursor: "pointer",
                          }}
                        >
                          {IMAP_PRESETS[key].shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Provider-Specific Helper Tip */}
                <div
                  style={{
                    padding: "10px 12px",
                    borderRadius: 10,
                    background: "var(--surface-muted)",
                    border: "1px solid var(--line)",
                    fontSize: "0.77rem",
                    color: "var(--muted)",
                    lineHeight: 1.45,
                  }}
                >
                  {IMAP_PRESETS[imapPreset].hint}
                </div>

                {/* Email Address */}
                <div>
                  <label htmlFor="imap-email-input" style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "var(--ink)", marginBottom: 5 }}>
                    Email Address
                  </label>
                  <input
                    id="imap-email-input"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder={imapPreset === "yahoo" ? "you@yahoo.com" : "hr@yourcompany.com"}
                    value={imapEmail}
                    onChange={(e) => setImapEmail(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "10px 12px",
                      borderRadius: 10,
                      border: "1px solid var(--line)",
                      background: "var(--surface)",
                      color: "var(--ink)",
                      fontSize: "0.86rem",
                    }}
                  />
                </div>

                {/* Password / App Password */}
                <div>
                  <label htmlFor="imap-password-input" style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "var(--ink)", marginBottom: 5 }}>
                    {imapPreset === "yahoo" ? "Yahoo App Password (16 letters)" : "Mailbox Password / App Password"}
                  </label>
                  <div style={{ position: "relative" }}>
                    <input
                      id="imap-password-input"
                      type={showImapPassword ? "text" : "password"}
                      required
                      autoComplete="current-password"
                      placeholder="Enter mailbox password or app password"
                      value={imapPassword}
                      onChange={(e) => setImapPassword(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "10px 38px 10px 12px",
                        borderRadius: 10,
                        border: "1px solid var(--line)",
                        background: "var(--surface)",
                        color: "var(--ink)",
                        fontSize: "0.86rem",
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowImapPassword((v) => !v)}
                      aria-label={showImapPassword ? "Hide password" : "Show password"}
                      style={{
                        position: "absolute",
                        right: 8,
                        top: "50%",
                        transform: "translateY(-50%)",
                        border: 0,
                        background: "transparent",
                        color: "var(--muted)",
                        padding: 4,
                        cursor: "pointer",
                      }}
                    >
                      {showImapPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                {/* Collapsible Server Details (auto-filled for Hostinger/Zoho/Yahoo/GoDaddy, expanded for Custom) */}
                <div>
                  <button
                    type="button"
                    onClick={() => setShowAdvancedImap((v) => !v)}
                    style={{
                      border: 0,
                      background: "transparent",
                      padding: 0,
                      fontSize: "0.76rem",
                      fontWeight: 650,
                      color: "var(--muted)",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      cursor: "pointer",
                    }}
                  >
                    <Server size={13} />
                    <span>
                      Server settings {imapHost ? `(${imapHost}:${imapPort})` : "(Required for custom host)"}
                    </span>
                    <ChevronDown
                      size={13}
                      style={{
                        transform: showAdvancedImap ? "rotate(180deg)" : "none",
                        transition: "transform 0.15s ease",
                      }}
                    />
                  </button>

                  {showAdvancedImap && (
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 100px", gap: 10, marginTop: 8 }}>
                      <div>
                        <label style={{ display: "block", fontSize: "0.74rem", fontWeight: 650, color: "var(--muted)", marginBottom: 4 }}>
                          Incoming Mail Server (IMAP)
                        </label>
                        <input
                          type="text"
                          placeholder="imap.yourcompany.com"
                          value={imapHost}
                          onChange={(e) => setImapHost(e.target.value)}
                          style={{
                            width: "100%",
                            padding: "8px 10px",
                            borderRadius: 9,
                            border: "1px solid var(--line)",
                            background: "var(--surface)",
                            color: "var(--ink)",
                            fontSize: "0.82rem",
                          }}
                        />
                      </div>
                      <div>
                        <label style={{ display: "block", fontSize: "0.74rem", fontWeight: 650, color: "var(--muted)", marginBottom: 4 }}>
                          SSL Port
                        </label>
                        <input
                          type="number"
                          value={imapPort}
                          onChange={(e) => setImapPort(e.target.value)}
                          style={{
                            width: "100%",
                            padding: "8px 10px",
                            borderRadius: 9,
                            border: "1px solid var(--line)",
                            background: "var(--surface)",
                            color: "var(--ink)",
                            fontSize: "0.82rem",
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {imapFeedback && (
                  <div
                    style={{
                      padding: "10px 12px",
                      borderRadius: 10,
                      fontSize: "0.8rem",
                      fontWeight: 600,
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 8,
                      background: imapFeedback.kind === "ok" ? "var(--priority-surface)" : "rgba(194, 84, 74, 0.12)",
                      border: `1px solid ${imapFeedback.kind === "ok" ? "var(--priority-line)" : "rgba(194, 84, 74, 0.35)"}`,
                      color: imapFeedback.kind === "ok" ? "var(--ink)" : "#b83b31",
                    }}
                  >
                    {imapFeedback.kind === "ok" ? (
                      <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                    ) : (
                      <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                    )}
                    <span>{imapFeedback.text}</span>
                  </div>
                )}

                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, paddingTop: 4, flexWrap: "wrap" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: "0.74rem", color: "var(--muted)" }}>
                    <Lock size={13} /> Encrypted with 256-bit security
                  </span>
                  <button
                    type="submit"
                    className="primary-button"
                    disabled={imapSubmitting}
                    style={{
                      padding: "10px 18px",
                      borderRadius: 10,
                      fontSize: "0.85rem",
                      fontWeight: 700,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 7,
                    }}
                  >
                    <Plus size={15} />
                    <span>{imapSubmitting ? "Verifying & Syncing…" : "Verify & Connect Mailbox"}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Celebratory 7-Day Free Trial Claimed Popup (Sparkles Bursting from Top, Left & Right) */}
      <AnimatePresence>
        {isTrialCelebrationOpen && (
          <motion.div
            key="trial-celebration-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="trial-celebration-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={() => setIsTrialCelebrationOpen(false)}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 110,
              background: "rgba(14, 20, 16, 0.64)",
              backdropFilter: "blur(6px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 20,
              overflow: "hidden",
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                position: "relative",
                width: "100%",
                maxWidth: 460,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {/* Vector Sparkles Bursting from Top, Left & Right Edges */}
              <div
                aria-hidden="true"
                style={{
                  position: "absolute",
                  left: "50%",
                  top: "50%",
                  width: 0,
                  height: 0,
                  pointerEvents: "none",
                  zIndex: 2,
                }}
              >
                {TRIAL_SPARKLE_PARTICLES.map((p) => (
                  <motion.div
                    key={p.id}
                    initial={{
                      x: p.startX * 0.45,
                      y: p.startY * 0.45,
                      scale: 0,
                      opacity: 0,
                      rotate: 0,
                    }}
                    animate={{
                      x: [p.startX * 0.55, p.endX, p.endX * 1.06],
                      y: [p.startY * 0.55, p.endY, p.endY + 18],
                      scale: [0, 1.25, 0.9, 0],
                      opacity: [0, 1, 0.92, 0],
                      rotate: [0, p.rotate, p.rotate * 1.35],
                    }}
                    transition={{
                      duration: 1.55,
                      delay: p.delay,
                      repeat: 1,
                      repeatDelay: 0.35,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    style={{
                      position: "absolute",
                      width: p.size,
                      height: p.size,
                      marginLeft: -p.size / 2,
                      marginTop: -p.size / 2,
                      color: p.color,
                      filter: `drop-shadow(0 0 8px ${p.color})`,
                    }}
                  >
                    <svg viewBox="0 0 24 24" width={p.size} height={p.size} fill="currentColor">
                      <path d="M12 0L14.9 9.1L24 12L14.9 14.9L12 24L9.1 14.9L0 12L9.1 9.1Z" />
                    </svg>
                  </motion.div>
                ))}
              </div>

              {/* Celebration Card */}
              <motion.div
                initial={{ scale: 0.86, y: 18, opacity: 0 }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                exit={{ scale: 0.92, y: 10, opacity: 0 }}
                transition={{ type: "spring", stiffness: 340, damping: 24 }}
                style={{
                  position: "relative",
                  zIndex: 1,
                  width: "100%",
                  background: "var(--surface)",
                  border: "2px solid #d6f58a",
                  borderRadius: 22,
                  padding: "28px 24px 24px",
                  textAlign: "center",
                  boxShadow: "0 28px 70px rgba(0, 0, 0, 0.34), 0 0 0 1px rgba(214, 245, 138, 0.22)",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 14,
                }}
              >
                <button
                  type="button"
                  onClick={() => setIsTrialCelebrationOpen(false)}
                  aria-label="Close celebration dialog"
                  style={{
                    position: "absolute",
                    top: 14,
                    right: 14,
                    border: 0,
                    background: "transparent",
                    color: "var(--muted)",
                    padding: 4,
                    cursor: "pointer",
                  }}
                >
                  <X size={17} />
                </button>

                {/* Animated Sparkle Crest */}
                <motion.div
                  animate={{ rotate: [0, -7, 7, -4, 0], scale: [1, 1.08, 1] }}
                  transition={{ duration: 1.4, ease: "easeInOut" }}
                  style={{
                    width: 60,
                    height: 60,
                    borderRadius: 18,
                    background: "#1e2821",
                    color: "#d6f58a",
                    border: "2px solid #d6f58a",
                    display: "grid",
                    placeItems: "center",
                    boxShadow: "0 12px 28px rgba(30, 40, 33, 0.25)",
                  }}
                >
                  <Sparkles size={28} />
                </motion.div>

                <span
                  style={{
                    fontSize: "0.7rem",
                    fontWeight: 800,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    padding: "4px 12px",
                    borderRadius: 999,
                    background: "var(--priority-surface)",
                    color: "var(--brand-plum)",
                    border: "1px solid var(--priority-line)",
                  }}
                >
                  7-Day Free Trial Activated
                </span>

                <h2
                  id="trial-celebration-title"
                  style={{
                    margin: 0,
                    fontSize: "1.28rem",
                    fontWeight: 800,
                    lineHeight: 1.3,
                    letterSpacing: "-0.02em",
                    color: "var(--ink)",
                  }}
                >
                  Yay! You have successfully claimed a 7-day free trial to the Strike app.
                </h2>

                <p
                  style={{
                    margin: 0,
                    fontSize: "0.86rem",
                    lineHeight: 1.55,
                    color: "var(--muted)",
                    maxWidth: 380,
                  }}
                >
                  {celebratedMailbox ? (
                    <>
                      Your mailbox <strong style={{ color: "var(--ink)" }}>{celebratedMailbox}</strong> is now connected. Strike will skip spam and deliver short summaries of important emails straight to your WhatsApp.
                    </>
                  ) : (
                    "Your mailbox is now connected. Strike will skip spam and deliver short summaries of important emails straight to your WhatsApp."
                  )}
                </p>

                {/* Unlocked Trial Perks Strip */}
                <div
                  style={{
                    width: "100%",
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "center",
                    gap: 7,
                    padding: "4px 0",
                  }}
                >
                  {["7 Full Days Free", "Up to 5 Mailboxes", "Short WhatsApp Summaries"].map((perk) => (
                    <span
                      key={perk}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "5px 10px",
                        borderRadius: 999,
                        background: "var(--surface-muted)",
                        border: "1px solid var(--line)",
                        fontSize: "0.74rem",
                        fontWeight: 650,
                        color: "var(--ink)",
                      }}
                    >
                      <CheckCircle2 size={13} style={{ color: "var(--brand-plum)" }} />
                      {perk}
                    </span>
                  ))}
                </div>

                {/* Next Step Buttons */}
                <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
                  {!currentUserSettings?.whatsapp_destination ? (
                    <>
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() => {
                          setIsTrialCelebrationOpen(false);
                          startSpotlightStep("whatsapp_number");
                        }}
                        style={{
                          width: "100%",
                          padding: "11px 18px",
                          borderRadius: 11,
                          fontSize: "0.88rem",
                          fontWeight: 750,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 8,
                        }}
                      >
                        <MessageCircle size={16} />
                        <span>Add WhatsApp Number Next</span>
                        <ArrowRight size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsTrialCelebrationOpen(false)}
                        style={{
                          border: 0,
                          background: "transparent",
                          color: "var(--muted)",
                          fontSize: "0.8rem",
                          fontWeight: 650,
                          padding: "6px",
                          cursor: "pointer",
                        }}
                      >
                        Explore Dashboard First
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="primary-button"
                      onClick={() => setIsTrialCelebrationOpen(false)}
                      style={{
                        width: "100%",
                        padding: "11px 18px",
                        borderRadius: 11,
                        fontSize: "0.88rem",
                        fontWeight: 750,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 8,
                      }}
                    >
                      <span>Start Exploring Strike</span>
                      <ArrowRight size={15} />
                    </button>
                  )}
                </div>
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Option B: 2-Step Interactive Spotlight Tour (Clean Grayed-Out Backdrop, NO Blur, Looping Hand Cursor) */}
      {spotlightStep && spotlightRect && !isConnectModalOpen && !isTrialCelebrationOpen && (() => {
        const cardWidth = Math.min(340, viewportSize.width - 28);
        const spaceBelow = viewportSize.height - (spotlightRect.top + spotlightRect.height);
        const placeBelow = spaceBelow >= 175;
        const cardTop = placeBelow
          ? spotlightRect.top + spotlightRect.height + 16
          : Math.max(14, spotlightRect.top - 168);
        const cardLeft = Math.max(
          14,
          Math.min(
            spotlightRect.left + spotlightRect.width / 2 - cardWidth / 2,
            viewportSize.width - cardWidth - 14,
          ),
        );
        const isStepOne = spotlightStep === "connect_mail";
        const overlayBg = "rgba(18, 22, 20, 0.72)";

        return (
          <div
            role="dialog"
            aria-modal="false"
            aria-label="Quick setup guide"
            style={{ position: "fixed", inset: 0, zIndex: 105, pointerEvents: "none" }}
          >
            {/* 4 Cleanly Grayed-Out Edge Panels (NO blur — keeps the spotlight cutout 100% sharp & natively clickable) */}
            <div style={{ position: "fixed", top: 0, left: 0, right: 0, height: spotlightRect.top, background: overlayBg, pointerEvents: "auto" }} />
            <div style={{ position: "fixed", top: spotlightRect.top + spotlightRect.height, left: 0, right: 0, bottom: 0, background: overlayBg, pointerEvents: "auto" }} />
            <div style={{ position: "fixed", top: spotlightRect.top, left: 0, width: spotlightRect.left, height: spotlightRect.height, background: overlayBg, pointerEvents: "auto" }} />
            <div style={{ position: "fixed", top: spotlightRect.top, left: spotlightRect.left + spotlightRect.width, right: 0, height: spotlightRect.height, background: overlayBg, pointerEvents: "auto" }} />

            {/* Glowing Cutout Frame around the Highlighted Section */}
            <motion.div
              animate={{ boxShadow: ["0 0 0 2.5px #d6f58a, 0 0 0 6px rgba(214,245,138,0.22)", "0 0 0 3px #d6f58a, 0 0 0 12px rgba(214,245,138,0.06)", "0 0 0 2.5px #d6f58a, 0 0 0 6px rgba(214,245,138,0.22)"] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
              style={{
                position: "fixed",
                top: spotlightRect.top,
                left: spotlightRect.left,
                width: spotlightRect.width,
                height: spotlightRect.height,
                borderRadius: 14,
                pointerEvents: "none",
              }}
            />

            {/* Looping Imaginary Hand Cursor Gliding & Clicking Over the Highlighted Target */}
            <div
              aria-hidden="true"
              style={{
                position: "fixed",
                top: spotlightRect.top + Math.min(spotlightRect.height * 0.62, 68),
                left: spotlightRect.left + spotlightRect.width * 0.56,
                pointerEvents: "none",
                zIndex: 107,
              }}
            >
              {/* Soft Click Ripple Under Fingertip */}
              <motion.div
                animate={{ scale: [0.3, 0.3, 1.75, 2.1], opacity: [0, 0, 0.75, 0] }}
                transition={{ duration: 2.1, repeat: Infinity, times: [0, 0.48, 0.66, 0.92], ease: "easeOut" }}
                style={{
                  position: "absolute",
                  top: -12,
                  left: -12,
                  width: 24,
                  height: 24,
                  borderRadius: "50%",
                  border: "2.5px solid #d6f58a",
                }}
              />
              {/* Crisp Vector Hand Pointer Icon */}
              <motion.div
                animate={{
                  x: [34, 0, 0, 0, 34],
                  y: [30, 0, 2, 0, 30],
                  scale: [1, 1, 0.86, 1, 1],
                }}
                transition={{
                  duration: 2.1,
                  repeat: Infinity,
                  times: [0, 0.42, 0.54, 0.72, 1],
                  ease: "easeInOut",
                }}
                style={{
                  filter: "drop-shadow(0 6px 14px rgba(0, 0, 0, 0.48))",
                  transformOrigin: "top left",
                }}
              >
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path
                    d="M9 11V4.5a1.5 1.5 0 0 1 3 0V10m0-1.5a1.5 1.5 0 0 1 3 0V11m0-1a1.5 1.5 0 0 1 3 0v2.5a1.5 1.5 0 0 1 3 0V15a7 7 0 0 1-7 7h-1.5a6 6 0 0 1-5.1-2.85L5.2 14.3a1.5 1.5 0 0 1 2.4-1.8L9 14"
                    fill="#ffffff"
                    stroke="#1e2821"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </motion.div>
            </div>

            {/* Compact Floating Step Card */}
            <motion.div
              key={spotlightStep}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              style={{
                position: "fixed",
                top: cardTop,
                left: cardLeft,
                width: cardWidth,
                background: "var(--surface)",
                border: "1.5px solid #d6f58a",
                borderRadius: 15,
                padding: "16px 18px",
                boxShadow: "0 20px 50px rgba(0, 0, 0, 0.35)",
                pointerEvents: "auto",
                zIndex: 108,
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span
                  style={{
                    fontSize: "0.68rem",
                    fontWeight: 800,
                    letterSpacing: "0.06em",
                    textTransform: "uppercase",
                    padding: "3px 9px",
                    borderRadius: 999,
                    background: "#1e2821",
                    color: "#d6f58a",
                  }}
                >
                  {isStepOne ? "Step 1 of 2" : "Step 2 of 2"}
                </span>
                <button
                  type="button"
                  onClick={dismissSpotlightTour}
                  style={{
                    border: 0,
                    background: "transparent",
                    color: "var(--muted)",
                    fontSize: "0.75rem",
                    fontWeight: 650,
                    cursor: "pointer",
                    padding: "2px 4px",
                  }}
                >
                  Skip Tutorial
                </button>
              </div>

              <strong style={{ fontSize: "0.96rem", color: "var(--ink)" }}>
                {isStepOne ? "Click here to connect your mailbox" : "Add your WhatsApp number"}
              </strong>
              <p style={{ margin: 0, fontSize: "0.81rem", color: "var(--muted)", lineHeight: 1.5 }}>
                {isStepOne
                  ? "Link your Gmail, Outlook, or company email (hr@, info@) to activate your 7-day free trial."
                  : "Enter your WhatsApp number and tap Save Preferences so Strike can send you short summaries of important emails."}
              </p>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, paddingTop: 4 }}>
                {isStepOne ? (
                  <>
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => startSpotlightStep("whatsapp_number")}
                      style={{ padding: "6px 12px", borderRadius: 8, fontSize: "0.77rem", fontWeight: 650 }}
                    >
                      Next Step
                    </button>
                    <button
                      type="button"
                      className="primary-button"
                      onClick={handleConnectGmail}
                      style={{ padding: "6px 13px", borderRadius: 8, fontSize: "0.77rem", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 5 }}
                    >
                      <Plus size={13} /> Connect Mail
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="primary-button"
                    onClick={dismissSpotlightTour}
                    style={{ padding: "6px 14px", borderRadius: 8, fontSize: "0.78rem", fontWeight: 700 }}
                  >
                    Got It
                  </button>
                )}
              </div>
            </motion.div>
          </div>
        );
      })()}

      {/* Sign Out Confirmation Modal */}
      <ConfirmModal
        isOpen={is_sign_out_modal_open}
        title="Sign out of Strike?"
        description="Are you sure you want to sign out? You will be returned to the landing page and will need to sign in again to access your email intelligence."
        confirmLabel="Yes"
        cancelLabel="No"
        isDestructive={true}
        isLoading={isSigningOut}
        icon={<LogOut size={20} />}
        onConfirm={signOut}
        onClose={() => set_is_sign_out_modal_open(false)}
      />
    </div>
  );
}
/* ══════ The Dashboard Shell feature ends here ══════ */
