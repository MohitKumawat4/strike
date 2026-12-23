/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Super Admin & Admin Command Center
 *
 * Adapted to Strike's Deep Forest (#1e2821) + Electric Lime (#d6f58a) +
 * Warm Ivory (#f5f6f0) design system with Light/Dark theme support,
 * 100% real database telemetry & Recharts visualizations (zero dummy data),
 * full-width space-optimized layouts (320px mobile -> 1920px+ desktop/TV),
 * and mandatory custom <ConfirmModal /> on all privileged actions.
 * ═══════════════════════════════════════════════════════════════════════════ */
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Building2,
  Calculator,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  FileClock,
  Globe,
  Inbox,
  IndianRupee,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  MessageSquare,
  Moon,
  RefreshCw,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  UserCog,
  Users,
  X,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ConfirmModal } from "@/app/dashboard/_components/confirm-modal";
import { DashboardBrand } from "@/app/dashboard/_components/dashboard-brand";
import shellStyles from "@/app/dashboard/_components/dashboard-shell.module.css";
import type {
  AdminErrorLogItem,
  AuditLogEntry,
  ChangeLogEntry,
  CompanySettings,
  PlanConfig,
  SiteNotice,
  SiteVisitorRecord,
  UserProfile,
  UserSubscription,
} from "@/shared/types";

/* ══════ Types & Helpers start here ══════ */

type AdminTab =
  | "overview"
  | "expenses"
  | "users"
  | "admins"
  | "error_logs"
  | "notices"
  | "plans"
  | "visitors_logs"
  | "settings";

type ExpenseRange = "today" | "7d" | "30d" | "month" | "year" | "all";

type PerUserCostRow = {
  user_id: string;
  email: string;
  full_name: string;
  role: string;
  plan_code: string;
  plan_status: string;
  emails_used: number;
  email_limit: number;
  utilization_pct: number;
  ai_calls: number;
  input_tokens: number;
  output_tokens: number;
  ai_cost_inr: number;
  whatsapp_delivered: number;
  whatsapp_cost_inr: number;
  total_cost_inr: number;
};

type AdminUserRow = UserProfile & {
  subscription: UserSubscription | null;
  metrics?: {
    mailbox_count: number;
    email_count: number;
    delivery_count: number;
    error_count: number;
  };
};

type MailboxHealthRow = {
  id: string;
  user_id: string;
  user_email: string;
  provider: string;
  email_address: string;
  connection_status: string;
  last_successful_sync_at: string | null;
  watch_expiration: string | null;
  last_error_code: string | null;
  last_error_at: string | null;
  created_at: string;
};

type OverviewPayload = {
  me: UserProfile;
  generated_at?: string;
  stats: {
    total_users: number;
    active_trials: number;
    total_visitors: number;
    visitors_24h: number;
    total_ai_credits_used: number;
    total_ai_credits_allocated?: number;
    total_whatsapp_sent: number;
    total_errors: number;
    warnings_count?: number;
    total_emails?: number;
    emails_24h?: number;
    total_deliveries?: number;
    deliveries_success?: number;
    delivery_success_rate?: number;
    total_ai_triaged?: number;
    total_summaries?: number;
    total_input_tokens?: number;
    total_output_tokens?: number;
    estimated_cost_usd?: number;
    estimated_cost_inr?: number;
    connected_mailboxes?: number;
    healthy_mailboxes?: number;
  };
  expenses?: {
    range: ExpenseRange;
    usd_to_inr: number;
    whatsapp_rate_inr: number;
    ai_calls: number;
    input_tokens: number;
    output_tokens: number;
    ai_cost_usd: number;
    ai_cost_inr: number;
    whatsapp_delivered: number;
    whatsapp_cost_inr: number;
    total_variable_cost_inr: number;
    cost_per_email_inr: number;
    per_user_costs: PerUserCostRow[];
  };
  analytics?: {
    daily_activity: Array<{
      key: string;
      label: string;
      emails: number;
      deliveries: number;
      errors: number;
      ai_cost_inr?: number;
      wa_cost_inr?: number;
    }>;
    delivery_status: Array<{ status: string; count: number }>;
    ai_categories: Array<{ category: string; count: number }>;
    ai_importance: Array<{ importance: string; count: number }>;
    ai_models: Array<{
      model: string;
      invokes: number;
      input_tokens: number;
      output_tokens: number;
      cost_usd: number;
      cost_inr: number;
    }>;
    error_layers: Array<{ layer: string; errors: number; warnings: number; info: number }>;
    top_error_codes: Array<{ code: string; layer: string; severity: string; count: number }>;
    visitor_devices: Array<{ device: string; count: number }>;
  };
  mailboxes?: MailboxHealthRow[];
  mini_app_votes?: Array<{ id: string; label: string; votes: number; pct: number }>;
  mini_app_voters?: number;
  recent_visitors: SiteVisitorRecord[];
  notices: SiteNotice[];
  plans: PlanConfig[];
  audit_logs: AuditLogEntry[];
  change_logs: ChangeLogEntry[];
  company: CompanySettings | null;
  resend_configured: boolean;
  smtp_configured?: boolean;
  anthropic_configured?: boolean;
};

type PlanDraft = {
  duration_days: number;
  ai_credit_limit: number;
  whatsapp_alert_limit: number;
  daily_ai_cap: number;
  max_mailboxes: number;
};

const DELIVERY_STATUS_COLORS: Record<string, string> = {
  delivered: "#506b38",
  accepted: "#7d9d4e",
  sent: "#97b275",
  pending: "#b88a44",
  queued: "#c9a66b",
  skipped: "#8d9986",
  failed: "#c2544a",
  dead_letter: "#992e26",
};

const CATEGORY_COLORS = ["#506b38", "#7d9d4e", "#4b8076", "#aa6937", "#8a6d4b", "#647a57", "#97b275"];

function format_number(value: number | undefined | null): string {
  return new Intl.NumberFormat("en-US").format(Number(value || 0));
}

function format_compact_tokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)}M`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}K`;
  return String(tokens);
}

function format_relative_time(iso: string | null | undefined): string {
  if (!iso) return "Never";
  const diffMs = Date.now() - Date.parse(iso);
  if (Number.isNaN(diffMs)) return "—";
  if (diffMs < 0) {
    const hrs = Math.round(Math.abs(diffMs) / 3_600_000);
    return hrs >= 24 ? `in ${Math.round(hrs / 24)}d` : `in ${hrs}h`;
  }
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

function get_initials(name: string | null | undefined, email: string): string {
  const src = (name || email || "AD").trim();
  const parts = src.split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

/* ══════ Types & Helpers end here ══════ */

export function AdminConsoleClient({
  initialProfile,
  fontVariable = "",
}: {
  initialProfile: UserProfile;
  fontVariable?: string;
}) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const isSuperAdmin = initialProfile.role === "super_admin";

  const [tab, setTab] = useState<AdminTab>("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [admins, setAdmins] = useState<UserProfile[]>([]);
  const [errorLogs, setErrorLogs] = useState<AdminErrorLogItem[]>([]);

  // Filters & search state
  const [userSearch, setUserSearch] = useState("");
  const [userStatusFilter, setUserStatusFilter] = useState<"all" | "active" | "suspended">("all");
  const [selectedClientId, setSelectedClientId] = useState("");
  const [selectedSeverity, setSelectedSeverity] = useState("all");
  const [selectedLayer, setSelectedLayer] = useState("all");
  const [errorSearch, setErrorSearch] = useState("");
  const [auditSearch, setAuditSearch] = useState("");
  const [expenseRange, setExpenseRange] = useState<ExpenseRange>("30d");
  const [statusMessage, setStatusMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  // Interactive Monthly Plan & Profit Simulator state (Admin What-If Calculator)
  const [profitSim, setProfitSim] = useState({
    monthlyPriceInr: 499,
    emailLimitPerUser: 1500,
    payingUsers: 10,
    avgUtilizationPct: 65,
    fixedInfraInr: 4500,
    aiCostPerEmailInr: 0.22,
    waCostPerAlertInr: 0.136,
    gatewayFeePct: 2.36,
  });

  // Forms
  const [noticeForm, setNoticeForm] = useState({
    title: "",
    message: "",
    level: "info" as "info" | "warning" | "maintenance",
    cta_label: "",
    cta_url: "",
  });
  const [broadcastForm, setBroadcastForm] = useState({
    audience: "all_users" as "all_users" | "trial_users" | "single_user",
    target_user_id: "",
    type: "system" as "system" | "maintenance" | "plan" | "offer",
    title: "",
    body: "",
  });
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [changelogForm, setChangelogForm] = useState({ version: "", title: "", public_notes: "" });
  const [planDrafts, setPlanDrafts] = useState<Record<string, PlanDraft>>({});
  const [companyForm, setCompanyForm] = useState({
    company_name: "Strike",
    support_email: "mohitkumawatwork@gmail.com",
    privacy_url: "/privacy",
    terms_url: "/terms",
    maintenance_mode: false,
    maintenance_message: "",
    admin_2fa_enabled: false,
  });

  // Custom ConfirmModal state
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    destructive?: boolean;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const showNotice = useCallback((text: string, kind: "success" | "error" = "success") => {
    setStatusMessage({ kind, text });
  }, []);

  /* ══════ Data Loaders start here ══════ */

  const loadAll = useCallback(
    async (isManual = false, rangeOverride?: ExpenseRange) => {
      if (isManual) setRefreshing(true);
      const activeRange = rangeOverride || expenseRange;
      try {
        const [ovRes, uRes] = await Promise.all([
          fetch(`/api/admin/overview?range=${encodeURIComponent(activeRange)}`, { cache: "no-store" }),
          fetch("/api/admin/users", { cache: "no-store" }),
        ]);

        if (ovRes.ok) {
          const ov = (await ovRes.json()) as OverviewPayload;
          setOverview(ov);
          if (ov.company) {
            setCompanyForm({
              company_name: ov.company.company_name,
              support_email: ov.company.support_email,
              privacy_url: ov.company.privacy_url,
              terms_url: ov.company.terms_url,
              maintenance_mode: ov.company.maintenance_mode,
              maintenance_message: ov.company.maintenance_message || "",
              admin_2fa_enabled: ov.company.admin_2fa_enabled === true,
            });
          }
          const nextDrafts: Record<string, PlanDraft> = {};
          for (const plan of ov.plans || []) {
            nextDrafts[plan.code] = {
              duration_days: plan.duration_days,
              ai_credit_limit: plan.ai_credit_limit,
              whatsapp_alert_limit: plan.whatsapp_alert_limit,
              daily_ai_cap: plan.daily_ai_cap,
              max_mailboxes: plan.max_mailboxes,
            };
          }
          setPlanDrafts(nextDrafts);
        }

        if (uRes.ok) {
          const ud = (await uRes.json()) as { users: AdminUserRow[] };
          setUsers(ud.users || []);
        }

        if (isSuperAdmin) {
          const aRes = await fetch("/api/admin/admins", { cache: "no-store" });
          if (aRes.ok) {
            const ad = (await aRes.json()) as { admins: UserProfile[] };
            setAdmins(ad.admins || []);
          }
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isSuperAdmin, expenseRange],
  );

  const loadErrorLogs = useCallback(async () => {
    const qs = new URLSearchParams();
    qs.set("limit", "100");
    if (selectedClientId) qs.set("user_id", selectedClientId);
    if (selectedSeverity !== "all") qs.set("severity", selectedSeverity);
    const res = await fetch(`/api/admin/error-logs?${qs.toString()}`, { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { logs: AdminErrorLogItem[] };
      setErrorLogs(data.logs || []);
    }
  }, [selectedClientId, selectedSeverity]);

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  useEffect(() => {
    if (tab === "error_logs") {
      void loadErrorLogs();
    }
  }, [tab, loadErrorLogs]);

  /* ══════ Data Loaders end here ══════ */

  function askConfirm(title: string, description: string, onConfirm: () => Promise<void>, destructive = false) {
    setConfirmState({ open: true, title, description, destructive, onConfirm });
  }

  async function runConfirmedAction() {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.onConfirm();
      setConfirmState(null);
      await loadAll(false);
      if (tab === "error_logs") await loadErrorLogs();
    } finally {
      setConfirmBusy(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/auth/logout", { method: "POST" });
    router.replace("/admin/login");
  }

  /* ══════ Derived Filters start here ══════ */

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userStatusFilter !== "all" && u.status !== userStatusFilter) return false;
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        (u.full_name || "").toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
      );
    });
  }, [users, userSearch, userStatusFilter]);

  const errorLayersAvailable = useMemo(() => {
    const set = new Set<string>();
    for (const log of errorLogs) set.add(log.layer || "system");
    return Array.from(set).sort();
  }, [errorLogs]);

  const filteredErrorLogs = useMemo(() => {
    const q = errorSearch.trim().toLowerCase();
    return errorLogs.filter((log) => {
      if (selectedLayer !== "all" && log.layer !== selectedLayer) return false;
      if (!q) return true;
      return (
        log.error_code.toLowerCase().includes(q) ||
        log.plain_summary.toLowerCase().includes(q) ||
        (log.error_message || "").toLowerCase().includes(q) ||
        (log.user_email || "").toLowerCase().includes(q)
      );
    });
  }, [errorLogs, selectedLayer, errorSearch]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    const list = overview?.audit_logs || [];
    if (!q) return list;
    return list.filter(
      (a) =>
        a.action.toLowerCase().includes(q) ||
        (a.actor_email || "").toLowerCase().includes(q) ||
        a.target_type.toLowerCase().includes(q),
    );
  }, [overview?.audit_logs, auditSearch]);

  /* ══════ Derived Filters end here ══════ */

  const navGroups: Array<{
    group: string;
    items: Array<{
      key: AdminTab;
      label: string;
      icon: typeof LayoutDashboard;
      superOnly?: boolean;
      badge?: number | string;
    }>;
  }> = [
    {
      group: "COMMAND",
      items: [
        { key: "overview", label: "Overview", icon: LayoutDashboard },
        { key: "expenses", label: "Expenses & Profit", icon: IndianRupee },
        {
          key: "error_logs",
          label: "Client Error Logs",
          icon: ShieldAlert,
          badge: overview?.stats.total_errors ? format_number(overview.stats.total_errors) : undefined,
        },
      ],
    },
    {
      group: "DIRECTORY",
      items: [
        { key: "users", label: "Users & Quotas", icon: Users, badge: users.length || undefined },
        { key: "admins", label: "Admin Access", icon: UserCog, superOnly: true, badge: admins.length || undefined },
      ],
    },
    {
      group: "OPERATIONS",
      items: [
        { key: "notices", label: "Notices & Inbox", icon: Megaphone },
        { key: "plans", label: "Trial & Plans", icon: Sliders },
        { key: "visitors_logs", label: "Visitors & Audit", icon: FileClock },
      ],
    },
    {
      group: "SYSTEM",
      items: [{ key: "settings", label: "Company & Settings", icon: Building2 }],
    },
  ];

  const activeNavMeta = navGroups
    .flatMap((g) => g.items)
    .find((item) => item.key === tab) || { label: "Overview" };

  const isDark = mounted && resolvedTheme === "dark";
  const chartGridColor = isDark ? "rgba(180, 192, 167, 0.14)" : "rgba(80, 107, 56, 0.12)";
  const chartAxisColor = isDark ? "#a8b49e" : "#66715c";
  const tooltipStyle = {
    backgroundColor: isDark ? "#1e2920" : "#fffefa",
    borderColor: isDark ? "#354333" : "#dee4d4",
    borderRadius: "10px",
    color: isDark ? "#ecf0e6" : "#273124",
    fontSize: "12px",
    boxShadow: "0 12px 28px rgba(0,0,0,0.14)",
  };

  function selectTab(next: AdminTab) {
    setTab(next);
    setMobileMenuOpen(false);
  }

  /* ══════ Sidebar Renderer starts here ══════ */
  const renderSidebarContent = (isDrawer = false) => (
    <>
      <div className="adm-sidebar-top">
        <div className="adm-brand-row">
          <DashboardBrand />
          {isDrawer && (
            <button
              type="button"
              className="adm-icon-btn adm-drawer-close"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <div className="adm-role-box">
          <span className="adm-role-avatar">
            <Shield size={14} />
          </span>
          <div className="adm-role-meta">
            <strong>{isSuperAdmin ? "Super Admin" : "Admin Console"}</strong>
            <small>2FA Elevated Session</small>
          </div>
          <span className="adm-live-dot" title="2FA session active" />
        </div>
      </div>

      <nav className="adm-nav" aria-label="Admin Console navigation">
        {navGroups.map((section) => {
          const visibleItems = section.items.filter((i) => !i.superOnly || isSuperAdmin);
          if (visibleItems.length === 0) return null;
          return (
            <div key={section.group} className="adm-nav-group">
              <div className="adm-nav-heading">{section.group}</div>
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const active = tab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => selectTab(item.key)}
                    className={`adm-nav-item ${active ? "active" : ""}`}
                  >
                    <Icon size={16} />
                    <span className="adm-nav-label">{item.label}</span>
                    {item.badge !== undefined && <span className="adm-nav-badge">{item.badge}</span>}
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="adm-sidebar-health">
        <div className="adm-health-row">
          <Database size={13} />
          <span>PostgreSQL</span>
          <span className="adm-health-ok">Online</span>
        </div>
        <div className="adm-health-row">
          <KeyRound size={13} />
          <span>Resend 2FA</span>
          <span className={overview?.resend_configured ? "adm-health-ok" : "adm-health-warn"}>
            {overview?.resend_configured ? "Active" : "Dev OTP"}
          </span>
        </div>
      </div>

      <div className="adm-sidebar-footer">
        <div className="adm-user-avatar">{get_initials(initialProfile.full_name, initialProfile.email)}</div>
        <div className="adm-user-meta">
          <strong>{initialProfile.full_name || "Administrator"}</strong>
          <small>{initialProfile.email}</small>
        </div>
        <button
          type="button"
          className="adm-signout-icon"
          title="Sign out of Admin Console"
          aria-label="Sign out of Admin Console"
          onClick={() =>
            askConfirm("Sign out of Admin Console?", "Your elevated 2FA admin session will be revoked immediately.", handleLogout, true)
          }
        >
          <LogOut size={15} />
        </button>
      </div>
    </>
  );
  /* ══════ Sidebar Renderer ends here ══════ */

  return (
    <div className={`dashboard-app ${shellStyles.shell} ${fontVariable} adm-root`}>
      {/* Scoped Admin Command Center Layout & Theme Styles */}
      <style>{`
        .adm-root {
          min-height: 100svh;
          background: var(--canvas);
          color: var(--ink);
        }
        .adm-sidebar {
          position: fixed;
          inset: 0 auto 0 0;
          width: 248px;
          height: 100svh;
          background: var(--forest, #1e2821);
          color: #edf2e5;
          display: flex;
          flex-direction: column;
          padding: 24px 16px 16px;
          z-index: 50;
          border-right: 1px solid #2d3a2f;
          overflow-y: auto;
        }
        .adm-sidebar-top { padding: 0 4px; }
        .adm-brand-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        .adm-sidebar .dashboard-brand {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          color: #edf2e5;
          font-size: 30px;
          line-height: 1;
          font-weight: 650;
          letter-spacing: -1.6px;
        }
        .adm-sidebar .dashboard-brand > svg { color: #d6f58a; width: 21px; height: 26px; }
        .adm-sidebar .dashboard-brand-dot { color: #d6f58a; }
        .adm-role-box {
          display: flex;
          align-items: center;
          gap: 10px;
          margin-top: 20px;
          padding: 10px 10px;
          border-radius: 10px;
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid #354537;
        }
        .adm-role-avatar {
          width: 30px;
          height: 30px;
          border-radius: 7px;
          background: #d6f58a;
          color: #1e2821;
          display: grid;
          place-items: center;
          flex-shrink: 0;
        }
        .adm-role-meta { min-width: 0; }
        .adm-role-meta strong { display: block; font-size: 12px; font-weight: 650; color: #f4f7ef; line-height: 1.2; }
        .adm-role-meta small { display: block; font-size: 10px; color: #a7b599; margin-top: 2px; }
        .adm-live-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #d6f58a;
          box-shadow: 0 0 0 3px rgba(214, 245, 138, 0.22);
          margin-left: auto;
          flex-shrink: 0;
        }
        .adm-nav {
          display: flex;
          flex-direction: column;
          gap: 16px;
          margin-top: 22px;
          flex: 1;
        }
        .adm-nav-group { display: flex; flex-direction: column; gap: 3px; }
        .adm-nav-heading {
          padding: 0 10px 4px;
          font-size: 10px;
          font-weight: 600;
          letter-spacing: 0.12em;
          color: #8c9c80;
        }
        .adm-nav-item {
          display: flex;
          align-items: center;
          gap: 10px;
          width: 100%;
          padding: 9px 11px;
          border-radius: 8px;
          border: 0;
          background: transparent;
          color: #b7c4ab;
          font-size: 13px;
          font-weight: 500;
          text-align: left;
          transition: background 0.14s ease, color 0.14s ease;
        }
        .adm-nav-item:hover { background: #2c3a2d; color: #ffffff; }
        .adm-nav-item.active {
          background: #d6f58a;
          color: #1e2821;
          font-weight: 650;
        }
        .adm-nav-label { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .adm-nav-badge {
          font-size: 10px;
          font-weight: 600;
          padding: 2px 6px;
          border-radius: 999px;
          background: #334332;
          color: #dce8ca;
          font-variant-numeric: tabular-nums;
        }
        .adm-nav-item.active .adm-nav-badge {
          background: rgba(30, 40, 33, 0.15);
          color: #1e2821;
        }
        .adm-sidebar-health {
          margin-top: 16px;
          padding: 10px 11px;
          border-radius: 9px;
          background: rgba(255, 255, 255, 0.03);
          border: 1px solid #303f32;
          display: flex;
          flex-direction: column;
          gap: 7px;
          font-size: 11px;
          color: #b4c0a7;
        }
        .adm-health-row { display: flex; align-items: center; gap: 7px; }
        .adm-health-ok { margin-left: auto; color: #d6f58a; font-weight: 600; font-size: 10px; }
        .adm-health-warn { margin-left: auto; color: #f0c27b; font-weight: 600; font-size: 10px; }
        .adm-sidebar-footer {
          margin-top: 14px;
          padding-top: 14px;
          border-top: 1px solid #334235;
          display: flex;
          align-items: center;
          gap: 9px;
        }
        .adm-user-avatar {
          width: 32px;
          height: 32px;
          border-radius: 50%;
          background: #e0e9d1;
          color: #2f4222;
          font-size: 11px;
          font-weight: 700;
          display: grid;
          place-items: center;
          flex-shrink: 0;
        }
        .adm-user-meta { flex: 1; min-width: 0; }
        .adm-user-meta strong { display: block; font-size: 12px; color: #f2f6ec; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .adm-user-meta small { display: block; font-size: 10px; color: #9eac93; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .adm-signout-icon {
          width: 30px;
          height: 30px;
          border-radius: 7px;
          border: 0;
          background: transparent;
          color: #b4c0a7;
          display: grid;
          place-items: center;
          flex-shrink: 0;
        }
        .adm-signout-icon:hover { background: rgba(255,255,255,0.08); color: #f6b8a0; }

        /* Main Viewport Shell */
        .adm-main-wrap {
          margin-left: 248px;
          width: calc(100% - 248px);
          min-height: 100svh;
          display: flex;
          flex-direction: column;
        }
        .adm-header {
          position: sticky;
          top: 0;
          z-index: 30;
          height: 68px;
          padding: 0 28px;
          background: var(--canvas);
          border-bottom: 1px solid var(--line);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
        }
        .adm-header-left { display: flex; align-items: center; gap: 12px; min-width: 0; }
        .adm-mobile-btn {
          display: none;
          width: 36px;
          height: 36px;
          border-radius: 8px;
          border: 1px solid var(--line);
          background: var(--surface);
          color: var(--ink);
          place-items: center;
        }
        .adm-breadcrumb { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--muted); }
        .adm-breadcrumb strong { color: var(--ink); font-weight: 650; }
        .adm-header-right { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
        .adm-updated { font-size: 11px; color: var(--muted); font-variant-numeric: tabular-nums; }
        .adm-icon-btn {
          height: 34px;
          min-width: 34px;
          padding: 0 10px;
          border-radius: 8px;
          border: 1px solid var(--line);
          background: var(--surface);
          color: var(--ink);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          font-size: 12px;
          font-weight: 600;
          transition: border-color 0.15s ease, background 0.15s ease;
        }
        .adm-icon-btn:hover { border-color: var(--focus-ring); background: var(--surface-muted); }
        .adm-drawer-close { background: #2c3a2d; border-color: #415241; color: #edf2e5; }
        .adm-content {
          width: 100%;
          max-width: 1680px;
          margin: 0 auto;
          padding: 24px 28px 40px;
          display: flex;
          flex-direction: column;
          gap: 20px;
        }

        /* Section Header */
        .adm-page-head {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px;
        }
        .adm-page-title {
          margin: 0;
          font-size: 22px;
          font-weight: 700;
          letter-spacing: -0.025em;
          color: var(--ink);
        }
        .adm-page-sub {
          margin: 4px 0 0;
          font-size: 13px;
          color: var(--muted);
        }

        /* Surfaces & Cards */
        .adm-card {
          background: var(--surface);
          border: 1px solid var(--line);
          border-radius: 14px;
          padding: 20px;
          box-shadow: var(--card-shadow);
          min-width: 0;
        }
        .adm-card-head {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 16px;
          flex-wrap: wrap;
        }
        .adm-card-title {
          margin: 0;
          font-size: 14px;
          font-weight: 650;
          color: var(--ink);
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .adm-card-sub {
          margin: 3px 0 0;
          font-size: 12px;
          color: var(--muted);
        }

        /* Grids */
        .adm-kpi-grid {
          display: grid;
          grid-template-columns: repeat(6, minmax(0, 1fr));
          gap: 14px;
        }
        .adm-grid-12 {
          display: grid;
          grid-template-columns: repeat(12, minmax(0, 1fr));
          gap: 16px;
          align-items: stretch;
        }
        .adm-col-8 { grid-column: span 8; min-width: 0; }
        .adm-col-7 { grid-column: span 7; min-width: 0; }
        .adm-col-6 { grid-column: span 6; min-width: 0; }
        .adm-col-5 { grid-column: span 5; min-width: 0; }
        .adm-col-4 { grid-column: span 4; min-width: 0; }
        .adm-col-12 { grid-column: span 12; min-width: 0; }

        /* KPI Card */
        .adm-kpi {
          background: var(--surface);
          border: 1px solid var(--line);
          border-radius: 14px;
          padding: 16px 16px 15px;
          box-shadow: var(--card-shadow);
          display: flex;
          flex-direction: column;
          gap: 10px;
          transition: border-color 0.15s ease, transform 0.15s ease;
        }
        .adm-kpi:hover { border-color: var(--focus-ring); }
        .adm-kpi-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .adm-kpi-label { font-size: 11px; font-weight: 600; color: var(--muted); letter-spacing: 0.02em; }
        .adm-kpi-icon {
          width: 30px;
          height: 30px;
          border-radius: 8px;
          display: grid;
          place-items: center;
          flex-shrink: 0;
        }
        .adm-kpi-val {
          font-size: 24px;
          font-weight: 750;
          letter-spacing: -0.03em;
          color: var(--ink);
          line-height: 1.1;
          font-variant-numeric: tabular-nums;
        }
        .adm-kpi-meta {
          font-size: 11px;
          color: var(--muted);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
        }

        /* Tables */
        .adm-table-wrap { width: 100%; overflow-x: auto; }
        .adm-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 13px;
          font-variant-numeric: tabular-nums;
        }
        .adm-table th {
          text-align: left;
          padding: 10px 10px;
          font-size: 11px;
          font-weight: 650;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          color: var(--muted);
          border-bottom: 1px solid var(--line);
          white-space: nowrap;
        }
        .adm-table td {
          padding: 12px 10px;
          border-bottom: 1px solid var(--line-subtle);
          vertical-align: middle;
          color: var(--ink);
        }
        .adm-table tbody tr:hover td { background: var(--surface-muted); }

        /* Badges & Pills */
        .adm-pill {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 3px 9px;
          border-radius: 999px;
          font-size: 11px;
          font-weight: 650;
          white-space: nowrap;
        }
        .adm-pill-lime { background: var(--surface-pill); color: var(--brand-plum); }
        .adm-pill-ok { background: var(--tint-rose-bg); color: var(--success); }
        .adm-pill-warn { background: var(--tint-peach-bg); color: var(--warning); }
        .adm-pill-err { background: rgba(194, 84, 74, 0.14); color: #b83b31; }
        .adm-pill-muted { background: var(--surface-muted); color: var(--muted); }

        /* Progress Bar */
        .adm-bar-track {
          height: 6px;
          width: 100%;
          border-radius: 999px;
          background: var(--surface-muted);
          overflow: hidden;
          margin-top: 5px;
        }
        .adm-bar-fill {
          height: 100%;
          border-radius: 999px;
          background: var(--brand-plum);
          transition: width 0.25s ease;
        }

        /* Inputs & Buttons */
        .adm-field { display: flex; flex-direction: column; gap: 6px; }
        .adm-label { font-size: 12px; font-weight: 650; color: var(--ink); }
        .adm-hint { font-size: 11px; color: var(--muted); margin-top: -2px; }
        .adm-input, .adm-select, .adm-textarea {
          width: 100%;
          padding: 9px 12px;
          border-radius: 9px;
          border: 1px solid var(--field-border);
          background: var(--field);
          color: var(--ink);
          font-size: 13px;
          font-family: inherit;
        }
        .adm-input:focus, .adm-select:focus, .adm-textarea:focus {
          outline: 2px solid var(--focus-ring);
          outline-offset: 1px;
          background: var(--surface);
        }
        .adm-btn-primary {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          padding: 9px 16px;
          border-radius: 9px;
          border: 1px solid #abc873;
          background: var(--btn-primary-bg);
          color: var(--btn-primary-text);
          font-size: 13px;
          font-weight: 700;
          transition: background 0.15s ease, opacity 0.15s ease;
        }
        .adm-btn-primary:hover:not(:disabled) { background: var(--btn-primary-hover); }
        .adm-btn-primary:disabled { opacity: 0.55; cursor: not-allowed; }
        .adm-btn-secondary {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 7px 12px;
          border-radius: 8px;
          border: 1px solid var(--line);
          background: var(--btn-secondary-bg);
          color: var(--btn-secondary-text);
          font-size: 12px;
          font-weight: 600;
        }
        .adm-btn-secondary:hover:not(:disabled) { background: var(--btn-secondary-hover); border-color: var(--focus-ring); }
        .adm-btn-danger {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 7px 12px;
          border-radius: 8px;
          border: 1px solid rgba(194, 84, 74, 0.35);
          background: rgba(194, 84, 74, 0.1);
          color: #b83b31;
          font-size: 12px;
          font-weight: 650;
        }
        .adm-btn-danger:hover { background: rgba(194, 84, 74, 0.18); }

        /* Toggle Switch */
        .adm-switch {
          position: relative;
          width: 44px;
          height: 24px;
          border-radius: 999px;
          border: 0;
          background: var(--line);
          transition: background 0.18s ease;
          flex-shrink: 0;
          padding: 0;
        }
        .adm-switch[data-on="true"] { background: #c2544a; }
        .adm-switch-thumb {
          position: absolute;
          top: 3px;
          left: 3px;
          width: 18px;
          height: 18px;
          border-radius: 50%;
          background: #ffffff;
          transition: transform 0.18s ease;
          box-shadow: 0 1px 3px rgba(0,0,0,0.25);
        }
        .adm-switch[data-on="true"] .adm-switch-thumb { transform: translateX(20px); }

        /* Status Toast */
        .adm-toast {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 11px 15px;
          border-radius: 10px;
          font-size: 13px;
          font-weight: 550;
        }
        .adm-toast-ok { background: var(--priority-surface); border: 1px solid var(--priority-line); color: var(--ink); }
        .adm-toast-err { background: rgba(194, 84, 74, 0.12); border: 1px solid rgba(194, 84, 74, 0.32); color: #b83b31; }

        /* Mobile Drawer */
        .adm-mobile-overlay {
          position: fixed;
          inset: 0;
          background: rgba(16, 25, 14, 0.65);
          backdrop-filter: blur(4px);
          z-index: 90;
          display: flex;
        }
        .adm-mobile-drawer {
          width: 276px;
          max-width: calc(100vw - 44px);
          height: 100svh;
          background: var(--forest, #1e2821);
          color: #edf2e5;
          padding: 22px 16px 16px;
          display: flex;
          flex-direction: column;
          overflow-y: auto;
          box-shadow: 16px 0 48px rgba(0,0,0,0.35);
        }

        /* Responsive Breakpoints (320px -> 1920px+) */
        @media (max-width: 1380px) {
          .adm-kpi-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        }
        @media (max-width: 1080px) {
          .adm-sidebar { display: none; }
          .adm-main-wrap { margin-left: 0; width: 100%; }
          .adm-mobile-btn { display: grid; }
          .adm-col-8, .adm-col-7, .adm-col-6, .adm-col-5, .adm-col-4 { grid-column: span 12; }
        }
        @media (max-width: 720px) {
          .adm-header { padding: 0 16px; height: 60px; }
          .adm-content { padding: 18px 16px 32px; }
          .adm-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .adm-updated { display: none; }
        }
        @media (max-width: 440px) {
          .adm-kpi-grid { grid-template-columns: 1fr; }
        }
        @keyframes admSpin { to { transform: rotate(360deg); } }
        .adm-spin { animation: admSpin 0.8s linear infinite; }
      `}</style>

      {/* Fixed Desktop Sidebar */}
      <aside className={`adm-sidebar ${shellStyles.sidebarSurface}`}>
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="adm-mobile-overlay" onClick={() => setMobileMenuOpen(false)}>
          <aside className={`adm-mobile-drawer ${shellStyles.sidebarSurface}`} onClick={(e) => e.stopPropagation()}>
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="adm-main-wrap">
        {/* Sticky Top Bar */}
        <header className="adm-header">
          <div className="adm-header-left">
            <button
              type="button"
              className="adm-mobile-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={18} />
            </button>
            <div className="adm-breadcrumb">
              <span>Admin Console</span>
              <span style={{ opacity: 0.45 }}>/</span>
              <strong>{activeNavMeta.label}</strong>
            </div>
          </div>

          <div className="adm-header-right">
            {overview?.generated_at && (
              <span className="adm-updated">
                Live · {new Date(overview.generated_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
              </span>
            )}
            <button
              type="button"
              className="adm-icon-btn"
              onClick={() => void loadAll(true)}
              disabled={refreshing}
              title="Refresh live database telemetry"
            >
              <RefreshCw size={14} className={refreshing ? "adm-spin" : ""} />
              <span>{refreshing ? "Syncing…" : "Refresh"}</span>
            </button>
            <button
              type="button"
              className="adm-icon-btn"
              onClick={() => setTheme(isDark ? "light" : "dark")}
              aria-label="Toggle light and dark theme"
              title={isDark ? "Switch to light mode" : "Switch to dark mode"}
            >
              {isDark ? <Sun size={15} /> : <Moon size={15} />}
            </button>
            <button
              type="button"
              className="adm-icon-btn"
              onClick={() =>
                askConfirm("Sign out of Admin Console?", "Your elevated 2FA admin session will be closed.", handleLogout, true)
              }
            >
              <LogOut size={14} />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        {/* Full-Width Workspace */}
        <main className="adm-content">
          {statusMessage && (
            <div className={`adm-toast ${statusMessage.kind === "error" ? "adm-toast-err" : "adm-toast-ok"}`}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                {statusMessage.kind === "error" ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
                {statusMessage.text}
              </span>
              <button
                type="button"
                onClick={() => setStatusMessage(null)}
                style={{ background: "transparent", border: 0, color: "inherit", padding: 2 }}
                aria-label="Dismiss notification"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {loading && !overview ? (
            <div className="adm-card" style={{ padding: 48, textAlign: "center", color: "var(--muted)" }}>
              Loading live platform telemetry from PostgreSQL…
            </div>
          ) : (
            <>
              {/* ══════ TAB 1: OVERVIEW (EXECUTIVE COMMAND CENTER) ══════ */}
              {tab === "overview" && overview && (
                <>
                  <div className="adm-page-head">
                    <div>
                      <h1 className="adm-page-title">Platform Command Center</h1>
                      <p className="adm-page-sub">
                        Live operational telemetry across emails, AI triage, WhatsApp deliveries, mailboxes, and error logs.
                      </p>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {overview.company?.maintenance_mode && (
                        <span className="adm-pill adm-pill-err">
                          <AlertTriangle size={12} /> Maintenance Mode ON
                        </span>
                      )}
                      <span className="adm-pill adm-pill-lime">
                        <ShieldCheck size={12} /> {isSuperAdmin ? "Super Admin" : "Admin"} Verified
                      </span>
                    </div>
                  </div>

                  {/* 6-Column Executive KPI Strip */}
                  <section className="adm-kpi-grid" aria-label="Key platform metrics">
                    <div className="adm-kpi">
                      <div className="adm-kpi-top">
                        <span className="adm-kpi-label">USERS &amp; TRIALS</span>
                        <span className="adm-kpi-icon" style={{ background: "var(--tint-rose-bg)", color: "var(--tint-rose-icon)" }}>
                          <Users size={15} />
                        </span>
                      </div>
                      <div className="adm-kpi-val">{format_number(overview.stats.total_users)}</div>
                      <div className="adm-kpi-meta">
                        <span>{format_number(overview.stats.active_trials)} active 7d trials</span>
                        <button type="button" onClick={() => setTab("users")} style={{ border: 0, background: "transparent", color: "var(--brand-plum)", fontWeight: 650, fontSize: 11 }}>
                          View →
                        </button>
                      </div>
                    </div>

                    <div className="adm-kpi">
                      <div className="adm-kpi-top">
                        <span className="adm-kpi-label">SYNCED EMAILS</span>
                        <span className="adm-kpi-icon" style={{ background: "var(--tint-mauve-bg)", color: "var(--tint-mauve-icon)" }}>
                          <Inbox size={15} />
                        </span>
                      </div>
                      <div className="adm-kpi-val">{format_number(overview.stats.total_emails)}</div>
                      <div className="adm-kpi-meta">
                        <span>+{format_number(overview.stats.emails_24h)} last 24h</span>
                        <span>Live DB</span>
                      </div>
                    </div>

                    <div className="adm-kpi">
                      <div className="adm-kpi-top">
                        <span className="adm-kpi-label">WHATSAPP DELIVERY</span>
                        <span className="adm-kpi-icon" style={{ background: "var(--tint-berry-bg)", color: "var(--tint-berry-icon)" }}>
                          <MessageSquare size={15} />
                        </span>
                      </div>
                      <div className="adm-kpi-val">{overview.stats.delivery_success_rate ?? 0}%</div>
                      <div className="adm-kpi-meta">
                        <span>{format_number(overview.stats.total_deliveries)} total outbox</span>
                        <span>{format_number(overview.stats.deliveries_success)} ok</span>
                      </div>
                    </div>

                    <div className="adm-kpi">
                      <div className="adm-kpi-top">
                        <span className="adm-kpi-label">AI INTELLIGENCE</span>
                        <span className="adm-kpi-icon" style={{ background: "var(--tint-rose-bg)", color: "var(--tint-rose-icon)" }}>
                          <Sparkles size={15} />
                        </span>
                      </div>
                      <div className="adm-kpi-val">{format_number(overview.stats.total_ai_triaged)}</div>
                      <div className="adm-kpi-meta">
                        <span>{format_number(overview.stats.total_summaries)} summaries</span>
                        <span>${overview.stats.estimated_cost_usd ?? 0} / ₹{overview.stats.estimated_cost_inr ?? 0}</span>
                      </div>
                    </div>

                    <div className="adm-kpi">
                      <div className="adm-kpi-top">
                        <span className="adm-kpi-label">MAILBOXES HEALTH</span>
                        <span className="adm-kpi-icon" style={{ background: "var(--tint-berry-bg)", color: "var(--tint-berry-icon)" }}>
                          <Mail size={15} />
                        </span>
                      </div>
                      <div className="adm-kpi-val">
                        {overview.stats.healthy_mailboxes ?? 0}
                        <span style={{ fontSize: 15, fontWeight: 500, color: "var(--muted)" }}>
                          {" "}/ {overview.stats.connected_mailboxes ?? 0}
                        </span>
                      </div>
                      <div className="adm-kpi-meta">
                        <span>Gmail OAuth + Push</span>
                        <span style={{ color: "var(--success)", fontWeight: 600 }}>Synced</span>
                      </div>
                    </div>

                    <div className="adm-kpi">
                      <div className="adm-kpi-top">
                        <span className="adm-kpi-label">SYSTEM ERRORS</span>
                        <span className="adm-kpi-icon" style={{ background: "var(--tint-peach-bg)", color: "var(--tint-peach-icon)" }}>
                          <ShieldAlert size={15} />
                        </span>
                      </div>
                      <div className="adm-kpi-val">{format_number(overview.stats.total_errors)}</div>
                      <div className="adm-kpi-meta">
                        <span>{format_number(overview.stats.warnings_count)} warnings</span>
                        <button type="button" onClick={() => setTab("error_logs")} style={{ border: 0, background: "transparent", color: "var(--warning)", fontWeight: 650, fontSize: 11 }}>
                          Inspect →
                        </button>
                      </div>
                    </div>
                  </section>

                  {/* Row 2: 14-Day Activity Area Chart (8 cols) + Delivery Status Donut (4 cols) */}
                  <section className="adm-grid-12">
                    <div className="adm-card adm-col-8">
                      <div className="adm-card-head">
                        <div>
                          <h2 className="adm-card-title">
                            <Activity size={16} /> 14-Day Platform Throughput
                          </h2>
                          <p className="adm-card-sub">
                            Daily ingested emails, WhatsApp outbox dispatches, and critical/error events (UTC).
                          </p>
                        </div>
                        <div style={{ display: "flex", gap: 12, fontSize: 11, color: "var(--muted)" }}>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                            <span style={{ width: 9, height: 9, borderRadius: 2, background: "#506b38" }} /> Emails
                          </span>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                            <span style={{ width: 9, height: 9, borderRadius: 2, background: "#97b275" }} /> Deliveries
                          </span>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                            <span style={{ width: 9, height: 9, borderRadius: 2, background: "#c2544a" }} /> Errors
                          </span>
                        </div>
                      </div>
                      <div style={{ width: "100%", height: 280 }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={overview.analytics?.daily_activity || []} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}>
                            <defs>
                              <linearGradient id="gradEmails" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#506b38" stopOpacity={0.35} />
                                <stop offset="95%" stopColor="#506b38" stopOpacity={0.02} />
                              </linearGradient>
                              <linearGradient id="gradDeliveries" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#97b275" stopOpacity={0.35} />
                                <stop offset="95%" stopColor="#97b275" stopOpacity={0.02} />
                              </linearGradient>
                              <linearGradient id="gradErrors" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#c2544a" stopOpacity={0.28} />
                                <stop offset="95%" stopColor="#c2544a" stopOpacity={0.02} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} vertical={false} />
                            <XAxis dataKey="label" tick={{ fill: chartAxisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                            <YAxis tick={{ fill: chartAxisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                            <Tooltip contentStyle={tooltipStyle} />
                            <Area type="monotone" dataKey="emails" name="Emails Ingested" stroke="#506b38" strokeWidth={2.2} fill="url(#gradEmails)" />
                            <Area type="monotone" dataKey="deliveries" name="WhatsApp Dispatches" stroke="#97b275" strokeWidth={2} fill="url(#gradDeliveries)" />
                            <Area type="monotone" dataKey="errors" name="Errors" stroke="#c2544a" strokeWidth={1.8} fill="url(#gradErrors)" />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="adm-card adm-col-4" style={{ display: "flex", flexDirection: "column" }}>
                      <div className="adm-card-head">
                        <div>
                          <h2 className="adm-card-title">
                            <MessageSquare size={16} /> Outbox Delivery Mix
                          </h2>
                          <p className="adm-card-sub">Status breakdown across delivery_outbox</p>
                        </div>
                      </div>
                      {(overview.analytics?.delivery_status || []).length === 0 ? (
                        <div style={{ flex: 1, display: "grid", placeItems: "center", color: "var(--muted)", fontSize: 13 }}>
                          No delivery records yet.
                        </div>
                      ) : (
                        <>
                          <div style={{ width: "100%", height: 180, position: "relative" }}>
                            <ResponsiveContainer width="100%" height="100%">
                              <PieChart>
                                <Pie
                                  data={overview.analytics?.delivery_status || []}
                                  dataKey="count"
                                  nameKey="status"
                                  cx="50%"
                                  cy="50%"
                                  innerRadius={52}
                                  outerRadius={78}
                                  paddingAngle={2}
                                >
                                  {(overview.analytics?.delivery_status || []).map((entry) => (
                                    <Cell
                                      key={entry.status}
                                      fill={DELIVERY_STATUS_COLORS[entry.status] || "#7d9d4e"}
                                    />
                                  ))}
                                </Pie>
                                <Tooltip contentStyle={tooltipStyle} />
                              </PieChart>
                            </ResponsiveContainer>
                            <div
                              style={{
                                position: "absolute",
                                inset: 0,
                                display: "flex",
                                flexDirection: "column",
                                alignItems: "center",
                                justifyContent: "center",
                                pointerEvents: "none",
                              }}
                            >
                              <strong style={{ fontSize: 20, fontVariantNumeric: "tabular-nums" }}>
                                {overview.stats.delivery_success_rate ?? 0}%
                              </strong>
                              <span style={{ fontSize: 10, color: "var(--muted)" }}>Delivered</span>
                            </div>
                          </div>
                          <div style={{ display: "flex", flexDirection: "column", gap: 7, marginTop: 10 }}>
                            {(overview.analytics?.delivery_status || []).slice(0, 5).map((entry) => (
                              <div key={entry.status} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
                                <span
                                  style={{
                                    width: 9,
                                    height: 9,
                                    borderRadius: 3,
                                    background: DELIVERY_STATUS_COLORS[entry.status] || "#7d9d4e",
                                    flexShrink: 0,
                                  }}
                                />
                                <span style={{ flex: 1, textTransform: "capitalize", color: "var(--ink)" }}>{entry.status}</span>
                                <strong style={{ fontVariantNumeric: "tabular-nums" }}>{format_number(entry.count)}</strong>
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  </section>

                  {/* Row 3: AI Triage & Cost Telemetry (6 cols) + Pipeline Errors by Layer (6 cols) */}
                  <section className="adm-grid-12">
                    <div className="adm-card adm-col-6">
                      <div className="adm-card-head">
                        <div>
                          <h2 className="adm-card-title">
                            <Cpu size={16} /> AI Triage Categories &amp; Token Spend
                          </h2>
                          <p className="adm-card-sub">
                            {format_compact_tokens(overview.stats.total_input_tokens || 0)} input ·{" "}
                            {format_compact_tokens(overview.stats.total_output_tokens || 0)} output tokens across{" "}
                            {format_number(overview.stats.total_ai_triaged)} runs
                          </p>
                        </div>
                        <span className="adm-pill adm-pill-lime">
                          Est. ${overview.stats.estimated_cost_usd ?? 0} (₹{overview.stats.estimated_cost_inr ?? 0})
                        </span>
                      </div>

                      {(overview.analytics?.ai_categories || []).length > 0 ? (
                        <div style={{ width: "100%", height: 210 }}>
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart
                              data={overview.analytics?.ai_categories || []}
                              layout="vertical"
                              margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
                            >
                              <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} horizontal={false} />
                              <XAxis type="number" tick={{ fill: chartAxisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                              <YAxis
                                type="category"
                                dataKey="category"
                                width={95}
                                tick={{ fill: chartAxisColor, fontSize: 11 }}
                                axisLine={false}
                                tickLine={false}
                              />
                              <Tooltip contentStyle={tooltipStyle} />
                              <Bar dataKey="count" name="Emails" radius={[0, 6, 6, 0]} barSize={16}>
                                {(overview.analytics?.ai_categories || []).map((entry, index) => (
                                  <Cell key={entry.category} fill={CATEGORY_COLORS[index % CATEGORY_COLORS.length]} />
                                ))}
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      ) : (
                        <p style={{ color: "var(--muted)", fontSize: 13 }}>No AI triage results recorded yet.</p>
                      )}

                      {/* Model Breakdown Mini Table */}
                      {(overview.analytics?.ai_models || []).length > 0 && (
                        <div className="adm-table-wrap" style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--line-subtle)" }}>
                          <table className="adm-table" style={{ fontSize: 12 }}>
                            <thead>
                              <tr>
                                <th>Model</th>
                                <th>Calls</th>
                                <th>Tokens (In / Out)</th>
                                <th>Est. Cost</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(overview.analytics?.ai_models || []).slice(0, 4).map((m) => (
                                <tr key={m.model}>
                                  <td style={{ fontWeight: 600 }}>{m.model}</td>
                                  <td>{format_number(m.invokes)}</td>
                                  <td>
                                    {format_compact_tokens(m.input_tokens)} / {format_compact_tokens(m.output_tokens)}
                                  </td>
                                  <td>
                                    ${m.cost_usd.toFixed(4)} <span style={{ color: "var(--muted)" }}>(₹{m.cost_inr.toFixed(2)})</span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    <div className="adm-card adm-col-6">
                      <div className="adm-card-head">
                        <div>
                          <h2 className="adm-card-title">
                            <ShieldAlert size={16} /> Pipeline Errors by Layer
                          </h2>
                          <p className="adm-card-sub">
                            Recent 2,000 log events grouped by processing stage &amp; top error codes
                          </p>
                        </div>
                        <button type="button" className="adm-btn-secondary" onClick={() => setTab("error_logs")}>
                          Open Logs <ArrowUpRight size={13} />
                        </button>
                      </div>

                      {(overview.analytics?.error_layers || []).length > 0 ? (
                        <div style={{ width: "100%", height: 210 }}>
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={overview.analytics?.error_layers || []} margin={{ top: 4, right: 12, left: -14, bottom: 4 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} vertical={false} />
                              <XAxis dataKey="layer" tick={{ fill: chartAxisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                              <YAxis tick={{ fill: chartAxisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                              <Tooltip contentStyle={tooltipStyle} />
                              <Bar dataKey="errors" name="Errors" stackId="a" fill="#c2544a" radius={[0, 0, 0, 0]} barSize={26} />
                              <Bar dataKey="warnings" name="Warnings" stackId="a" fill="#d99a4e" radius={[6, 6, 0, 0]} barSize={26} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      ) : (
                        <p style={{ color: "var(--muted)", fontSize: 13 }}>No pipeline errors recorded.</p>
                      )}

                      {(overview.analytics?.top_error_codes || []).length > 0 && (
                        <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--line-subtle)", display: "flex", flexDirection: "column", gap: 8 }}>
                          <div style={{ fontSize: 11, fontWeight: 650, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                            Top Error Codes
                          </div>
                          {(overview.analytics?.top_error_codes || []).slice(0, 4).map((c) => (
                            <div
                              key={`${c.code}-${c.layer}`}
                              style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, fontSize: 12 }}
                            >
                              <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                                <span className={`adm-pill ${c.severity === "warning" ? "adm-pill-warn" : c.severity === "info" ? "adm-pill-muted" : "adm-pill-err"}`}>
                                  {c.layer}
                                </span>
                                <code style={{ fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.code}</code>
                              </div>
                              <strong style={{ fontVariantNumeric: "tabular-nums" }}>{format_number(c.count)}</strong>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>

                  {/* Row 4: Connected Mailboxes Health Map (7 cols) + Recent Audit Activity (5 cols) */}
                  <section className="adm-grid-12">
                    <div className="adm-card adm-col-7">
                      <div className="adm-card-head">
                        <div>
                          <h2 className="adm-card-title">
                            <Mail size={16} /> Connected Mailboxes Health ({(overview.mailboxes || []).length})
                          </h2>
                          <p className="adm-card-sub">Live Gmail OAuth status, last sync timestamp, and Pub/Sub watch expiry</p>
                        </div>
                      </div>
                      {(overview.mailboxes || []).length === 0 ? (
                        <p style={{ color: "var(--muted)", fontSize: 13 }}>No Gmail accounts connected yet.</p>
                      ) : (
                        <div className="adm-table-wrap">
                          <table className="adm-table">
                            <thead>
                              <tr>
                                <th>Mailbox</th>
                                <th>Owner</th>
                                <th>Status</th>
                                <th>Last Sync</th>
                                <th>Watch Expiry</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(overview.mailboxes || []).map((mb) => {
                                const healthy = ["connected", "active"].includes(String(mb.connection_status || "").toLowerCase());
                                return (
                                  <tr key={mb.id}>
                                    <td>
                                      <strong style={{ display: "block" }}>{mb.email_address}</strong>
                                      {mb.last_error_code && (
                                        <span style={{ fontSize: 11, color: "#b83b31" }}>Last err: {mb.last_error_code}</span>
                                      )}
                                    </td>
                                    <td style={{ color: "var(--muted)", fontSize: 12 }}>{mb.user_email}</td>
                                    <td>
                                      <span className={`adm-pill ${healthy ? "adm-pill-ok" : "adm-pill-warn"}`}>
                                        {mb.connection_status}
                                      </span>
                                    </td>
                                    <td style={{ fontSize: 12, color: "var(--muted)" }}>{format_relative_time(mb.last_successful_sync_at)}</td>
                                    <td style={{ fontSize: 12, color: "var(--muted)" }}>{format_relative_time(mb.watch_expiration)}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    <div className="adm-card adm-col-5">
                      <div className="adm-card-head">
                        <div>
                          <h2 className="adm-card-title">
                            <FileClock size={16} /> Recent Audit Trail
                          </h2>
                          <p className="adm-card-sub">Latest admin logins &amp; moderation events</p>
                        </div>
                        <button type="button" className="adm-btn-secondary" onClick={() => setTab("visitors_logs")}>
                          All Logs
                        </button>
                      </div>
                      {overview.audit_logs.length === 0 ? (
                        <p style={{ color: "var(--muted)", fontSize: 13 }}>No audit events recorded yet.</p>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                          {overview.audit_logs.slice(0, 6).map((log) => (
                            <div
                              key={log.id}
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "flex-start",
                                gap: 10,
                                paddingBottom: 10,
                                borderBottom: "1px solid var(--line-subtle)",
                              }}
                            >
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 12, fontWeight: 650, color: "var(--ink)" }}>{log.action}</div>
                                <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>
                                  {log.actor_email || "system"} · <span style={{ textTransform: "uppercase" }}>{log.actor_role}</span> → {log.target_type}
                                </div>
                              </div>
                              <span style={{ fontSize: 11, color: "var(--muted)", whiteSpace: "nowrap" }}>
                                {format_relative_time(log.created_at)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>

                  {/* Row 4: Mini App "Notify Me" Demand Votes */}
                  <section className="adm-grid-12">
                    <div className="adm-card adm-col-12">
                      <div className="adm-card-head">
                        <div>
                          <h2 className="adm-card-title">
                            <Sparkles size={16} /> Mini App Demand (&ldquo;Notify Me&rdquo; Votes)
                          </h2>
                          <p className="adm-card-sub">
                            Live user interest from the client Mini Apps hub — prioritize what to build first
                          </p>
                        </div>
                        <span className="adm-pill adm-pill-lime">
                          {overview.mini_app_voters ?? 0} {(overview.mini_app_voters ?? 0) === 1 ? "voter" : "voters"}
                        </span>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
                        {(overview.mini_app_votes || []).map((item, idx) => (
                          <div
                            key={item.id}
                            style={{
                              padding: "12px 14px",
                              borderRadius: 12,
                              border: "1px solid var(--line-subtle)",
                              background: "var(--surface-muted)",
                              display: "flex",
                              flexDirection: "column",
                              gap: 8,
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                              <span style={{ fontSize: 13, fontWeight: 650, color: "var(--ink)" }}>
                                {idx === 0 && item.votes > 0 ? `#1 · ${item.label}` : item.label}
                              </span>
                              <span className={`adm-pill ${item.votes > 0 ? "adm-pill-ok" : "adm-pill-muted"}`}>
                                {item.votes} {item.votes === 1 ? "vote" : "votes"}
                              </span>
                            </div>
                            <div style={{ height: 6, borderRadius: 999, background: "var(--line)", overflow: "hidden" }}>
                              <div
                                style={{
                                  height: "100%",
                                  width: `${item.pct}%`,
                                  background: idx === 0 && item.votes > 0 ? "#506b38" : "#97b275",
                                  borderRadius: 999,
                                  transition: "width 0.3s ease",
                                }}
                              />
                            </div>
                            <span style={{ fontSize: 11, color: "var(--muted)" }}>
                              {item.pct}% share of all votes
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </section>
                </>
              )}

              {/* ══════ TAB 1B: INTERNAL EXPENSES & PROFIT CALCULATOR ══════ */}
              {tab === "expenses" && overview && (() => {
                const exp = overview.expenses;
                const unitCostPerEmail = profitSim.aiCostPerEmailInr + profitSim.waCostPerAlertInr;
                const expectedEmailsPerUser = Math.round((profitSim.emailLimitPerUser * profitSim.avgUtilizationPct) / 100);
                const grossRevenue = profitSim.monthlyPriceInr * profitSim.payingUsers;
                const gatewayFees = (grossRevenue * profitSim.gatewayFeePct) / 100;
                const expectedVariableCost = expectedEmailsPerUser * unitCostPerEmail * profitSim.payingUsers;
                const worstCaseVariableCost = profitSim.emailLimitPerUser * unitCostPerEmail * profitSim.payingUsers;
                const expectedNetProfit = grossRevenue - gatewayFees - expectedVariableCost - profitSim.fixedInfraInr;
                const expectedMarginPct = grossRevenue > 0 ? (expectedNetProfit / grossRevenue) * 100 : 0;
                const worstCaseNetProfit = grossRevenue - gatewayFees - worstCaseVariableCost - profitSim.fixedInfraInr;
                const worstCaseMarginPct = grossRevenue > 0 ? (worstCaseNetProfit / grossRevenue) * 100 : 0;
                const contributionPerUser =
                  profitSim.monthlyPriceInr * (1 - profitSim.gatewayFeePct / 100) - expectedEmailsPerUser * unitCostPerEmail;
                const breakEvenUsers = contributionPerUser > 0 ? Math.ceil(profitSim.fixedInfraInr / contributionPerUser) : null;

                return (
                  <>
                    <div className="adm-page-head">
                      <div>
                        <h1 className="adm-page-title">Operating Expenses &amp; Profit Calculator</h1>
                        <p className="adm-page-sub">
                          Track real AI provider spend, WhatsApp Cloud API delivery costs, per-user utilization, and model future subscription margins.
                        </p>
                      </div>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {(
                          [
                            ["today", "Today"],
                            ["7d", "7D"],
                            ["30d", "30D"],
                            ["month", "This Month"],
                            ["year", "This Year"],
                            ["all", "All Time"],
                          ] as Array<[ExpenseRange, string]>
                        ).map(([rKey, rLabel]) => (
                          <button
                            key={rKey}
                            type="button"
                            onClick={() => {
                              setExpenseRange(rKey);
                              void loadAll(true, rKey);
                            }}
                            className={expenseRange === rKey ? "adm-btn-primary" : "adm-btn-secondary"}
                          >
                            {rLabel}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 4 Real Expense KPI Cards */}
                    <section
                      style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}
                      aria-label="Operating expense metrics"
                    >
                      <div className="adm-kpi">
                        <div className="adm-kpi-top">
                          <span className="adm-kpi-label">TOTAL VARIABLE COST ({expenseRange.toUpperCase()})</span>
                          <span className="adm-kpi-icon" style={{ background: "var(--tint-rose-bg)", color: "var(--tint-rose-icon)" }}>
                            <IndianRupee size={15} />
                          </span>
                        </div>
                        <div className="adm-kpi-val">₹{(exp?.total_variable_cost_inr ?? 0).toFixed(2)}</div>
                        <div className="adm-kpi-meta">
                          <span>AI + WhatsApp Cloud API</span>
                          <span>Real DB tally</span>
                        </div>
                      </div>

                      <div className="adm-kpi">
                        <div className="adm-kpi-top">
                          <span className="adm-kpi-label">AI PROVIDER SPEND</span>
                          <span className="adm-kpi-icon" style={{ background: "var(--tint-mauve-bg)", color: "var(--tint-mauve-icon)" }}>
                            <Cpu size={15} />
                          </span>
                        </div>
                        <div className="adm-kpi-val">₹{(exp?.ai_cost_inr ?? 0).toFixed(2)}</div>
                        <div className="adm-kpi-meta">
                          <span>${(exp?.ai_cost_usd ?? 0).toFixed(4)} · {format_number(exp?.ai_calls)} calls</span>
                          <span>{format_compact_tokens((exp?.input_tokens || 0) + (exp?.output_tokens || 0))} tok</span>
                        </div>
                      </div>

                      <div className="adm-kpi">
                        <div className="adm-kpi-top">
                          <span className="adm-kpi-label">WHATSAPP DELIVERY SPEND</span>
                          <span className="adm-kpi-icon" style={{ background: "var(--tint-berry-bg)", color: "var(--tint-berry-icon)" }}>
                            <MessageSquare size={15} />
                          </span>
                        </div>
                        <div className="adm-kpi-val">₹{(exp?.whatsapp_cost_inr ?? 0).toFixed(2)}</div>
                        <div className="adm-kpi-meta">
                          <span>{format_number(exp?.whatsapp_delivered)} billable alerts</span>
                          <span>₹{exp?.whatsapp_rate_inr ?? 0.136}/msg</span>
                        </div>
                      </div>

                      <div className="adm-kpi">
                        <div className="adm-kpi-top">
                          <span className="adm-kpi-label">TRUE COST / PROCESSED EMAIL</span>
                          <span className="adm-kpi-icon" style={{ background: "var(--tint-peach-bg)", color: "var(--tint-peach-icon)" }}>
                            <Calculator size={15} />
                          </span>
                        </div>
                        <div className="adm-kpi-val">₹{(exp?.cost_per_email_inr ?? 0).toFixed(3)}</div>
                        <div className="adm-kpi-meta">
                          <span>Avg variable unit cost</span>
                          <span>INR @ ₹{exp?.usd_to_inr ?? 87}/$</span>
                        </div>
                      </div>
                    </section>

                    {/* Daily Expense Chart (7 cols) + Per-User Utilization & Real Cost Table (5 cols -> full width below) */}
                    <section className="adm-grid-12">
                      <div className="adm-card adm-col-6">
                        <div className="adm-card-head">
                          <div>
                            <h2 className="adm-card-title">
                              <Activity size={16} /> 14-Day Daily Expense Trend (₹ INR)
                            </h2>
                            <p className="adm-card-sub">Daily AI token spend vs. WhatsApp delivery cost incurred by Strike</p>
                          </div>
                        </div>
                        <div style={{ width: "100%", height: 250 }}>
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={overview.analytics?.daily_activity || []} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} vertical={false} />
                              <XAxis dataKey="label" tick={{ fill: chartAxisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                              <YAxis tick={{ fill: chartAxisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                              <Tooltip contentStyle={tooltipStyle} />
                              <Bar dataKey="wa_cost_inr" name="WhatsApp Cost (₹)" stackId="cost" fill="#506b38" radius={[0, 0, 0, 0]} barSize={20} />
                              <Bar dataKey="ai_cost_inr" name="AI Token Cost (₹)" stackId="cost" fill="#97b275" radius={[6, 6, 0, 0]} barSize={20} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </div>

                      {/* Interactive Profit & Pricing Simulator (6 cols) */}
                      <div className="adm-card adm-col-6" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                        <div className="adm-card-head" style={{ marginBottom: 0 }}>
                          <div>
                            <h2 className="adm-card-title">
                              <Calculator size={16} /> Subscription Profit &amp; Margin Simulator
                            </h2>
                            <p className="adm-card-sub">Model monthly pricing, utilization, and break-even before launching Razorpay</p>
                          </div>
                          <span className={`adm-pill ${expectedNetProfit >= 0 ? "adm-pill-ok" : "adm-pill-err"}`}>
                            {expectedMarginPct.toFixed(1)}% Net Margin
                          </span>
                        </div>

                        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
                          <div className="adm-field">
                            <label className="adm-label">Monthly Price (₹)</label>
                            <input
                              type="number"
                              min={49}
                              className="adm-input"
                              value={profitSim.monthlyPriceInr}
                              onChange={(e) => setProfitSim((p) => ({ ...p, monthlyPriceInr: Math.max(0, Number(e.target.value) || 0) }))}
                            />
                          </div>
                          <div className="adm-field">
                            <label className="adm-label">Monthly Email Limit</label>
                            <input
                              type="number"
                              min={50}
                              className="adm-input"
                              value={profitSim.emailLimitPerUser}
                              onChange={(e) => setProfitSim((p) => ({ ...p, emailLimitPerUser: Math.max(1, Number(e.target.value) || 1) }))}
                            />
                          </div>
                          <div className="adm-field">
                            <label className="adm-label">Paying Users</label>
                            <input
                              type="number"
                              min={1}
                              className="adm-input"
                              value={profitSim.payingUsers}
                              onChange={(e) => setProfitSim((p) => ({ ...p, payingUsers: Math.max(1, Number(e.target.value) || 1) }))}
                            />
                          </div>
                          <div className="adm-field">
                            <label className="adm-label">Avg Utilization ({profitSim.avgUtilizationPct}%)</label>
                            <input
                              type="range"
                              min={10}
                              max={100}
                              value={profitSim.avgUtilizationPct}
                              onChange={(e) => setProfitSim((p) => ({ ...p, avgUtilizationPct: Number(e.target.value) }))}
                              style={{ accentColor: "var(--brand-plum)", marginTop: 8 }}
                            />
                          </div>
                          <div className="adm-field">
                            <label className="adm-label">Fixed Infra (₹ / mo)</label>
                            <input
                              type="number"
                              min={0}
                              className="adm-input"
                              value={profitSim.fixedInfraInr}
                              onChange={(e) => setProfitSim((p) => ({ ...p, fixedInfraInr: Math.max(0, Number(e.target.value) || 0) }))}
                            />
                          </div>
                          <div className="adm-field">
                            <label className="adm-label">AI + WA Cost / Email (₹)</label>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                              <input
                                type="number"
                                step="0.01"
                                min={0}
                                className="adm-input"
                                title="AI cost per email in INR (Claude Haiku ~₹0.22)"
                                value={profitSim.aiCostPerEmailInr}
                                onChange={(e) => setProfitSim((p) => ({ ...p, aiCostPerEmailInr: Math.max(0, Number(e.target.value) || 0) }))}
                              />
                              <input
                                type="number"
                                step="0.005"
                                min={0}
                                className="adm-input"
                                title="WhatsApp cost per alert in INR (~₹0.136 incl. GST)"
                                value={profitSim.waCostPerAlertInr}
                                onChange={(e) => setProfitSim((p) => ({ ...p, waCostPerAlertInr: Math.max(0, Number(e.target.value) || 0) }))}
                              />
                            </div>
                          </div>
                        </div>

                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                            gap: 10,
                            padding: 12,
                            borderRadius: 10,
                            background: "var(--surface-muted)",
                            border: "1px solid var(--line)",
                            fontSize: 12,
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          <div>
                            <div style={{ color: "var(--muted)" }}>Monthly Revenue</div>
                            <strong style={{ fontSize: 15 }}>₹{format_number(Math.round(grossRevenue))}</strong>
                          </div>
                          <div>
                            <div style={{ color: "var(--muted)" }}>Expected Variable Cost</div>
                            <strong style={{ fontSize: 15 }}>₹{format_number(Math.round(expectedVariableCost))}</strong>
                          </div>
                          <div>
                            <div style={{ color: "var(--muted)" }}>Expected Net Profit</div>
                            <strong style={{ fontSize: 15, color: expectedNetProfit >= 0 ? "var(--success)" : "#b83b31" }}>
                              ₹{format_number(Math.round(expectedNetProfit))} ({expectedMarginPct.toFixed(1)}%)
                            </strong>
                          </div>
                          <div>
                            <div style={{ color: "var(--muted)" }}>Worst-Case (100% Used)</div>
                            <strong style={{ fontSize: 15, color: worstCaseNetProfit >= 0 ? "var(--ink)" : "#b83b31" }}>
                              ₹{format_number(Math.round(worstCaseNetProfit))} ({worstCaseMarginPct.toFixed(1)}%)
                            </strong>
                          </div>
                          <div style={{ gridColumn: "span 2", paddingTop: 6, borderTop: "1px solid var(--line-subtle)", color: "var(--muted)" }}>
                            Unit cost: <strong>₹{unitCostPerEmail.toFixed(3)}/email</strong> · Gateway fees ({profitSim.gatewayFeePct}%):{" "}
                            <strong>₹{Math.round(gatewayFees)}</strong> · Break-even:{" "}
                            <strong>{breakEvenUsers ? `${breakEvenUsers} paying users` : "Unprofitable at this price"}</strong>
                          </div>
                        </div>
                      </div>
                    </section>

                    {/* Per-User Utilization & Real Cost Ledger */}
                    <div className="adm-card">
                      <div className="adm-card-head">
                        <div>
                          <h2 className="adm-card-title">
                            <Users size={16} /> Per-User Allowance Utilization &amp; Real Cost Incurred ({expenseRange.toUpperCase()})
                          </h2>
                          <p className="adm-card-sub">
                            See how much of each user&apos;s email allowance is consumed alongside the exact AI + WhatsApp expense incurred to Strike.
                          </p>
                        </div>
                      </div>
                      <div className="adm-table-wrap">
                        <table className="adm-table">
                          <thead>
                            <tr>
                              <th>User</th>
                              <th>Plan</th>
                              <th style={{ minWidth: 180 }}>Email Allowance Used</th>
                              <th>AI Calls &amp; Spend</th>
                              <th>WhatsApp Alerts &amp; Spend</th>
                              <th>Total Cost to Us</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(exp?.per_user_costs || []).map((row) => (
                              <tr key={row.user_id}>
                                <td>
                                  <strong style={{ display: "block" }}>{row.full_name || "—"}</strong>
                                  <span style={{ fontSize: 12, color: "var(--muted)" }}>{row.email}</span>
                                </td>
                                <td>
                                  <span className="adm-pill adm-pill-lime">{row.plan_code}</span>
                                </td>
                                <td>
                                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                                    <strong>{row.emails_used} / {row.email_limit}</strong>
                                    <span style={{ color: "var(--muted)" }}>{row.utilization_pct}%</span>
                                  </div>
                                  <div className="adm-bar-track">
                                    <div className="adm-bar-fill" style={{ width: `${row.utilization_pct}%` }} />
                                  </div>
                                </td>
                                <td>
                                  <div><strong>₹{row.ai_cost_inr.toFixed(2)}</strong></div>
                                  <div style={{ fontSize: 11, color: "var(--muted)" }}>
                                    {format_number(row.ai_calls)} calls · {format_compact_tokens(row.input_tokens + row.output_tokens)} tok
                                  </div>
                                </td>
                                <td>
                                  <div><strong>₹{row.whatsapp_cost_inr.toFixed(2)}</strong></div>
                                  <div style={{ fontSize: 11, color: "var(--muted)" }}>
                                    {format_number(row.whatsapp_delivered)} delivered
                                  </div>
                                </td>
                                <td>
                                  <strong style={{ fontSize: 14 }}>₹{row.total_cost_inr.toFixed(2)}</strong>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                );
              })()}

              {/* ══════ TAB 2: USERS & QUOTAS ══════ */}
              {tab === "users" && (
                <>
                  <div className="adm-page-head">
                    <div>
                      <h1 className="adm-page-title">Users &amp; Quota Management</h1>
                      <p className="adm-page-sub">
                        Inspect every client&apos;s synced emails, connected mailboxes, AI credit balance, WhatsApp alerts, and account status.
                      </p>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                      <div style={{ position: "relative" }}>
                        <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
                        <input
                          className="adm-input"
                          value={userSearch}
                          onChange={(e) => setUserSearch(e.target.value)}
                          placeholder="Search name, email, role…"
                          style={{ paddingLeft: 32, width: 240 }}
                        />
                      </div>
                      {(["all", "active", "suspended"] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setUserStatusFilter(st)}
                          className={userStatusFilter === st ? "adm-btn-primary" : "adm-btn-secondary"}
                          style={{ textTransform: "capitalize" }}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="adm-card">
                    <div className="adm-table-wrap">
                      <table className="adm-table">
                        <thead>
                          <tr>
                            <th>User</th>
                            <th>Role &amp; Status</th>
                            <th>Activity Map</th>
                            <th style={{ minWidth: 165 }}>AI Credits</th>
                            <th style={{ minWidth: 165 }}>WhatsApp Alerts</th>
                            <th>Last Login</th>
                            <th>Controls</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredUsers.map((u) => {
                            const aiUsed = u.subscription?.ai_credits_used ?? 0;
                            const aiTotal = u.subscription?.ai_credits_allocated ?? 0;
                            const aiPct = aiTotal > 0 ? Math.min(100, Math.round((aiUsed / aiTotal) * 100)) : 0;
                            const waUsed = u.subscription?.whatsapp_alerts_used ?? 0;
                            const waTotal = u.subscription?.whatsapp_alerts_allocated ?? 0;
                            const waPct = waTotal > 0 ? Math.min(100, Math.round((waUsed / waTotal) * 100)) : 0;
                            return (
                              <tr key={u.user_id}>
                                <td>
                                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                    <span className="adm-user-avatar" style={{ width: 32, height: 32 }}>
                                      {get_initials(u.full_name, u.email)}
                                    </span>
                                    <div>
                                      <strong style={{ display: "block" }}>{u.full_name || "—"}</strong>
                                      <span style={{ fontSize: 12, color: "var(--muted)" }}>{u.email}</span>
                                    </div>
                                  </div>
                                </td>
                                <td>
                                  <div style={{ display: "flex", flexDirection: "column", gap: 5, alignItems: "flex-start" }}>
                                    <span className={`adm-pill ${u.role === "super_admin" ? "adm-pill-lime" : u.role === "admin" ? "adm-pill-ok" : "adm-pill-muted"}`}>
                                      {u.role}
                                    </span>
                                    <span className={`adm-pill ${u.status === "active" ? "adm-pill-ok" : "adm-pill-err"}`}>
                                      {u.status}
                                    </span>
                                  </div>
                                </td>
                                <td>
                                  <div style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 2 }}>
                                    <span>
                                      <strong>{format_number(u.metrics?.email_count)}</strong> emails ·{" "}
                                      <strong>{u.metrics?.mailbox_count ?? 0}</strong> mailboxes
                                    </span>
                                    <span style={{ color: "var(--muted)" }}>
                                      {format_number(u.metrics?.delivery_count)} alerts · {format_number(u.metrics?.error_count)} errors
                                    </span>
                                  </div>
                                </td>
                                <td>
                                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                                    <strong>{aiUsed}</strong>
                                    <span style={{ color: "var(--muted)" }}>/ {aiTotal}</span>
                                  </div>
                                  <div className="adm-bar-track">
                                    <div className="adm-bar-fill" style={{ width: `${aiPct}%` }} />
                                  </div>
                                </td>
                                <td>
                                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                                    <strong>{waUsed}</strong>
                                    <span style={{ color: "var(--muted)" }}>/ {waTotal}</span>
                                  </div>
                                  <div className="adm-bar-track">
                                    <div className="adm-bar-fill" style={{ width: `${waPct}%`, background: "var(--info)" }} />
                                  </div>
                                </td>
                                <td style={{ fontSize: 12, color: "var(--muted)" }}>
                                  <div>{format_relative_time(u.last_login_at)}</div>
                                  {u.subscription?.expires_at && (
                                    <div style={{ fontSize: 11 }}>
                                      Trial ends {format_relative_time(u.subscription.expires_at)}
                                    </div>
                                  )}
                                </td>
                                <td>
                                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                    <button
                                      type="button"
                                      className="adm-btn-secondary"
                                      onClick={() =>
                                        askConfirm(
                                          "Grant +50 AI Credits?",
                                          `Add 50 bonus Smart Summary credits to ${u.email}?`,
                                          async () => {
                                            const r = await fetch("/api/admin/users", {
                                              method: "PATCH",
                                              headers: { "Content-Type": "application/json" },
                                              body: JSON.stringify({ user_id: u.user_id, bonus_ai_credits: 50 }),
                                            });
                                            showNotice(
                                              r.ok ? `Granted +50 AI credits to ${u.email}.` : "Failed to update credits.",
                                              r.ok ? "success" : "error",
                                            );
                                          },
                                        )
                                      }
                                    >
                                      +50 AI
                                    </button>
                                    <button
                                      type="button"
                                      className="adm-btn-secondary"
                                      onClick={() =>
                                        askConfirm(
                                          "Extend trial by 7 days?",
                                          `Extend active trial window for ${u.email} by 7 days?`,
                                          async () => {
                                            const r = await fetch("/api/admin/users", {
                                              method: "PATCH",
                                              headers: { "Content-Type": "application/json" },
                                              body: JSON.stringify({ user_id: u.user_id, extend_days: 7 }),
                                            });
                                            showNotice(
                                              r.ok ? `Extended trial for ${u.email} by 7 days.` : "Failed to extend trial.",
                                              r.ok ? "success" : "error",
                                            );
                                          },
                                        )
                                      }
                                    >
                                      +7d Trial
                                    </button>
                                    {u.role !== "super_admin" && (
                                      <button
                                        type="button"
                                        className={u.status === "active" ? "adm-btn-danger" : "adm-btn-secondary"}
                                        onClick={() =>
                                          askConfirm(
                                            u.status === "active" ? "Suspend user?" : "Reactivate user?",
                                            `Change account status for ${u.email}?`,
                                            async () => {
                                              const r = await fetch("/api/admin/users", {
                                                method: "PATCH",
                                                headers: { "Content-Type": "application/json" },
                                                body: JSON.stringify({
                                                  user_id: u.user_id,
                                                  status: u.status === "active" ? "suspended" : "active",
                                                }),
                                              });
                                              showNotice(
                                                r.ok ? `Updated account status for ${u.email}.` : "Failed to update status.",
                                                r.ok ? "success" : "error",
                                              );
                                            },
                                            u.status === "active",
                                          )
                                        }
                                      >
                                        {u.status === "active" ? "Suspend" : "Activate"}
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                          {filteredUsers.length === 0 && (
                            <tr>
                              <td colSpan={7} style={{ textAlign: "center", padding: 28, color: "var(--muted)" }}>
                                No users match your filter.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}

              {/* ══════ TAB 3: SUPER ADMIN ACCESS MANAGEMENT ══════ */}
              {tab === "admins" && isSuperAdmin && (
                <>
                  <div className="adm-page-head">
                    <div>
                      <h1 className="adm-page-title">Admin Access &amp; RBAC</h1>
                      <p className="adm-page-sub">
                        Super Admin exclusive control over administrator accounts. Every admin must pass 2FA Email OTP to enter.
                      </p>
                    </div>
                  </div>

                  <section className="adm-grid-12">
                    <div className="adm-card adm-col-5" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                      <div>
                        <h2 className="adm-card-title">
                          <UserCog size={16} /> Promote Registered User
                        </h2>
                        <p className="adm-card-sub">Grant Admin privileges to an existing Strike account.</p>
                      </div>
                      <div className="adm-field">
                        <label className="adm-label" htmlFor="promote-admin-email">
                          Registered User Email
                        </label>
                        <input
                          id="promote-admin-email"
                          type="email"
                          className="adm-input"
                          value={newAdminEmail}
                          onChange={(e) => setNewAdminEmail(e.target.value)}
                          placeholder="teammate@company.com"
                        />
                        <span className="adm-hint">The user must have already signed up for a Strike account.</span>
                      </div>
                      <button
                        type="button"
                        className="adm-btn-primary"
                        disabled={!newAdminEmail.trim()}
                        onClick={() => {
                          if (!newAdminEmail.trim()) return;
                          askConfirm(
                            "Promote user to Admin?",
                            `Grant Admin access (with mandatory 2FA Email OTP) to ${newAdminEmail.trim()}?`,
                            async () => {
                              const res = await fetch("/api/admin/admins", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ email: newAdminEmail.trim(), action: "promote" }),
                              });
                              const d = (await res.json()) as { error?: string };
                              showNotice(
                                res.ok ? `Promoted ${newAdminEmail.trim()} to Admin.` : d.error || "Could not promote user.",
                                res.ok ? "success" : "error",
                              );
                              if (res.ok) setNewAdminEmail("");
                            },
                          );
                        }}
                      >
                        <ShieldCheck size={15} /> Grant Admin Access
                      </button>

                      <div
                        style={{
                          marginTop: 6,
                          padding: 14,
                          borderRadius: 10,
                          background: "var(--surface-muted)",
                          fontSize: 12,
                          color: "var(--muted)",
                          lineHeight: 1.55,
                        }}
                      >
                        <strong style={{ color: "var(--ink)", display: "block", marginBottom: 4 }}>RBAC Guardrails</strong>
                        Regular Admins can manage users, error logs, notices, and plans, but can never create/remove Admins, modify a Super Admin, or toggle global Maintenance Mode.
                      </div>
                    </div>

                    <div className="adm-card adm-col-7">
                      <div className="adm-card-head">
                        <div>
                          <h2 className="adm-card-title">Active Administrators ({admins.length})</h2>
                          <p className="adm-card-sub">Current elevated accounts with console permissions</p>
                        </div>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                        {admins.map((a) => (
                          <div
                            key={a.user_id}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 12,
                              flexWrap: "wrap",
                              padding: "14px 16px",
                              borderRadius: 12,
                              border: "1px solid var(--line)",
                              background: "var(--surface-muted)",
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                              <span className="adm-user-avatar">{get_initials(a.full_name, a.email)}</span>
                              <div>
                                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                  <strong>{a.email}</strong>
                                  <span className={`adm-pill ${a.role === "super_admin" ? "adm-pill-lime" : "adm-pill-ok"}`}>
                                    {a.role}
                                  </span>
                                  <span className={`adm-pill ${a.status === "active" ? "adm-pill-ok" : "adm-pill-err"}`}>
                                    {a.status}
                                  </span>
                                </div>
                                <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 3 }}>
                                  Last login: {a.last_login_at ? new Date(a.last_login_at).toLocaleString() : "Never"}
                                </div>
                              </div>
                            </div>
                            {a.role !== "super_admin" && (
                              <div style={{ display: "flex", gap: 8 }}>
                                <button
                                  type="button"
                                  className="adm-btn-danger"
                                  onClick={() =>
                                    askConfirm(
                                      "Revoke Admin access?",
                                      `Demote ${a.email} back to a regular user and immediately revoke their 2FA sessions?`,
                                      async () => {
                                        await fetch("/api/admin/admins", {
                                          method: "POST",
                                          headers: { "Content-Type": "application/json" },
                                          body: JSON.stringify({ email: a.email, action: "demote" }),
                                        });
                                        showNotice(`Removed admin access for ${a.email}.`);
                                      },
                                      true,
                                    )
                                  }
                                >
                                  Revoke Admin
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </section>
                </>
              )}

              {/* ══════ TAB 4: PER-CLIENT DUAL-VIEW ERROR LOGS ══════ */}
              {tab === "error_logs" && (
                <>
                  <div className="adm-page-head">
                    <div>
                      <h1 className="adm-page-title">Client Error Logs Inspector</h1>
                      <p className="adm-page-sub">
                        Filter real runtime events by client, severity, and pipeline layer with both Plain-English and Technical views.
                      </p>
                    </div>
                    <button type="button" className="adm-btn-secondary" onClick={() => void loadErrorLogs()}>
                      <RefreshCw size={13} /> Reload Logs
                    </button>
                  </div>

                  {/* Filter Toolbar */}
                  <div className="adm-card" style={{ padding: 14 }}>
                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                      <div style={{ position: "relative", flex: "1 1 220px" }}>
                        <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
                        <input
                          className="adm-input"
                          value={errorSearch}
                          onChange={(e) => setErrorSearch(e.target.value)}
                          placeholder="Search error code, message, email…"
                          style={{ paddingLeft: 32 }}
                        />
                      </div>
                      <select
                        className="adm-select"
                        style={{ width: "auto", minWidth: 190 }}
                        value={selectedClientId}
                        onChange={(e) => setSelectedClientId(e.target.value)}
                      >
                        <option value="">All Clients</option>
                        {users.map((u) => (
                          <option key={u.user_id} value={u.user_id}>
                            {u.email}
                          </option>
                        ))}
                      </select>
                      <select
                        className="adm-select"
                        style={{ width: "auto", minWidth: 140 }}
                        value={selectedSeverity}
                        onChange={(e) => setSelectedSeverity(e.target.value)}
                      >
                        <option value="all">All Severities</option>
                        <option value="critical">Critical</option>
                        <option value="error">Error</option>
                        <option value="warning">Warning</option>
                        <option value="info">Info</option>
                      </select>
                      <select
                        className="adm-select"
                        style={{ width: "auto", minWidth: 140 }}
                        value={selectedLayer}
                        onChange={(e) => setSelectedLayer(e.target.value)}
                      >
                        <option value="all">All Layers</option>
                        {errorLayersAvailable.map((layer) => (
                          <option key={layer} value={layer}>
                            {layer}
                          </option>
                        ))}
                      </select>
                      <span className="adm-pill adm-pill-muted">{filteredErrorLogs.length} events</span>
                    </div>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {filteredErrorLogs.length === 0 ? (
                      <div className="adm-card" style={{ textAlign: "center", padding: 36, color: "var(--muted)" }}>
                        No real error logs match your current filters.
                      </div>
                    ) : (
                      filteredErrorLogs.map((log) => (
                        <div key={log.id} className="adm-card" style={{ padding: 16 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                              <span
                                className={`adm-pill ${
                                  log.severity === "warning"
                                    ? "adm-pill-warn"
                                    : log.severity === "info"
                                      ? "adm-pill-muted"
                                      : "adm-pill-err"
                                }`}
                              >
                                {log.severity.toUpperCase()}
                              </span>
                              <span className="adm-pill adm-pill-lime">{log.layer}</span>
                              <code style={{ fontSize: 12, fontWeight: 700 }}>{log.error_code}</code>
                              <span style={{ fontSize: 12, color: "var(--muted)" }}>· {log.user_email}</span>
                            </div>
                            <span style={{ fontSize: 12, color: "var(--muted)", display: "inline-flex", alignItems: "center", gap: 5 }}>
                              <Clock size={12} /> {new Date(log.occurred_at).toLocaleString()}
                            </span>
                          </div>
                          <p style={{ margin: "0 0 10px", fontSize: 13, lineHeight: 1.5, color: "var(--ink)" }}>
                            <strong>Plain Summary:</strong> {log.plain_summary}
                          </p>
                          <details style={{ fontSize: 12, color: "var(--muted)" }}>
                            <summary style={{ cursor: "pointer", fontWeight: 650, color: "var(--brand-plum)" }}>
                              Inspect Technical Details
                            </summary>
                            <pre
                              style={{
                                marginTop: 10,
                                padding: 12,
                                borderRadius: 10,
                                background: "var(--surface-muted)",
                                border: "1px solid var(--line)",
                                color: "var(--ink)",
                                overflowX: "auto",
                                fontSize: 11.5,
                                lineHeight: 1.5,
                              }}
                            >
                              {JSON.stringify({ message: log.error_message, details: log.technical_details }, null, 2)}
                            </pre>
                          </details>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}

              {/* ══════ TAB 5: NOTICES & CLIENT APP INBOX ══════ */}
              {tab === "notices" && (
                <>
                  <div className="adm-page-head">
                    <div>
                      <h1 className="adm-page-title">Notices &amp; Client App Inbox</h1>
                      <p className="adm-page-sub">
                        Publish global top-bar bulletin strips or send targeted notifications straight to client App Inboxes.
                      </p>
                    </div>
                  </div>

                  <section className="adm-grid-12">
                    {/* Top Bulletin Manager */}
                    <div className="adm-card adm-col-6" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                      <div>
                        <h2 className="adm-card-title">
                          <Megaphone size={16} /> Top Navbar Bulletin Strip
                        </h2>
                        <p className="adm-card-sub">Displayed across public and client pages when active.</p>
                      </div>

                      {/* Live Visual Preview */}
                      <div
                        style={{
                          padding: "9px 14px",
                          borderRadius: 10,
                          fontSize: 12,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          background:
                            noticeForm.level === "maintenance"
                              ? "#3a1f1d"
                              : noticeForm.level === "warning"
                                ? "#3b2f19"
                                : "#1e2821",
                          color: "#f2f6ec",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                          <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 6px", borderRadius: 4, background: "#d6f58a", color: "#1e2821", textTransform: "uppercase" }}>
                            Preview · {noticeForm.level}
                          </span>
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            <strong>{noticeForm.title || "Notice title"}:</strong> {noticeForm.message || "Your live strip message appears here."}
                          </span>
                        </div>
                      </div>

                      <div className="adm-field">
                        <label className="adm-label">Title</label>
                        <input
                          className="adm-input"
                          placeholder="e.g. Scheduled Maintenance"
                          value={noticeForm.title}
                          onChange={(e) => setNoticeForm({ ...noticeForm, title: e.target.value })}
                        />
                      </div>
                      <div className="adm-field">
                        <label className="adm-label">Message</label>
                        <textarea
                          className="adm-textarea"
                          rows={3}
                          placeholder="Plain-English notice shown in the thin top strip"
                          value={noticeForm.message}
                          onChange={(e) => setNoticeForm({ ...noticeForm, message: e.target.value })}
                        />
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                        <div className="adm-field">
                          <label className="adm-label">Severity Style</label>
                          <select
                            className="adm-select"
                            value={noticeForm.level}
                            onChange={(e) => setNoticeForm({ ...noticeForm, level: e.target.value as "info" | "warning" | "maintenance" })}
                          >
                            <option value="info">Info (Forest)</option>
                            <option value="warning">Warning (Amber)</option>
                            <option value="maintenance">Maintenance (Alert)</option>
                          </select>
                        </div>
                        <div className="adm-field">
                          <label className="adm-label">CTA Link (optional)</label>
                          <input
                            className="adm-input"
                            placeholder="/pricing"
                            value={noticeForm.cta_url}
                            onChange={(e) => setNoticeForm({ ...noticeForm, cta_url: e.target.value })}
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        className="adm-btn-primary"
                        disabled={!noticeForm.title.trim() || !noticeForm.message.trim()}
                        onClick={() =>
                          askConfirm(
                            "Publish top bulletin notice?",
                            `Show "${noticeForm.title}" at the top of the navbar for all visitors and users?`,
                            async () => {
                              const r = await fetch("/api/admin/notices", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                  title: noticeForm.title,
                                  message: noticeForm.message,
                                  level: noticeForm.level,
                                  cta_label: noticeForm.cta_label || null,
                                  cta_url: noticeForm.cta_url || null,
                                  is_active: true,
                                }),
                              });
                              showNotice(r.ok ? "Published top navbar bulletin notice." : "Failed to publish notice.", r.ok ? "success" : "error");
                              if (r.ok) setNoticeForm({ title: "", message: "", level: "info", cta_label: "", cta_url: "" });
                            },
                          )
                        }
                      >
                        <Megaphone size={14} /> Publish Bulletin Strip
                      </button>

                      {/* Existing Notices */}
                      <div style={{ marginTop: 8, paddingTop: 14, borderTop: "1px solid var(--line-subtle)", display: "flex", flexDirection: "column", gap: 8 }}>
                        <div className="adm-label">Existing Notices ({(overview?.notices || []).length})</div>
                        {(overview?.notices || []).length === 0 ? (
                          <span style={{ fontSize: 12, color: "var(--muted)" }}>No notices created yet.</span>
                        ) : (
                          (overview?.notices || []).map((n) => (
                            <div
                              key={n.id}
                              style={{
                                padding: "11px 12px",
                                borderRadius: 10,
                                border: "1px solid var(--line)",
                                background: "var(--surface-muted)",
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: 10,
                              }}
                            >
                              <div style={{ minWidth: 0 }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                  <strong style={{ fontSize: 13 }}>{n.title}</strong>
                                  <span className={`adm-pill ${n.is_active ? "adm-pill-ok" : "adm-pill-muted"}`}>
                                    {n.is_active ? "Active" : "Paused"}
                                  </span>
                                </div>
                                <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 3 }}>{n.message}</div>
                              </div>
                              <button
                                type="button"
                                className="adm-btn-secondary"
                                onClick={() =>
                                  askConfirm(n.is_active ? "Pause notice?" : "Activate notice?", `Toggle "${n.title}"?`, async () => {
                                    await fetch("/api/admin/notices", {
                                      method: "PATCH",
                                      headers: { "Content-Type": "application/json" },
                                      body: JSON.stringify({ id: n.id, is_active: !n.is_active }),
                                    });
                                    showNotice(`Updated notice "${n.title}".`);
                                  })
                                }
                              >
                                {n.is_active ? "Disable" : "Enable"}
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Client App Inbox Broadcaster */}
                    <div className="adm-card adm-col-6" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                      <div>
                        <h2 className="adm-card-title">
                          <Bell size={16} /> Send to Client App Inbox
                        </h2>
                        <p className="adm-card-sub">Deliver plain-English updates, reminders, or offers directly inside client dashboards.</p>
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                        <div className="adm-field">
                          <label className="adm-label">Target Audience</label>
                          <select
                            className="adm-select"
                            value={broadcastForm.audience}
                            onChange={(e) => setBroadcastForm({ ...broadcastForm, audience: e.target.value as "all_users" | "trial_users" | "single_user" })}
                          >
                            <option value="all_users">All Users ({users.length})</option>
                            <option value="trial_users">All 7-Day Trial Users</option>
                            <option value="single_user">Specific User</option>
                          </select>
                        </div>
                        <div className="adm-field">
                          <label className="adm-label">Notification Category</label>
                          <select
                            className="adm-select"
                            value={broadcastForm.type}
                            onChange={(e) => setBroadcastForm({ ...broadcastForm, type: e.target.value as "system" | "maintenance" | "plan" | "offer" })}
                          >
                            <option value="system">Product Update</option>
                            <option value="maintenance">Maintenance</option>
                            <option value="plan">Plan Reminder</option>
                            <option value="offer">Offer</option>
                          </select>
                        </div>
                      </div>

                      {broadcastForm.audience === "single_user" && (
                        <div className="adm-field">
                          <label className="adm-label">Select Recipient</label>
                          <select
                            className="adm-select"
                            value={broadcastForm.target_user_id}
                            onChange={(e) => setBroadcastForm({ ...broadcastForm, target_user_id: e.target.value })}
                          >
                            <option value="">Choose a client…</option>
                            {users.map((u) => (
                              <option key={u.user_id} value={u.user_id}>
                                {u.email}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div className="adm-field">
                        <label className="adm-label">Subject / Title</label>
                        <input
                          className="adm-input"
                          placeholder="e.g. Your 7-Day Trial Update"
                          value={broadcastForm.title}
                          onChange={(e) => setBroadcastForm({ ...broadcastForm, title: e.target.value })}
                        />
                      </div>

                      <div className="adm-field">
                        <label className="adm-label">Message Body</label>
                        <textarea
                          className="adm-textarea"
                          rows={5}
                          placeholder="Write a clear, friendly message for the client's App Inbox…"
                          value={broadcastForm.body}
                          onChange={(e) => setBroadcastForm({ ...broadcastForm, body: e.target.value })}
                        />
                      </div>

                      <button
                        type="button"
                        className="adm-btn-primary"
                        disabled={
                          !broadcastForm.title.trim() ||
                          !broadcastForm.body.trim() ||
                          (broadcastForm.audience === "single_user" && !broadcastForm.target_user_id)
                        }
                        onClick={() =>
                          askConfirm(
                            "Send App Inbox notification?",
                            `Deliver "${broadcastForm.title}" to ${broadcastForm.audience.replace("_", " ")}?`,
                            async () => {
                              const res = await fetch("/api/admin/notifications", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify(broadcastForm),
                              });
                              const d = (await res.json()) as { sent_count?: number; error?: string };
                              showNotice(
                                res.ok ? `Delivered notification to ${d.sent_count ?? 0} user(s).` : d.error || "Failed to send.",
                                res.ok ? "success" : "error",
                              );
                              if (res.ok) {
                                setBroadcastForm({ audience: "all_users", target_user_id: "", type: "system", title: "", body: "" });
                              }
                            },
                          )
                        }
                      >
                        <Send size={14} /> Deliver to App Inbox
                      </button>
                    </div>
                  </section>
                </>
              )}

              {/* ══════ TAB 6: TRIAL & PLAN LIMITS (FULL EDITABLE CONFIG) ══════ */}
              {tab === "plans" && overview && (
                <>
                  <div className="adm-page-head">
                    <div>
                      <h1 className="adm-page-title">Trial &amp; Plan Configurations</h1>
                      <p className="adm-page-sub">
                        Edit live quotas for the 7-Day Free Trial and upcoming tiers directly in PostgreSQL (`plan_configs`).
                      </p>
                    </div>
                  </div>

                  <section className="adm-grid-12">
                    {overview.plans.map((plan) => {
                      const draft = planDrafts[plan.code] || {
                        duration_days: plan.duration_days,
                        ai_credit_limit: plan.ai_credit_limit,
                        whatsapp_alert_limit: plan.whatsapp_alert_limit,
                        daily_ai_cap: plan.daily_ai_cap,
                        max_mailboxes: plan.max_mailboxes,
                      };
                      const isDirty =
                        draft.duration_days !== plan.duration_days ||
                        draft.ai_credit_limit !== plan.ai_credit_limit ||
                        draft.whatsapp_alert_limit !== plan.whatsapp_alert_limit ||
                        draft.daily_ai_cap !== plan.daily_ai_cap ||
                        draft.max_mailboxes !== plan.max_mailboxes;

                      return (
                        <div key={plan.code} className="adm-card adm-col-6" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                            <div>
                              <h2 className="adm-card-title">{plan.name}</h2>
                              <p className="adm-card-sub">
                                <code>{plan.code}</code> · {plan.price_display}
                              </p>
                            </div>
                            <span className={`adm-pill ${plan.is_active ? "adm-pill-ok" : "adm-pill-muted"}`}>
                              {plan.is_coming_soon ? "Coming Soon" : plan.is_active ? "Active Tier" : "Inactive"}
                            </span>
                          </div>

                          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
                            <div className="adm-field">
                              <label className="adm-label">Duration (Days)</label>
                              <input
                                type="number"
                                min={1}
                                max={365}
                                className="adm-input"
                                value={draft.duration_days}
                                onChange={(e) =>
                                  setPlanDrafts((prev) => ({
                                    ...prev,
                                    [plan.code]: { ...draft, duration_days: Math.max(1, Number(e.target.value) || 1) },
                                  }))
                                }
                              />
                            </div>
                            <div className="adm-field">
                              <label className="adm-label">Max Mailboxes</label>
                              <input
                                type="number"
                                min={1}
                                max={20}
                                className="adm-input"
                                value={draft.max_mailboxes}
                                onChange={(e) =>
                                  setPlanDrafts((prev) => ({
                                    ...prev,
                                    [plan.code]: { ...draft, max_mailboxes: Math.max(1, Number(e.target.value) || 1) },
                                  }))
                                }
                              />
                            </div>
                            <div className="adm-field">
                              <label className="adm-label">AI Credit Limit</label>
                              <input
                                type="number"
                                min={0}
                                max={100000}
                                className="adm-input"
                                value={draft.ai_credit_limit}
                                onChange={(e) =>
                                  setPlanDrafts((prev) => ({
                                    ...prev,
                                    [plan.code]: { ...draft, ai_credit_limit: Math.max(0, Number(e.target.value) || 0) },
                                  }))
                                }
                              />
                            </div>
                            <div className="adm-field">
                              <label className="adm-label">WhatsApp Alert Limit</label>
                              <input
                                type="number"
                                min={0}
                                max={100000}
                                className="adm-input"
                                value={draft.whatsapp_alert_limit}
                                onChange={(e) =>
                                  setPlanDrafts((prev) => ({
                                    ...prev,
                                    [plan.code]: { ...draft, whatsapp_alert_limit: Math.max(0, Number(e.target.value) || 0) },
                                  }))
                                }
                              />
                            </div>
                            <div className="adm-field" style={{ gridColumn: "span 2" }}>
                              <label className="adm-label">Daily AI Abuse Cap (credits / day)</label>
                              <input
                                type="number"
                                min={1}
                                max={5000}
                                className="adm-input"
                                value={draft.daily_ai_cap}
                                onChange={(e) =>
                                  setPlanDrafts((prev) => ({
                                    ...prev,
                                    [plan.code]: { ...draft, daily_ai_cap: Math.max(1, Number(e.target.value) || 1) },
                                  }))
                                }
                              />
                            </div>
                          </div>

                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, paddingTop: 6 }}>
                            <span style={{ fontSize: 11, color: isDirty ? "var(--warning)" : "var(--muted)" }}>
                              {isDirty ? "Unsaved changes" : `Updated ${format_relative_time(plan.updated_at)}`}
                            </span>
                            <button
                              type="button"
                              className="adm-btn-primary"
                              disabled={!isDirty}
                              onClick={() =>
                                askConfirm(
                                  `Save ${plan.name} limits?`,
                                  `Apply updated limits (${draft.duration_days}d, ${draft.ai_credit_limit} AI credits, ${draft.whatsapp_alert_limit} WhatsApp alerts, ${draft.daily_ai_cap}/day cap, ${draft.max_mailboxes} mailboxes)?`,
                                  async () => {
                                    const r = await fetch("/api/admin/plans", {
                                      method: "PATCH",
                                      headers: { "Content-Type": "application/json" },
                                      body: JSON.stringify({ code: plan.code, ...draft }),
                                    });
                                    showNotice(r.ok ? `Saved updated limits for ${plan.name}.` : "Failed to save plan limits.", r.ok ? "success" : "error");
                                  },
                                )
                              }
                            >
                              Save Plan Limits
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </section>
                </>
              )}

              {/* ══════ TAB 7: VISITORS, AUDIT LOGS & CHANGE LOGS ══════ */}
              {tab === "visitors_logs" && overview && (
                <>
                  <div className="adm-page-head">
                    <div>
                      <h1 className="adm-page-title">Visitors, Audit &amp; Release Logs</h1>
                      <p className="adm-page-sub">
                        Privacy-safe visitor telemetry, immutable security audit records, and public release notes.
                      </p>
                    </div>
                  </div>

                  {/* Row 1: Visitors Table (8 cols) + Device Breakdown Chart (4 cols) */}
                  <section className="adm-grid-12">
                    <div className="adm-card adm-col-8">
                      <div className="adm-card-head">
                        <div>
                          <h2 className="adm-card-title">
                            <Globe size={16} /> Recent Real Visitors ({format_number(overview.stats.total_visitors)} total ·{" "}
                            {format_number(overview.stats.visitors_24h)} last 24h)
                          </h2>
                          <p className="adm-card-sub">Hashed visitor IDs with path, device type, and timestamp</p>
                        </div>
                      </div>
                      {overview.recent_visitors.length === 0 ? (
                        <p style={{ color: "var(--muted)", fontSize: 13 }}>No visitor hits recorded in `site_visitors` yet.</p>
                      ) : (
                        <div className="adm-table-wrap">
                          <table className="adm-table">
                            <thead>
                              <tr>
                                <th>Page Path</th>
                                <th>Device</th>
                                <th>Referrer</th>
                                <th>Timestamp</th>
                              </tr>
                            </thead>
                            <tbody>
                              {overview.recent_visitors.slice(0, 15).map((v) => (
                                <tr key={v.id}>
                                  <td style={{ fontWeight: 600 }}>{v.path}</td>
                                  <td>
                                    <span className="adm-pill adm-pill-muted">{v.device_type}</span>
                                  </td>
                                  <td style={{ fontSize: 12, color: "var(--muted)", maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                    {v.referrer || "Direct"}
                                  </td>
                                  <td style={{ fontSize: 12, color: "var(--muted)", whiteSpace: "nowrap" }}>
                                    {new Date(v.visited_at).toLocaleString()}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    <div className="adm-card adm-col-4">
                      <div className="adm-card-head">
                        <div>
                          <h2 className="adm-card-title">Device Mix</h2>
                          <p className="adm-card-sub">Recent visitor distribution</p>
                        </div>
                      </div>
                      {(overview.analytics?.visitor_devices || []).length === 0 ? (
                        <p style={{ color: "var(--muted)", fontSize: 13 }}>Visits will chart automatically once traffic arrives.</p>
                      ) : (
                        <div style={{ width: "100%", height: 210 }}>
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={overview.analytics?.visitor_devices || []} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} vertical={false} />
                              <XAxis dataKey="device" tick={{ fill: chartAxisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                              <YAxis tick={{ fill: chartAxisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                              <Tooltip contentStyle={tooltipStyle} />
                              <Bar dataKey="count" name="Visits" fill="#506b38" radius={[6, 6, 0, 0]} barSize={28} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      )}
                    </div>
                  </section>

                  {/* Row 2: Immutable Audit Logs (6 cols) + Change Logs Publisher (6 cols) */}
                  <section className="adm-grid-12">
                    <div className="adm-card adm-col-6">
                      <div className="adm-card-head">
                        <div>
                          <h2 className="adm-card-title">
                            <FileClock size={16} /> Immutable Audit Logs ({filteredAuditLogs.length})
                          </h2>
                          <p className="adm-card-sub">Every admin login, moderation, and configuration change</p>
                        </div>
                        <input
                          className="adm-input"
                          value={auditSearch}
                          onChange={(e) => setAuditSearch(e.target.value)}
                          placeholder="Filter action or actor…"
                          style={{ width: 190 }}
                        />
                      </div>
                      {filteredAuditLogs.length === 0 ? (
                        <p style={{ color: "var(--muted)", fontSize: 13 }}>No matching audit logs.</p>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 420, overflowY: "auto" }}>
                          {filteredAuditLogs.map((log) => (
                            <div
                              key={log.id}
                              style={{
                                padding: "10px 12px",
                                borderRadius: 10,
                                border: "1px solid var(--line-subtle)",
                                background: "var(--surface-muted)",
                                display: "flex",
                                justifyContent: "space-between",
                                gap: 10,
                                flexWrap: "wrap",
                              }}
                            >
                              <div>
                                <strong style={{ fontSize: 12.5 }}>{log.action}</strong>
                                <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 2 }}>
                                  {log.actor_email || "system"} ({log.actor_role}) → {log.target_type}
                                </div>
                              </div>
                              <span style={{ fontSize: 11, color: "var(--muted)" }}>{new Date(log.created_at).toLocaleString()}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="adm-card adm-col-6" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                      <div>
                        <h2 className="adm-card-title">Release Change Logs</h2>
                        <p className="adm-card-sub">Publish versioned product updates for transparency</p>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "140px 1fr", gap: 10 }}>
                        <input
                          className="adm-input"
                          placeholder="v2.1.0"
                          value={changelogForm.version}
                          onChange={(e) => setChangelogForm({ ...changelogForm, version: e.target.value })}
                        />
                        <input
                          className="adm-input"
                          placeholder="Release headline"
                          value={changelogForm.title}
                          onChange={(e) => setChangelogForm({ ...changelogForm, title: e.target.value })}
                        />
                      </div>
                      <textarea
                        className="adm-textarea"
                        rows={3}
                        placeholder="Plain-English summary of what changed…"
                        value={changelogForm.public_notes}
                        onChange={(e) => setChangelogForm({ ...changelogForm, public_notes: e.target.value })}
                      />
                      <button
                        type="button"
                        className="adm-btn-primary"
                        style={{ alignSelf: "flex-start" }}
                        disabled={!changelogForm.version.trim() || !changelogForm.title.trim() || !changelogForm.public_notes.trim()}
                        onClick={() =>
                          askConfirm("Publish release note?", `Publish ${changelogForm.version} — ${changelogForm.title}?`, async () => {
                            const r = await fetch("/api/admin/settings", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify(changelogForm),
                            });
                            showNotice(r.ok ? `Published release ${changelogForm.version}.` : "Failed to publish release.", r.ok ? "success" : "error");
                            if (r.ok) setChangelogForm({ version: "", title: "", public_notes: "" });
                          })
                        }
                      >
                        Publish Release Note
                      </button>
                      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
                        {overview.change_logs.map((c) => (
                          <div key={c.id} style={{ padding: "11px 13px", borderRadius: 10, border: "1px solid var(--line)", background: "var(--surface-muted)" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                              <strong style={{ fontSize: 13 }}>
                                {c.version} — {c.title}
                              </strong>
                              <span style={{ fontSize: 11, color: "var(--muted)" }}>{new Date(c.published_at).toLocaleDateString()}</span>
                            </div>
                            <p style={{ margin: "5px 0 0", fontSize: 12.5, color: "var(--muted)", lineHeight: 1.5 }}>{c.public_notes}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </section>
                </>
              )}

              {/* ══════ TAB 8: COMPANY & SYSTEM SETTINGS ══════ */}
              {tab === "settings" && (
                <>
                  <div className="adm-page-head">
                    <div>
                      <h1 className="adm-page-title">Company &amp; System Settings</h1>
                      <p className="adm-page-sub">
                        Manage Strike&apos;s brand identity, legal links, integration status, and global maintenance controls.
                      </p>
                    </div>
                    {!isSuperAdmin && <span className="adm-pill adm-pill-warn">Read-only (Super Admin required to save)</span>}
                  </div>

                  <section className="adm-grid-12">
                    {/* Brand & Legal Profile Form (8 cols) */}
                    <div className="adm-card adm-col-8" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                      <div>
                        <h2 className="adm-card-title">
                          <Building2 size={16} /> Brand &amp; Legal Identity
                        </h2>
                        <p className="adm-card-sub">Stored in `company_settings` and referenced across system footers and legal pages.</p>
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 14 }}>
                        <div className="adm-field">
                          <label className="adm-label" htmlFor="company-name">
                            Company Name
                          </label>
                          <input
                            id="company-name"
                            className="adm-input"
                            disabled={!isSuperAdmin}
                            value={companyForm.company_name}
                            onChange={(e) => setCompanyForm({ ...companyForm, company_name: e.target.value })}
                            placeholder="Strike"
                          />
                          <span className="adm-hint">Public brand display name</span>
                        </div>

                        <div className="adm-field">
                          <label className="adm-label" htmlFor="support-email">
                            Support Email
                          </label>
                          <input
                            id="support-email"
                            type="email"
                            className="adm-input"
                            disabled={!isSuperAdmin}
                            value={companyForm.support_email}
                            onChange={(e) => setCompanyForm({ ...companyForm, support_email: e.target.value })}
                            placeholder="support@strike.app"
                          />
                          <span className="adm-hint">Shown to clients for billing &amp; help requests</span>
                        </div>

                        <div className="adm-field">
                          <label className="adm-label" htmlFor="privacy-url">
                            Privacy Policy URL
                          </label>
                          <input
                            id="privacy-url"
                            className="adm-input"
                            disabled={!isSuperAdmin}
                            value={companyForm.privacy_url}
                            onChange={(e) => setCompanyForm({ ...companyForm, privacy_url: e.target.value })}
                            placeholder="/privacy"
                          />
                        </div>

                        <div className="adm-field">
                          <label className="adm-label" htmlFor="terms-url">
                            Terms of Service URL
                          </label>
                          <input
                            id="terms-url"
                            className="adm-input"
                            disabled={!isSuperAdmin}
                            value={companyForm.terms_url}
                            onChange={(e) => setCompanyForm({ ...companyForm, terms_url: e.target.value })}
                            placeholder="/terms"
                          />
                        </div>
                      </div>

                      <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: 8, borderTop: "1px solid var(--line-subtle)" }}>
                        <button
                          type="button"
                          className="adm-btn-primary"
                          disabled={!isSuperAdmin}
                          onClick={() =>
                            askConfirm(
                              "Save company & system settings?",
                              companyForm.maintenance_mode
                                ? "Maintenance mode is currently ON. Confirm saving these global settings?"
                                : "Save updated brand and legal settings for Strike?",
                              async () => {
                                const r = await fetch("/api/admin/settings", {
                                  method: "PATCH",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify(companyForm),
                                });
                                showNotice(r.ok ? "Saved company & system settings." : "Failed to save settings.", r.ok ? "success" : "error");
                              },
                              companyForm.maintenance_mode,
                            )
                          }
                        >
                          <CheckCircle2 size={15} /> Save All Settings
                        </button>
                      </div>
                    </div>

                    {/* Right Rail: System Health + Danger Zone Maintenance Mode (4 cols) */}
                    <div className="adm-col-4" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                      <div className="adm-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                        <h2 className="adm-card-title">
                          <ShieldCheck size={16} /> Platform Status
                        </h2>
                        <div style={{ display: "flex", flexDirection: "column", gap: 9, fontSize: 12.5 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <span style={{ color: "var(--muted)" }}>Database</span>
                            <span className="adm-pill adm-pill-ok">Connected</span>
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <span style={{ color: "var(--muted)" }}>Claude Haiku 5.5 AI</span>
                            <span className={`adm-pill ${overview?.anthropic_configured ? "adm-pill-ok" : "adm-pill-warn"}`}>
                              {overview?.anthropic_configured ? "Configured" : "Awaiting API Key"}
                            </span>
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <span style={{ color: "var(--muted)" }}>SMTP Mailer (Primary)</span>
                            <span className={`adm-pill ${overview?.smtp_configured ? "adm-pill-ok" : "adm-pill-warn"}`}>
                              {overview?.smtp_configured ? "Configured" : "Not Set Yet"}
                            </span>
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <span style={{ color: "var(--muted)" }}>Resend.com (Fallback)</span>
                            <span className={`adm-pill ${overview?.resend_configured ? "adm-pill-ok" : overview?.smtp_configured ? "adm-pill-muted" : "adm-pill-warn"}`}>
                              {overview?.resend_configured ? "Configured" : overview?.smtp_configured ? "Optional" : "Dev OTP Active"}
                            </span>
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <span style={{ color: "var(--muted)" }}>Your Role</span>
                            <span className="adm-pill adm-pill-lime">{initialProfile.role}</span>
                          </div>
                        </div>
                        {!overview?.smtp_configured && !overview?.resend_configured && (
                          <p style={{ margin: 0, fontSize: 11.5, color: "var(--muted)", lineHeight: 1.5, padding: "8px 10px", borderRadius: 8, background: "var(--surface-muted)" }}>
                            Add <code>SMTP_HOST</code>, <code>SMTP_PORT</code>, <code>SMTP_USER</code>, <code>SMTP_PASS</code>, and <code>SMTP_FROM</code> in your environment to deliver 2FA codes via email in production.
                          </p>
                        )}
                      </div>

                      {/* Admin 2FA (Optional Email OTP Toggle — Default OFF) */}
                      <div
                        className="adm-card"
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 10,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                          <div>
                            <h2 className="adm-card-title">
                              <KeyRound size={16} /> Admin Login 2FA (Email OTP)
                            </h2>
                            <p className="adm-card-sub">
                              {companyForm.admin_2fa_enabled
                                ? "Required on every admin sign-in"
                                : "Off by default — email & password only"}
                            </p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={companyForm.admin_2fa_enabled}
                            aria-label="Toggle Admin Login 2FA OTP"
                            data-on={String(companyForm.admin_2fa_enabled)}
                            className="adm-switch"
                            disabled={!isSuperAdmin}
                            onClick={() => {
                              const nextEnabled = !companyForm.admin_2fa_enabled;
                              const nextPayload = { ...companyForm, admin_2fa_enabled: nextEnabled };
                              askConfirm(
                                nextEnabled ? "Enable Admin Email OTP 2FA?" : "Disable Admin Email OTP 2FA?",
                                nextEnabled
                                  ? "Every Admin and Super Admin will be required to enter a 6-digit email verification code when signing in."
                                  : "Admins will sign in directly with their email and password without an email OTP step.",
                                async () => {
                                  const r = await fetch("/api/admin/settings", {
                                    method: "PATCH",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify(nextPayload),
                                  });
                                  if (r.ok) {
                                    setCompanyForm(nextPayload);
                                    showNotice(
                                      nextEnabled
                                        ? "Admin Email OTP 2FA enabled."
                                        : "Admin Email OTP 2FA disabled (password-only login active).",
                                      "success",
                                    );
                                  } else {
                                    showNotice("Failed to update Admin 2FA setting.", "error");
                                  }
                                },
                              );
                            }}
                          >
                            <span className="adm-switch-thumb" />
                          </button>
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
                          <span style={{ color: "var(--muted)" }}>Current Login Mode</span>
                          <span className={`adm-pill ${companyForm.admin_2fa_enabled ? "adm-pill-ok" : "adm-pill-muted"}`}>
                            {companyForm.admin_2fa_enabled ? "Password + Email OTP" : "Password Only"}
                          </span>
                        </div>
                      </div>

                      <div
                        className="adm-card"
                        style={{
                          borderColor: companyForm.maintenance_mode ? "rgba(194, 84, 74, 0.55)" : "var(--line)",
                          display: "flex",
                          flexDirection: "column",
                          gap: 12,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                          <div>
                            <h2 className="adm-card-title" style={{ color: companyForm.maintenance_mode ? "#b83b31" : "var(--ink)" }}>
                              <AlertTriangle size={16} /> Maintenance Mode
                            </h2>
                            <p className="adm-card-sub">Pause normal flows during critical upgrades</p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={companyForm.maintenance_mode}
                            aria-label="Toggle Maintenance Mode"
                            data-on={String(companyForm.maintenance_mode)}
                            className="adm-switch"
                            disabled={!isSuperAdmin}
                            onClick={() =>
                              setCompanyForm((prev) => ({ ...prev, maintenance_mode: !prev.maintenance_mode }))
                            }
                          >
                            <span className="adm-switch-thumb" />
                          </button>
                        </div>

                        <div className="adm-field">
                          <label className="adm-label" htmlFor="maint-msg">
                            Maintenance Notice Message
                          </label>
                          <textarea
                            id="maint-msg"
                            className="adm-textarea"
                            rows={3}
                            disabled={!isSuperAdmin}
                            value={companyForm.maintenance_message}
                            onChange={(e) => setCompanyForm({ ...companyForm, maintenance_message: e.target.value })}
                            placeholder="Strike is undergoing scheduled maintenance and will be back shortly."
                          />
                        </div>
                      </div>
                    </div>
                  </section>
                </>
              )}
            </>
          )}
        </main>
      </div>

      {/* Mandatory Custom Confirmation Modal */}
      <ConfirmModal
        isOpen={Boolean(confirmState?.open)}
        title={confirmState?.title || "Confirm action"}
        description={confirmState?.description || ""}
        confirmLabel="Confirm"
        cancelLabel="Cancel"
        isDestructive={Boolean(confirmState?.destructive)}
        isLoading={confirmBusy}
        onConfirm={() => void runConfirmedAction()}
        onClose={() => setConfirmState(null)}
      />
    </div>
  );
}
