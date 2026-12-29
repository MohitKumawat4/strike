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
  ArchiveRestore,
  ArrowUpRight,
  Bell,
  Building2,
  Calculator,
  Calendar,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  CornerUpLeft,
  Cpu,
  Database,
  ExternalLink,
  Eye,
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
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Star,
  Sun,
  Trash2,
  UserCog,
  Users,
  Wand2,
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
import { TrafficAiTab } from "@/app/admin/_components/traffic-ai-tab";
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
  | "traffic_ai"
  | "expenses"
  | "users"
  | "admins"
  | "error_logs"
  | "notices"
  | "whatsapp_templates"
  | "plans"
  | "visitors_logs"
  | "settings";

type WhatsAppTemplateButtonDraft = {
  type: "QUICK_REPLY" | "URL";
  text: string;
  payload?: string;
  url?: string;
};

type WhatsAppTemplateDraft = {
  name: string;
  category: "UTILITY" | "MARKETING" | "AUTHENTICATION";
  language: string;
  description: string;
  headerText: string;
  bodyText: string;
  footerText: string;
  sampleVariables: string[];
  buttons: WhatsAppTemplateButtonDraft[];
  complianceNotes?: string;
};

type MetaTemplateComponent = {
  type?: string;
  format?: string;
  text?: string;
  buttons?: Array<{ type?: string; text?: string; url?: string }>;
};

type MetaTemplateItem = {
  id?: string;
  name: string;
  status?: string;
  category?: string;
  language?: string;
  rejected_reason?: string;
  components?: MetaTemplateComponent[];
};

const WA_TEMPLATE_PRESETS: Array<{ label: string; category: "UTILITY" | "MARKETING"; prompt: string }> = [
  {
    label: "Trial Limit Reached",
    category: "UTILITY",
    prompt:
      "Notify a Strike user that they have used all {{1}} emails included in their 7-day free trial. Explain politely that real-time WhatsApp alerts are paused until they choose a plan, include their first name and a button to open their dashboard at https://strike.mohitkumawat.in/dashboard.",
  },
  {
    label: "VIP Sender Alert",
    category: "UTILITY",
    prompt:
      "Immediate utility alert when a VIP contact ({{1}}) sends an email with subject ({{2}}) and a concise 1-line summary ({{3}}). Include quick reply buttons to mark handled or view details.",
  },
  {
    label: "Morning Briefing Digest",
    category: "UTILITY",
    prompt:
      "Morning utility summary telling {{1}} that {{2}} important emails arrived overnight, highlighting the top subject ({{3}}), with quick reply buttons to read the full briefing now or open the dashboard.",
  },
  {
    label: "Reconnect Mailbox",
    category: "UTILITY",
    prompt:
      "Account alert letting {{1}} know their connected mailbox ({{2}}) needs a quick 1-click reconnect so Strike can resume syncing their important emails, with a URL button to https://strike.mohitkumawat.in/dashboard.",
  },
];

const EMPTY_WA_DRAFT: WhatsAppTemplateDraft = {
  name: "",
  category: "UTILITY",
  language: "en_US",
  description: "",
  headerText: "",
  bodyText: "",
  footerText: "Strike Email Intelligence",
  sampleVariables: [],
  buttons: [],
  complianceNotes: "",
};

function count_wa_placeholders(bodyText: string): number {
  const matches = [...bodyText.matchAll(/\{\{(\d+)\}\}/g)];
  if (matches.length === 0) return 0;
  return Math.max(...matches.map((m) => Number(m[1]) || 0));
}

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
  is_list_deleted?: boolean;
  list_deleted_at?: string | null;
  list_deleted_by?: string | null;
  trial_session_count?: number;
  subscription: UserSubscription | null;
  contact?: {
    whatsapp_destination: string | null;
    window_status: string | null;
    first_mailbox_connected_at: string | null;
  };
  feedback_summary?: {
    count: number;
    latest_rating: number | null;
    latest_sentiment: string | null;
  };
  metrics?: {
    mailbox_count: number;
    email_count: number;
    delivery_count: number;
    error_count: number;
  };
};

type UserTrialSessionRow = {
  session_number: number;
  is_current: boolean;
  status: "active" | "expired" | "cancelled" | "archived";
  plan_code: string;
  starts_at: string;
  ends_at: string;
  original_expires_at: string;
  ai_credits_used: number;
  ai_credits_allocated: number;
  whatsapp_alerts_used: number;
  whatsapp_alerts_allocated: number;
  emails_synced_in_window: number;
  archived_at: string | null;
  archived_by: string | null;
};

type UserDossierPayload = {
  profile: UserProfile;
  is_list_deleted: boolean;
  list_deleted_at: string | null;
  list_deleted_by: string | null;
  subscription: UserSubscription | null;
  trial_sessions: UserTrialSessionRow[];
  timeline: {
    account_created_at: string | null;
    email_verified_at: string | null;
    last_sign_in_at: string | null;
    first_mailbox_connected_at: string | null;
    trial_started_at: string | null;
    trial_ends_at: string | null;
    is_trial_ended: boolean;
  };
  contact_and_preferences: {
    whatsapp_destination: string | null;
    window_status: "OPEN" | "CLOSED";
    window_expires_at: string | null;
    pipeline: {
      receive_emails: boolean;
      filter_unwanted: boolean;
      use_ai: boolean;
      send_whatsapp: boolean;
    };
    summary_style: string;
    include_action_items: boolean;
    digest_schedule: string;
    digest_default_period: string;
    quiet_hours: { enabled: boolean; start: string; end: string };
    vip_senders: string[];
    ignore_keywords: string[];
    mini_app_interests: string[];
  };
  mailboxes: Array<{
    id: string;
    email_address: string;
    provider: string;
    provider_label: string;
    connection_status: string;
    connected_at: string;
    last_successful_sync_at: string | null;
    watch_expiration: string | null;
    last_error_code: string | null;
    last_error_at: string | null;
    email_count: number;
  }>;
  delivery_breakdown: {
    total: number;
    delivered: number;
    pending: number;
    failed: number;
    latest_delivery_at: string | null;
    total_emails_tracked: number;
  };
  feedback: Array<{
    id: string;
    email: string;
    rating: number;
    sentiment: string;
    tags: string[];
    message: string;
    submitted_at: string;
  }>;
  credit_ledger: Array<{
    id: string;
    delta: number;
    reason: string;
    balance_after: number;
    created_at: string;
  }>;
  audit_trail: Array<{
    id: string;
    actor_email: string | null;
    actor_role: string;
    action: string;
    target_type: string;
    metadata: Record<string, unknown>;
    created_at: string;
  }>;
  recent_errors: Array<{
    id: string;
    layer: string;
    severity: string;
    error_code: string;
    error_message: string;
    created_at: string;
  }>;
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
    usd_to_inr_source?: "live" | "fallback";
    whatsapp_rate_inr: number;
    whatsapp_marketing_rate_inr?: number;
    ai_calls: number;
    input_tokens: number;
    output_tokens: number;
    ai_cost_usd: number;
    ai_cost_inr: number;
    ai_cost_per_call_inr?: number;
    whatsapp_delivered: number;
    whatsapp_paid_templates?: number;
    whatsapp_free_alerts?: number;
    whatsapp_cost_inr: number;
    wa_cost_per_alert_inr?: number;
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
  unlimited_template_delivery?: boolean;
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

function format_exact_datetime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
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

  // Interactive Monthly Plan & Profit Simulator state (calibrated to real Bedrock Claude Haiku 5.5 + Meta 24h free-window model)
  const [profitSim, setProfitSim] = useState({
    monthlyPriceInr: 499,
    emailLimitPerUser: 1500,
    payingUsers: 10,
    avgUtilizationPct: 65,
    fixedInfraInr: 4500,
    aiCostPerEmailInr: 0.03,
    waCostPerAlertInr: 0.015,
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

  // 360° User & Contact Dossier Drawer state
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [userDossier, setUserDossier] = useState<UserDossierPayload | null>(null);
  const [dossierLoading, setDossierLoading] = useState(false);
  const [dossierError, setDossierError] = useState<string | null>(null);

  // Super Admin WhatsApp Template Studio state (Claude Haiku 5.5 + Meta WABA)
  const [metaTemplates, setMetaTemplates] = useState<MetaTemplateItem[]>([]);
  const [waLoading, setWaLoading] = useState(false);
  const [waError, setWaError] = useState<string | null>(null);
  const [waPrompt, setWaPrompt] = useState("");
  const [waGenerating, setWaGenerating] = useState(false);
  const [waAiMeta, setWaAiMeta] = useState<{ model: string; inTok?: number | null; outTok?: number | null } | null>(null);
  const [waDraft, setWaDraft] = useState<WhatsAppTemplateDraft>(EMPTY_WA_DRAFT);
  const [unlimitedTemplatesEnabled, setUnlimitedTemplatesEnabled] = useState(false);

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
          setUnlimitedTemplatesEnabled(ov.unlimited_template_delivery === true);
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

  const loadMetaTemplates = useCallback(async () => {
    if (!isSuperAdmin) return;
    setWaLoading(true);
    setWaError(null);
    try {
      const res = await fetch("/api/admin/whatsapp-templates", { cache: "no-store" });
      const data = (await res.json()) as {
        templates?: MetaTemplateItem[];
        error?: string;
      };
      if (res.ok) {
        setMetaTemplates(data.templates || []);
      } else {
        setWaError(data.error || "Could not load templates from Meta.");
      }
    } catch {
      setWaError("Network error while fetching Meta WhatsApp templates.");
    } finally {
      setWaLoading(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  useEffect(() => {
    if (tab === "error_logs") {
      void loadErrorLogs();
    }
    if (tab === "whatsapp_templates" && isSuperAdmin) {
      void loadMetaTemplates();
    }
  }, [tab, loadErrorLogs, loadMetaTemplates, isSuperAdmin]);

  async function handleGenerateWaTemplate(overridePrompt?: string, overrideCategory?: "UTILITY" | "MARKETING" | "AUTHENTICATION") {
    const promptToUse = (overridePrompt ?? waPrompt).trim();
    const categoryToUse = overrideCategory ?? waDraft.category;
    if (promptToUse.length < 5) {
      showNotice("Describe what this WhatsApp template should say (at least 5 characters).", "error");
      return;
    }
    setWaGenerating(true);
    setWaError(null);
    try {
      const res = await fetch("/api/admin/whatsapp-templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate",
          prompt: promptToUse,
          category: categoryToUse,
          language: waDraft.language || "en_US",
        }),
      });
      const data = (await res.json()) as {
        draft?: WhatsAppTemplateDraft;
        model?: string;
        input_tokens?: number | null;
        output_tokens?: number | null;
        error?: string;
      };
      if (!res.ok || !data.draft) {
        showNotice(data.error || "Claude could not generate a template draft.", "error");
        return;
      }
      setWaDraft(data.draft);
      setWaAiMeta({
        model: data.model || "claude-haiku-5-5",
        inTok: data.input_tokens,
        outTok: data.output_tokens,
      });
      showNotice("Claude drafted your Meta-compliant template — inspect the live preview and click Approve & Register when ready.", "success");
    } catch {
      showNotice("Failed to reach Claude template designer.", "error");
    } finally {
      setWaGenerating(false);
    }
  }

  function loadExistingMetaTemplateIntoPreview(tpl: MetaTemplateItem) {
    const comps = tpl.components || [];
    const header = comps.find((c) => c.type === "HEADER")?.text || "";
    const body = comps.find((c) => c.type === "BODY")?.text || "";
    const footer = comps.find((c) => c.type === "FOOTER")?.text || "";
    const btnComp = comps.find((c) => c.type === "BUTTONS");
    const buttons: WhatsAppTemplateButtonDraft[] = (btnComp?.buttons || [])
      .filter((b) => b.type === "QUICK_REPLY" || b.type === "URL")
      .slice(0, 3)
      .map((b) => ({
        type: b.type === "URL" ? "URL" : "QUICK_REPLY",
        text: b.text || "",
        url: b.url || undefined,
      }));
    const varCount = count_wa_placeholders(body);
    setWaDraft({
      name: tpl.name,
      category:
        tpl.category === "MARKETING" || tpl.category === "AUTHENTICATION"
          ? tpl.category
          : "UTILITY",
      language: tpl.language || "en_US",
      description: `Loaded from Meta (${tpl.status || "UNKNOWN"})`,
      headerText: header,
      bodyText: body,
      footerText: footer,
      sampleVariables: Array.from({ length: varCount }, (_, idx) => `Sample ${idx + 1}`),
      buttons,
      complianceNotes: tpl.rejected_reason ? `Meta note: ${tpl.rejected_reason}` : "",
    });
    setWaAiMeta(null);
  }

  /* ══════ Data Loaders end here ══════ */

  const openUserDossier = useCallback(async (userId: string) => {
    setSelectedUserId(userId);
    setDossierLoading(true);
    setDossierError(null);
    try {
      const res = await fetch(`/api/admin/users?user_id=${encodeURIComponent(userId)}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as { dossier?: UserDossierPayload; error?: string };
      if (!res.ok || !data.dossier) {
        setDossierError(data.error || "Could not load user dossier.");
        return;
      }
      setUserDossier(data.dossier);
    } catch {
      setDossierError("Network error while loading user details.");
    } finally {
      setDossierLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedUserId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !confirmState?.open) {
        setSelectedUserId(null);
        setUserDossier(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedUserId, confirmState?.open]);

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
      if (selectedUserId) {
        await openUserDossier(selectedUserId);
      }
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
      if (u.is_list_deleted) return false;
      if (userStatusFilter !== "all" && u.status !== userStatusFilter) return false;
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        (u.full_name || "").toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q) ||
        (u.contact?.whatsapp_destination || "").toLowerCase().includes(q)
      );
    });
  }, [users, userSearch, userStatusFilter]);

  const deletedUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (!u.is_list_deleted) return false;
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        (u.full_name || "").toLowerCase().includes(q) ||
        (u.contact?.whatsapp_destination || "").toLowerCase().includes(q)
      );
    });
  }, [users, userSearch]);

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
        { key: "traffic_ai", label: "Traffic & AI", icon: Globe },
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
        {
          key: "whatsapp_templates",
          label: "WhatsApp Templates",
          icon: MessageSquare,
          superOnly: true,
          badge: metaTemplates.length || undefined,
        },
        { key: "plans", label: "Trial & Plans", icon: Sliders },
        { key: "visitors_logs", label: "Audit & Release Logs", icon: FileClock },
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
                        <button type="button" className="adm-btn-secondary" onClick={() => setTab("traffic_ai")}>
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
                          <span>
                            {format_number(exp?.whatsapp_paid_templates ?? 0)} paid · {format_number(exp?.whatsapp_free_alerts ?? exp?.whatsapp_delivered ?? 0)} free (24h)
                          </span>
                          <span>₹0 (24h) / ₹{exp?.whatsapp_rate_inr ?? 0.136} (Utility)</span>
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
                          <span>{exp?.usd_to_inr_source === "live" ? "Live FX" : "FX"} ₹{exp?.usd_to_inr ?? 92.95}/$</span>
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
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            {exp && (
                              <button
                                type="button"
                                className="adm-btn adm-btn-secondary"
                                style={{ padding: "4px 9px", fontSize: 11 }}
                                onClick={() =>
                                  setProfitSim((p) => ({
                                    ...p,
                                    aiCostPerEmailInr: Number((exp.ai_cost_per_call_inr ?? 0.03).toFixed(3)),
                                    waCostPerAlertInr: Number((exp.wa_cost_per_alert_inr ?? 0).toFixed(3)),
                                  }))
                                }
                              >
                                Use Live DB Costs
                              </button>
                            )}
                            <span className={`adm-pill ${expectedNetProfit >= 0 ? "adm-pill-ok" : "adm-pill-err"}`}>
                              {expectedMarginPct.toFixed(1)}% Net Margin
                            </span>
                          </div>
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
                                title="AI cost per email in INR (Bedrock Claude Haiku 5.5 ~₹0.03)"
                                value={profitSim.aiCostPerEmailInr}
                                onChange={(e) => setProfitSim((p) => ({ ...p, aiCostPerEmailInr: Math.max(0, Number(e.target.value) || 0) }))}
                              />
                              <input
                                type="number"
                                step="0.005"
                                min={0}
                                className="adm-input"
                                title="Blended WhatsApp cost per email in INR (₹0 inside 24h window; ₹0.136 per Utility template incl. GST)"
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
                        Click any row to inspect the user&apos;s full profile, WhatsApp contact, connected mailboxes, multi-session 7-day trial history, and feedback.
                      </p>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                      <div style={{ position: "relative" }}>
                        <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
                        <input
                          className="adm-input"
                          value={userSearch}
                          onChange={(e) => setUserSearch(e.target.value)}
                          placeholder="Search name, email, phone…"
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

                  {/* Active Directory Table */}
                  <div className="adm-card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
                      <strong style={{ fontSize: 13.5, color: "var(--ink)" }}>
                        Active Directory ({filteredUsers.length})
                      </strong>
                      <span style={{ fontSize: 12, color: "var(--muted)" }}>
                        Tip: Click any user row to open full Contact &amp; Trial Dossier
                      </span>
                    </div>
                    <div className="adm-table-wrap">
                      <table className="adm-table">
                        <thead>
                          <tr>
                            <th>User &amp; Contact</th>
                            <th>Role &amp; Status</th>
                            <th>Activity Map</th>
                            <th style={{ minWidth: 160 }}>AI Credits</th>
                            <th style={{ minWidth: 160 }}>WhatsApp Alerts</th>
                            <th>Trial &amp; Login</th>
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
                            const trialEnded = Boolean(
                              u.subscription &&
                                (u.subscription.status !== "active" || Date.parse(u.subscription.expires_at) <= Date.now()),
                            );
                            const sessionCount = u.trial_session_count || (u.subscription ? 1 : 0);

                            return (
                              <tr
                                key={u.user_id}
                                onClick={() => void openUserDossier(u.user_id)}
                                style={{ cursor: "pointer" }}
                                title="Click to inspect full user profile, trial timeline, mailboxes & feedback"
                              >
                                <td>
                                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                    <span className="adm-user-avatar" style={{ width: 34, height: 34, flexShrink: 0 }}>
                                      {get_initials(u.full_name, u.email)}
                                    </span>
                                    <div style={{ minWidth: 0 }}>
                                      <strong style={{ display: "block" }}>{u.full_name || "—"}</strong>
                                      <span style={{ display: "block", fontSize: 12, color: "var(--muted)" }}>{u.email}</span>
                                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 4, alignItems: "center" }}>
                                        <span style={{ fontSize: 11, color: u.contact?.whatsapp_destination ? "var(--ink)" : "var(--muted)", display: "inline-flex", alignItems: "center", gap: 3 }}>
                                          <Phone size={10} />
                                          {u.contact?.whatsapp_destination || "No WhatsApp"}
                                        </span>
                                        {(u.feedback_summary?.count ?? 0) > 0 && (
                                          <span
                                            className="adm-pill adm-pill-warn"
                                            style={{ fontSize: 10, padding: "1px 6px", display: "inline-flex", alignItems: "center", gap: 3 }}
                                          >
                                            <Star size={10} fill="currentColor" />
                                            {u.feedback_summary?.latest_rating ?? "—"}/5 Feedback
                                          </span>
                                        )}
                                      </div>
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
                                  <div style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 2 }}>
                                    <span>{format_relative_time(u.last_login_at)}</span>
                                    {sessionCount > 0 && (
                                      <span className="adm-pill adm-pill-muted" style={{ fontSize: 10, padding: "1px 6px" }}>
                                        Session #{sessionCount}
                                      </span>
                                    )}
                                  </div>
                                  {u.subscription?.starts_at && (
                                    <div style={{ fontSize: 11 }}>
                                      Started {new Date(u.subscription.starts_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                                    </div>
                                  )}
                                  {u.subscription?.expires_at && (
                                    <div style={{ fontSize: 11, color: trialEnded ? "#b83b31" : "var(--muted)" }}>
                                      {trialEnded ? "Ended" : "Ends"} {format_relative_time(u.subscription.expires_at)}
                                    </div>
                                  )}
                                </td>
                                <td onClick={(e) => e.stopPropagation()}>
                                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                    <button
                                      type="button"
                                      className="adm-btn-secondary"
                                      onClick={() => void openUserDossier(u.user_id)}
                                      style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                                    >
                                      <Eye size={12} /> Profile
                                    </button>
                                    <button
                                      type="button"
                                      className="adm-btn-secondary"
                                      onClick={() =>
                                        askConfirm(
                                          "Grant +50 AI Credits?",
                                          `Add 50 bonus Smart Summary credits to ${u.email}'s current trial session?`,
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
                                          "Start a brand-new 7-day free trial session?",
                                          `Archive ${u.email}'s previous trial utilization record (never overwritten) and start a fresh 7-day trial session with reset quotas, then notify them on WhatsApp?`,
                                          async () => {
                                            const r = await fetch("/api/admin/users", {
                                              method: "PATCH",
                                              headers: { "Content-Type": "application/json" },
                                              body: JSON.stringify({ user_id: u.user_id, extend_days: 7, start_new_trial: true }),
                                            });
                                            showNotice(
                                              r.ok
                                                ? `Archived previous trial and started a new 7-day trial session for ${u.email}.`
                                                : "Failed to start new trial session.",
                                              r.ok ? "success" : "error",
                                            );
                                          },
                                        )
                                      }
                                    >
                                      New 7d Trial
                                    </button>
                                    {u.role !== "super_admin" && (
                                      <button
                                        type="button"
                                        className="adm-btn-danger"
                                        onClick={() =>
                                          askConfirm(
                                            "Stop user's free trial?",
                                            `Immediately end the active free trial for ${u.email} and notify them on WhatsApp that their trial has been stopped?`,
                                            async () => {
                                              const r = await fetch("/api/admin/users", {
                                                method: "PATCH",
                                                headers: { "Content-Type": "application/json" },
                                                body: JSON.stringify({ user_id: u.user_id, stop_trial: true }),
                                              });
                                              showNotice(
                                                r.ok ? `Stopped trial for ${u.email} and notified them on WhatsApp.` : "Failed to stop trial.",
                                                r.ok ? "success" : "error",
                                              );
                                            },
                                            true,
                                          )
                                        }
                                      >
                                        Stop Trial
                                      </button>
                                    )}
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
                                    {u.role !== "super_admin" && (
                                      <button
                                        type="button"
                                        className="adm-btn-danger"
                                        onClick={() =>
                                          askConfirm(
                                            "Remove account from active list?",
                                            `Move ${u.email} into the Deleted Accounts list below? No database records, emails, or trial history will be deleted, and you can restore the account anytime.`,
                                            async () => {
                                              const r = await fetch("/api/admin/users", {
                                                method: "PATCH",
                                                headers: { "Content-Type": "application/json" },
                                                body: JSON.stringify({ user_id: u.user_id, list_action: "archive" }),
                                              });
                                              showNotice(
                                                r.ok
                                                  ? `Moved ${u.email} to Deleted Accounts (all DB records preserved).`
                                                  : "Failed to remove account from list.",
                                                r.ok ? "success" : "error",
                                              );
                                            },
                                            true,
                                          )
                                        }
                                        style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                                      >
                                        <Trash2 size={12} /> Remove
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
                                No active users match your filter.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Collected Deleted / Removed Accounts List (Soft-Removed from UI, 100% Preserved in DB) */}
                  <div className="adm-card" style={{ marginTop: 18 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
                      <div>
                        <strong style={{ fontSize: 13.5, color: "var(--ink)", display: "inline-flex", alignItems: "center", gap: 7 }}>
                          <Trash2 size={15} style={{ color: "#b83b31" }} />
                          Deleted Accounts ({deletedUsers.length})
                        </strong>
                        <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--muted)" }}>
                          Accounts removed from the active list above are collected here. Their database records, trial sessions, and feedback remain safely preserved.
                        </p>
                      </div>
                    </div>

                    {deletedUsers.length === 0 ? (
                      <div style={{ padding: "20px 16px", borderRadius: 10, background: "var(--surface-muted)", fontSize: 12.5, color: "var(--muted)", textAlign: "center" }}>
                        No removed accounts — accounts you remove from the active directory will appear here and can be restored anytime.
                      </div>
                    ) : (
                      <div className="adm-table-wrap">
                        <table className="adm-table">
                          <thead>
                            <tr>
                              <th>Removed Account</th>
                              <th>Removed At / By</th>
                              <th>Trial Sessions</th>
                              <th>Usage Snapshot</th>
                              <th>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {deletedUsers.map((u) => (
                              <tr
                                key={u.user_id}
                                onClick={() => void openUserDossier(u.user_id)}
                                style={{ cursor: "pointer", opacity: 0.92 }}
                              >
                                <td>
                                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                    <span className="adm-user-avatar" style={{ width: 30, height: 30, opacity: 0.75 }}>
                                      {get_initials(u.full_name, u.email)}
                                    </span>
                                    <div>
                                      <strong style={{ display: "block" }}>{u.full_name || "—"}</strong>
                                      <span style={{ fontSize: 12, color: "var(--muted)" }}>{u.email}</span>
                                    </div>
                                  </div>
                                </td>
                                <td style={{ fontSize: 12, color: "var(--muted)" }}>
                                  <div>{format_exact_datetime(u.list_deleted_at)}</div>
                                  {u.list_deleted_by && (
                                    <div style={{ fontSize: 11 }}>by {u.list_deleted_by}</div>
                                  )}
                                </td>
                                <td style={{ fontSize: 12 }}>
                                  <span className="adm-pill adm-pill-muted">
                                    {u.trial_session_count || 1} session{(u.trial_session_count || 1) === 1 ? "" : "s"}
                                  </span>
                                </td>
                                <td style={{ fontSize: 12, color: "var(--muted)" }}>
                                  {u.subscription?.ai_credits_used ?? 0} / {u.subscription?.ai_credits_allocated ?? 0} AI ·{" "}
                                  {u.subscription?.whatsapp_alerts_used ?? 0} / {u.subscription?.whatsapp_alerts_allocated ?? 0} WA
                                </td>
                                <td onClick={(e) => e.stopPropagation()}>
                                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                    <button
                                      type="button"
                                      className="adm-btn-secondary"
                                      onClick={() => void openUserDossier(u.user_id)}
                                      style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                                    >
                                      <Eye size={12} /> Inspect
                                    </button>
                                    <button
                                      type="button"
                                      className="adm-btn-primary"
                                      onClick={() =>
                                        askConfirm(
                                          "Restore account to active list?",
                                          `Restore ${u.email} back into the Active Directory and reactivate their account status?`,
                                          async () => {
                                            const r = await fetch("/api/admin/users", {
                                              method: "PATCH",
                                              headers: { "Content-Type": "application/json" },
                                              body: JSON.stringify({ user_id: u.user_id, list_action: "restore" }),
                                            });
                                            showNotice(
                                              r.ok ? `Restored ${u.email} to Active Directory.` : "Failed to restore account.",
                                              r.ok ? "success" : "error",
                                            );
                                          },
                                        )
                                      }
                                      style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                                    >
                                      <ArchiveRestore size={12} /> Restore
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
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

              {/* ══════ TAB: TRAFFIC & AI ANALYTICS ══════ */}
              {tab === "traffic_ai" && <TrafficAiTab isDark={isDark} />}

              {/* ══════ TAB 7: AUDIT LOGS & RELEASE LOGS ══════ */}
              {tab === "visitors_logs" && overview && (
                <>
                  <div className="adm-page-head">
                    <div>
                      <h1 className="adm-page-title">Audit &amp; Release Logs</h1>
                      <p className="adm-page-sub">
                        Immutable security audit records and public release notes. Full visitor and AI crawler reports live in Traffic &amp; AI.
                      </p>
                    </div>
                    <button type="button" className="adm-btn-secondary" onClick={() => setTab("traffic_ai")}>
                      <Globe size={14} /> Open Traffic &amp; AI
                    </button>
                  </div>

                  {/* Immutable Audit Logs (6 cols) + Change Logs Publisher (6 cols) */}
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

              {/* ══════ TAB: WHATSAPP TEMPLATES STUDIO (SUPER ADMIN — CLAUDE + META) ══════ */}
              {tab === "whatsapp_templates" && isSuperAdmin && (() => {
                const placeholderCount = count_wa_placeholders(waDraft.bodyText);
                const normalizedSamples = Array.from({ length: placeholderCount }, (_, idx) => waDraft.sampleVariables[idx] || "");
                const isNameValid = /^[a-z0-9_]{3,64}$/.test(waDraft.name);
                const allSamplesFilled = placeholderCount === 0 || normalizedSamples.every((s) => s.trim().length > 0);
                const isBodyValid = waDraft.bodyText.trim().length >= 10 && waDraft.bodyText.length <= 1024;
                const canRegister = isNameValid && isBodyValid && allSamplesFilled;

                // Split body around {{1}}, {{2}} so variables render live with sample values highlighted
                const previewParts = (waDraft.bodyText || "Describe a scenario on the left and click Generate with Claude — or start typing your message body here to see a live WhatsApp preview.").split(/(\{\{\d+\}\})/g);

                return (
                  <>
                    <div className="adm-page-head">
                      <div>
                        <h1 className="adm-page-title">WhatsApp Template Studio</h1>
                        <p className="adm-page-sub">
                          Design Meta-compliant WhatsApp Utility templates with Claude Haiku 5.5, inspect a live chat preview, and register directly to your WhatsApp Business Account.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="adm-btn adm-btn-secondary"
                        disabled={waLoading}
                        onClick={() => void loadMetaTemplates()}
                      >
                        <RefreshCw size={14} className={waLoading ? "adm-spin" : ""} />
                        {waLoading ? "Syncing Meta..." : "Refresh Meta Templates"}
                      </button>
                    </div>

                    {waError && (
                      <div className="adm-toast adm-toast-err" style={{ marginBottom: 14 }}>
                        <AlertTriangle size={15} />
                        <span>{waError}</span>
                      </div>
                    )}

                    {/* Top 12-Col Grid: Designer (7 cols) + Live WhatsApp Preview (5 cols) */}
                    <section className="adm-grid-12">
                      {/* Left 7 Cols: Claude AI Generator + Editable Template Form */}
                      <div className="adm-col-7" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                        {/* Claude AI Prompt Card */}
                        <div className="adm-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                            <div>
                              <h2 className="adm-card-title">
                                <Sparkles size={16} /> Design with Claude Haiku 5.5
                              </h2>
                              <p className="adm-card-sub">
                                Pick a Strike preset or describe any notification scenario — Claude drafts a Meta-ready template automatically.
                              </p>
                            </div>
                            {waAiMeta && (
                              <span className="adm-pill adm-pill-lime">
                                {waAiMeta.model}
                                {waAiMeta.inTok != null ? ` · ${waAiMeta.inTok}/${waAiMeta.outTok} tok` : ""}
                              </span>
                            )}
                          </div>

                          {/* 1-Click Preset Chips */}
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                            {WA_TEMPLATE_PRESETS.map((preset) => (
                              <button
                                key={preset.label}
                                type="button"
                                className="adm-btn adm-btn-secondary"
                                style={{ padding: "5px 10px", fontSize: 11.5 }}
                                disabled={waGenerating}
                                onClick={() => {
                                  setWaPrompt(preset.prompt);
                                  setWaDraft((prev) => ({ ...prev, category: preset.category }));
                                  void handleGenerateWaTemplate(preset.prompt, preset.category);
                                }}
                              >
                                <Wand2 size={12} /> {preset.label}
                              </button>
                            ))}
                          </div>

                          <div className="adm-field">
                            <label className="adm-label" htmlFor="wa-claude-prompt">
                              Template Brief for Claude
                            </label>
                            <textarea
                              id="wa-claude-prompt"
                              className="adm-textarea"
                              rows={3}
                              placeholder="Example: Notify a user when they reach 80% of their 150-email 7-day trial, politely reminding them how many emails remain and linking to their dashboard."
                              value={waPrompt}
                              onChange={(e) => setWaPrompt(e.target.value)}
                            />
                          </div>

                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                              <select
                                className="adm-select"
                                aria-label="Template category"
                                style={{ width: "auto", minWidth: 145 }}
                                value={waDraft.category}
                                onChange={(e) =>
                                  setWaDraft((prev) => ({
                                    ...prev,
                                    category: e.target.value as WhatsAppTemplateDraft["category"],
                                  }))
                                }
                              >
                                <option value="UTILITY">UTILITY (Recommended)</option>
                                <option value="MARKETING">MARKETING</option>
                                <option value="AUTHENTICATION">AUTHENTICATION</option>
                              </select>
                              <select
                                className="adm-select"
                                aria-label="Template language"
                                style={{ width: "auto", minWidth: 115 }}
                                value={waDraft.language}
                                onChange={(e) => setWaDraft((prev) => ({ ...prev, language: e.target.value }))}
                              >
                                <option value="en_US">English (en_US)</option>
                                <option value="en">English (en)</option>
                                <option value="hi">Hindi (hi)</option>
                              </select>
                            </div>

                            <button
                              type="button"
                              className="adm-btn adm-btn-primary"
                              disabled={waGenerating || waPrompt.trim().length < 5}
                              onClick={() => void handleGenerateWaTemplate()}
                            >
                              <Sparkles size={14} className={waGenerating ? "adm-spin" : ""} />
                              {waGenerating ? "Designing with Claude..." : "Generate with Claude"}
                            </button>
                          </div>

                          {waDraft.complianceNotes && (
                            <div
                              style={{
                                fontSize: 12,
                                color: "var(--ink)",
                                background: "var(--surface-muted)",
                                border: "1px solid var(--line)",
                                borderRadius: 9,
                                padding: "8px 11px",
                                display: "flex",
                                alignItems: "flex-start",
                                gap: 8,
                              }}
                            >
                              <ShieldCheck size={14} style={{ flexShrink: 0, marginTop: 2, color: "var(--success)" }} />
                              <span>{waDraft.complianceNotes}</span>
                            </div>
                          )}
                        </div>

                        {/* Manual Template Editor Card */}
                        <div className="adm-card" style={{ display: "flex", flexDirection: "column", gap: 13 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                            <h2 className="adm-card-title">
                              <Sliders size={16} /> Template Editor &amp; Meta Specification
                            </h2>
                            <button
                              type="button"
                              className="adm-btn adm-btn-secondary"
                              style={{ padding: "5px 10px", fontSize: 11.5 }}
                              onClick={() => {
                                setWaDraft(EMPTY_WA_DRAFT);
                                setWaAiMeta(null);
                              }}
                            >
                              Reset Draft
                            </button>
                          </div>

                          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
                            <div className="adm-field">
                              <label className="adm-label" htmlFor="wa-tpl-name">
                                Template Name (snake_case)
                              </label>
                              <input
                                id="wa-tpl-name"
                                className="adm-input"
                                placeholder="strike_trial_limit_v1"
                                value={waDraft.name}
                                onChange={(e) =>
                                  setWaDraft((prev) => ({
                                    ...prev,
                                    name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"),
                                  }))
                                }
                              />
                            </div>
                            <div className="adm-field">
                              <label className="adm-label" htmlFor="wa-tpl-header">
                                Header Text (optional, max 60)
                              </label>
                              <input
                                id="wa-tpl-header"
                                className="adm-input"
                                maxLength={60}
                                placeholder="Strike Account Update"
                                value={waDraft.headerText}
                                onChange={(e) => setWaDraft((prev) => ({ ...prev, headerText: e.target.value }))}
                              />
                            </div>
                          </div>

                          <div className="adm-field">
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                              <label className="adm-label" htmlFor="wa-tpl-body">
                                Message Body (use {"{{1}}"}, {"{{2}}"} for dynamic values)
                              </label>
                              <span style={{ fontSize: 11, color: "var(--muted)" }}>
                                {waDraft.bodyText.length} / 1024
                              </span>
                            </div>
                            <textarea
                              id="wa-tpl-body"
                              className="adm-textarea"
                              rows={5}
                              maxLength={1024}
                              placeholder="Hi {{1}}, your Strike trial has reached {{2}} emails. Visit your dashboard to review your account status."
                              value={waDraft.bodyText}
                              onChange={(e) => {
                                const nextBody = e.target.value;
                                const nextCount = count_wa_placeholders(nextBody);
                                setWaDraft((prev) => {
                                  const nextVars = Array.from({ length: nextCount }, (_, idx) => prev.sampleVariables[idx] || "");
                                  return { ...prev, bodyText: nextBody, sampleVariables: nextVars };
                                });
                              }}
                            />
                          </div>

                          {placeholderCount > 0 && (
                            <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12, borderRadius: 10, background: "var(--surface-muted)", border: "1px solid var(--line)" }}>
                              <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink)" }}>
                                Sample Values for Meta Review ({placeholderCount} variable{placeholderCount === 1 ? "" : "s"} detected)
                              </div>
                              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8 }}>
                                {normalizedSamples.map((val, idx) => (
                                  <div key={idx} className="adm-field">
                                    <label className="adm-label" htmlFor={`wa-var-${idx}`}>
                                      {`{{${idx + 1}}}`} Example
                                    </label>
                                    <input
                                      id={`wa-var-${idx}`}
                                      className="adm-input"
                                      placeholder={`Example for {{${idx + 1}}}`}
                                      value={val}
                                      onChange={(e) => {
                                        const nextVars = [...normalizedSamples];
                                        nextVars[idx] = e.target.value;
                                        setWaDraft((prev) => ({ ...prev, sampleVariables: nextVars }));
                                      }}
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="adm-field">
                            <label className="adm-label" htmlFor="wa-tpl-footer">
                              Footer Text (optional, max 60)
                            </label>
                            <input
                              id="wa-tpl-footer"
                              className="adm-input"
                              maxLength={60}
                              placeholder="Strike Email Intelligence"
                              value={waDraft.footerText}
                              onChange={(e) => setWaDraft((prev) => ({ ...prev, footerText: e.target.value }))}
                            />
                          </div>

                          {/* Interactive Buttons Editor */}
                          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                              <span className="adm-label" style={{ margin: 0 }}>
                                Interactive Buttons ({waDraft.buttons.length} / 3)
                              </span>
                              {waDraft.buttons.length < 3 && (
                                <button
                                  type="button"
                                  className="adm-btn adm-btn-secondary"
                                  style={{ padding: "4px 9px", fontSize: 11.5 }}
                                  onClick={() =>
                                    setWaDraft((prev) => ({
                                      ...prev,
                                      buttons: [
                                        ...prev.buttons,
                                        { type: "QUICK_REPLY", text: "Open Dashboard", payload: "OPEN_DASHBOARD" },
                                      ],
                                    }))
                                  }
                                >
                                  <Plus size={12} /> Add Button
                                </button>
                              )}
                            </div>

                            {waDraft.buttons.map((btn, idx) => (
                              <div
                                key={idx}
                                style={{
                                  display: "grid",
                                  gridTemplateColumns: btn.type === "URL" ? "130px 1fr 1.2fr auto" : "130px 1fr auto",
                                  gap: 8,
                                  alignItems: "center",
                                }}
                              >
                                <select
                                  className="adm-select"
                                  value={btn.type}
                                  onChange={(e) => {
                                    const nextType = e.target.value as "QUICK_REPLY" | "URL";
                                    setWaDraft((prev) => ({
                                      ...prev,
                                      buttons: prev.buttons.map((b, i) =>
                                        i === idx
                                          ? {
                                              type: nextType,
                                              text: b.text,
                                              ...(nextType === "URL"
                                                ? { url: b.url || "https://strike.mohitkumawat.in/dashboard" }
                                                : { payload: b.payload || "ACTION_CLICK" }),
                                            }
                                          : b,
                                      ),
                                    }));
                                  }}
                                >
                                  <option value="QUICK_REPLY">Quick Reply</option>
                                  <option value="URL">Website URL</option>
                                </select>
                                <input
                                  className="adm-input"
                                  maxLength={25}
                                  placeholder="Button label (max 25)"
                                  value={btn.text}
                                  onChange={(e) =>
                                    setWaDraft((prev) => ({
                                      ...prev,
                                      buttons: prev.buttons.map((b, i) =>
                                        i === idx ? { ...b, text: e.target.value } : b,
                                      ),
                                    }))
                                  }
                                />
                                {btn.type === "URL" && (
                                  <input
                                    className="adm-input"
                                    placeholder="https://strike.mohitkumawat.in/dashboard"
                                    value={btn.url || ""}
                                    onChange={(e) =>
                                      setWaDraft((prev) => ({
                                        ...prev,
                                        buttons: prev.buttons.map((b, i) =>
                                          i === idx ? { ...b, url: e.target.value } : b,
                                        ),
                                      }))
                                    }
                                  />
                                )}
                                <button
                                  type="button"
                                  className="adm-icon-btn"
                                  aria-label="Remove button"
                                  onClick={() =>
                                    setWaDraft((prev) => ({
                                      ...prev,
                                      buttons: prev.buttons.filter((_, i) => i !== idx),
                                    }))
                                  }
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            ))}
                          </div>

                          <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: 4 }}>
                            <button
                              type="button"
                              className="adm-btn adm-btn-primary"
                              disabled={!canRegister}
                              onClick={() =>
                                askConfirm(
                                  `Approve & Register "${waDraft.name}" to Meta?`,
                                  `This will submit "${waDraft.name}" (${waDraft.category}, ${waDraft.language}) directly to your Meta WhatsApp Business Account for approval. Meta typically approves Utility templates in 1–5 minutes.`,
                                  async () => {
                                    const r = await fetch("/api/admin/whatsapp-templates", {
                                      method: "POST",
                                      headers: { "Content-Type": "application/json" },
                                      body: JSON.stringify({
                                        action: "register",
                                        name: waDraft.name,
                                        category: waDraft.category,
                                        language: waDraft.language,
                                        description: waDraft.description,
                                        headerText: waDraft.headerText || undefined,
                                        bodyText: waDraft.bodyText,
                                        footerText: waDraft.footerText || undefined,
                                        sampleVariables: normalizedSamples,
                                        buttons: waDraft.buttons,
                                      }),
                                    });
                                    const resData = (await r.json()) as { ok?: boolean; error?: string; meta?: { status?: string } };
                                    if (r.ok && resData.ok) {
                                      showNotice(
                                        `Registered "${waDraft.name}" with Meta (Status: ${resData.meta?.status || "PENDING"}).`,
                                        "success",
                                      );
                                      await loadMetaTemplates();
                                    } else {
                                      showNotice(resData.error || "Meta rejected template registration.", "error");
                                    }
                                  },
                                )
                              }
                            >
                              <Send size={14} /> Approve &amp; Register Template to Meta
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Right 5 Cols: Live Realistic WhatsApp Bubble Preview */}
                      <div className="adm-col-5" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                        <div
                          className="adm-card"
                          style={{
                            padding: 0,
                            overflow: "hidden",
                            display: "flex",
                            flexDirection: "column",
                            position: "sticky",
                            top: 16,
                          }}
                        >
                          {/* Phone Header */}
                          <div
                            style={{
                              background: "#1e2821",
                              color: "#f5f6f0",
                              padding: "13px 16px",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 10,
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                              <div
                                style={{
                                  width: 34,
                                  height: 34,
                                  borderRadius: "50%",
                                  background: "#d6f58a",
                                  color: "#1e2821",
                                  display: "grid",
                                  placeItems: "center",
                                  fontWeight: 800,
                                  fontSize: 13,
                                }}
                              >
                                S
                              </div>
                              <div>
                                <div style={{ fontSize: 13.5, fontWeight: 700, display: "flex", alignItems: "center", gap: 5 }}>
                                  <span>Strike Alerts</span>
                                  <CheckCircle2 size={13} style={{ color: "#d6f58a" }} />
                                </div>
                                <div style={{ fontSize: 11, color: "rgba(245, 246, 240, 0.72)" }}>
                                  Live WhatsApp Preview · {waDraft.category}
                                </div>
                              </div>
                            </div>
                            <span className="adm-pill adm-pill-lime" style={{ fontSize: 10.5 }}>
                              {waDraft.language}
                            </span>
                          </div>

                          {/* Chat Wallpaper Canvas */}
                          <div
                            style={{
                              padding: "20px 16px",
                              background: isDark
                                ? "linear-gradient(180deg, #121814 0%, #17201a 100%)"
                                : "linear-gradient(180deg, #eae8df 0%, #e1e3d7 100%)",
                              minHeight: 320,
                              display: "flex",
                              flexDirection: "column",
                              justifyContent: "flex-start",
                              gap: 10,
                            }}
                          >
                            <div style={{ alignSelf: "center", fontSize: 10.5, padding: "3px 10px", borderRadius: 999, background: isDark ? "rgba(255,255,255,0.08)" : "rgba(30,40,33,0.08)", color: "var(--muted)", fontWeight: 600 }}>
                              TODAY
                            </div>

                            {/* Incoming Message Bubble */}
                            <div
                              style={{
                                maxWidth: "92%",
                                background: isDark ? "#1f2c24" : "#ffffff",
                                borderRadius: "14px 14px 14px 4px",
                                boxShadow: "0 4px 14px rgba(0,0,0,0.08)",
                                border: isDark ? "1px solid rgba(255,255,255,0.08)" : "1px solid rgba(30,40,33,0.08)",
                                overflow: "hidden",
                              }}
                            >
                              <div style={{ padding: "12px 14px 10px" }}>
                                {waDraft.headerText.trim() && (
                                  <div style={{ fontSize: 13.5, fontWeight: 750, color: "var(--ink)", marginBottom: 6 }}>
                                    {waDraft.headerText}
                                  </div>
                                )}
                                <div
                                  style={{
                                    fontSize: 13,
                                    lineHeight: 1.5,
                                    color: "var(--ink)",
                                    whiteSpace: "pre-wrap",
                                    wordBreak: "break-word",
                                  }}
                                >
                                  {previewParts.map((part, i) => {
                                    const m = part.match(/^\{\{(\d+)\}\}$/);
                                    if (!m) return <span key={i}>{part}</span>;
                                    const varIdx = Number(m[1]) - 1;
                                    const sample = normalizedSamples[varIdx];
                                    return (
                                      <span
                                        key={i}
                                        style={{
                                          background: "rgba(181, 224, 92, 0.28)",
                                          color: "var(--ink)",
                                          padding: "0 5px",
                                          borderRadius: 4,
                                          fontWeight: 650,
                                        }}
                                        title={`Variable ${part}`}
                                      >
                                        {sample || part}
                                      </span>
                                    );
                                  })}
                                </div>
                                <div
                                  style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                    marginTop: 8,
                                    gap: 8,
                                  }}
                                >
                                  <span style={{ fontSize: 11, color: "var(--muted)" }}>
                                    {waDraft.footerText.trim() || " "}
                                  </span>
                                  <span style={{ fontSize: 10.5, color: "var(--muted)", display: "inline-flex", alignItems: "center", gap: 3 }}>
                                    12:45 PM <CheckCheck size={12} style={{ color: "#3b82f6" }} />
                                  </span>
                                </div>
                              </div>

                              {/* Interactive Template Buttons */}
                              {waDraft.buttons.length > 0 && (
                                <div style={{ borderTop: "1px solid var(--line)", display: "flex", flexDirection: "column" }}>
                                  {waDraft.buttons.map((btn, idx) => (
                                    <div
                                      key={idx}
                                      style={{
                                        padding: "9px 12px",
                                        textAlign: "center",
                                        fontSize: 12.5,
                                        fontWeight: 650,
                                        color: isDark ? "#d6f58a" : "#1d6b41",
                                        borderTop: idx > 0 ? "1px solid var(--line)" : "none",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        gap: 6,
                                      }}
                                    >
                                      {btn.type === "URL" ? <ExternalLink size={13} /> : <CornerUpLeft size={13} />}
                                      <span>{btn.text || "Button"}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Meta Validation Readiness Bar */}
                          <div style={{ padding: "12px 16px", background: "var(--surface)", borderTop: "1px solid var(--line)", display: "flex", flexWrap: "wrap", gap: 6 }}>
                            <span className={`adm-pill ${isNameValid ? "adm-pill-ok" : "adm-pill-muted"}`}>
                              {isNameValid ? <Check size={11} /> : null} Name: {waDraft.name || "required"}
                            </span>
                            <span className={`adm-pill ${isBodyValid ? "adm-pill-ok" : "adm-pill-muted"}`}>
                              {isBodyValid ? <Check size={11} /> : null} Body Ready
                            </span>
                            <span className={`adm-pill ${allSamplesFilled ? "adm-pill-ok" : "adm-pill-warn"}`}>
                              {allSamplesFilled ? <Check size={11} /> : null} {placeholderCount} Var Sample{placeholderCount === 1 ? "" : "s"}
                            </span>
                          </div>
                        </div>
                      </div>
                    </section>

                    {/* Live Registered Meta Templates Table */}
                    <section className="adm-card" style={{ marginTop: 18 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
                        <div>
                          <h2 className="adm-card-title">
                            <MessageSquare size={16} /> Registered Meta WhatsApp Templates ({metaTemplates.length})
                          </h2>
                          <p className="adm-card-sub">
                            Live status directly from your Meta WhatsApp Business Account. Click Preview to inspect or clone any template.
                          </p>
                        </div>
                      </div>

                      {waLoading && metaTemplates.length === 0 ? (
                        <p style={{ color: "var(--muted)", fontSize: 13 }}>Loading live templates from Meta Graph API...</p>
                      ) : metaTemplates.length === 0 ? (
                        <p style={{ color: "var(--muted)", fontSize: 13 }}>No templates returned from Meta yet.</p>
                      ) : (
                        <div className="adm-table-wrap">
                          <table className="adm-table">
                            <thead>
                              <tr>
                                <th>Template Name</th>
                                <th>Category</th>
                                <th>Language</th>
                                <th>Meta Status</th>
                                <th>Message Preview</th>
                                <th style={{ textAlign: "right" }}>Actions</th>
                              </tr>
                            </thead>
                            <tbody>
                              {metaTemplates.map((tpl) => {
                                const bodyText = tpl.components?.find((c) => c.type === "BODY")?.text || "—";
                                const statusUpper = (tpl.status || "UNKNOWN").toUpperCase();
                                const statusClass =
                                  statusUpper === "APPROVED"
                                    ? "adm-pill-ok"
                                    : statusUpper === "REJECTED"
                                    ? "adm-pill-err"
                                    : "adm-pill-warn";
                                return (
                                  <tr key={tpl.id || `${tpl.name}-${tpl.language}`}>
                                    <td>
                                      <strong style={{ fontFamily: "monospace", fontSize: 12.5 }}>{tpl.name}</strong>
                                    </td>
                                    <td>
                                      <span className="adm-pill adm-pill-muted">{tpl.category || "—"}</span>
                                    </td>
                                    <td style={{ fontSize: 12 }}>{tpl.language || "en_US"}</td>
                                    <td>
                                      <span className={`adm-pill ${statusClass}`} title={tpl.rejected_reason || statusUpper}>
                                        {statusUpper}
                                      </span>
                                      {tpl.rejected_reason && tpl.rejected_reason !== "NONE" && (
                                        <div style={{ fontSize: 11, color: "#b83b31", marginTop: 3 }}>{tpl.rejected_reason}</div>
                                      )}
                                    </td>
                                    <td style={{ maxWidth: 360, fontSize: 12, color: "var(--muted)" }}>
                                      {bodyText.length > 130 ? `${bodyText.slice(0, 130)}…` : bodyText}
                                    </td>
                                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                                      <div style={{ display: "inline-flex", gap: 6 }}>
                                        <button
                                          type="button"
                                          className="adm-btn adm-btn-secondary"
                                          style={{ padding: "5px 9px", fontSize: 11.5 }}
                                          onClick={() => loadExistingMetaTemplateIntoPreview(tpl)}
                                        >
                                          <Eye size={12} /> Preview
                                        </button>
                                        <button
                                          type="button"
                                          className="adm-btn adm-btn-danger"
                                          style={{ padding: "5px 9px", fontSize: 11.5 }}
                                          onClick={() =>
                                            askConfirm(
                                              `Delete "${tpl.name}" from Meta?`,
                                              `This permanently deletes "${tpl.name}" from your Meta WhatsApp Business Account. Any active code referencing this template will fail to send until replaced.`,
                                              async () => {
                                                const r = await fetch("/api/admin/whatsapp-templates", {
                                                  method: "DELETE",
                                                  headers: { "Content-Type": "application/json" },
                                                  body: JSON.stringify({ name: tpl.name }),
                                                });
                                                const d = (await r.json()) as { ok?: boolean; error?: string };
                                                if (r.ok && d.ok) {
                                                  showNotice(`Deleted "${tpl.name}" from Meta.`, "success");
                                                  await loadMetaTemplates();
                                                } else {
                                                  showNotice(d.error || "Could not delete template from Meta.", "error");
                                                }
                                              },
                                              true,
                                            )
                                          }
                                        >
                                          <Trash2 size={12} />
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </section>
                  </>
                );
              })()}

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

                      {/* Ultra-Sensitive Super Admin Switch: Unlimited Out-of-Window WhatsApp Templates (Default OFF) */}
                      <div
                        className="adm-card"
                        style={{
                          borderColor: unlimitedTemplatesEnabled ? "rgba(194, 84, 74, 0.65)" : "var(--line)",
                          display: "flex",
                          flexDirection: "column",
                          gap: 10,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                          <div>
                            <h2
                              className="adm-card-title"
                              style={{ color: unlimitedTemplatesEnabled ? "#b83b31" : "var(--ink)" }}
                            >
                              <ShieldAlert size={16} /> Unlimited Paid Templates (Out-of-Window)
                            </h2>
                            <p className="adm-card-sub">
                              {unlimitedTemplatesEnabled
                                ? "BILLING ACTIVE — sends ₹0.136 Utility templates even when 24h window is closed"
                                : "OFF (Trial Cost Guard) — holds per-email sends after 24h; uses 1 pre-expiry reminder"}
                            </p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={unlimitedTemplatesEnabled}
                            aria-label="Toggle Unlimited Out-of-Window WhatsApp Templates"
                            data-on={String(unlimitedTemplatesEnabled)}
                            className="adm-switch"
                            disabled={!isSuperAdmin}
                            onClick={() => {
                              const nextEnabled = !unlimitedTemplatesEnabled;
                              askConfirm(
                                nextEnabled
                                  ? "Enable Unlimited Out-of-Window Paid Templates?"
                                  : "Turn OFF Unlimited Out-of-Window Paid Templates?",
                                nextEnabled
                                  ? "SENSITIVE BILLING SWITCH: When ON, Strike will continuously send paid Meta Utility templates (₹0.136/msg) for every email even after a user's 24-hour free session closes. Keep this OFF during the 7-day free trial until paid Monthly subscriptions launch!"
                                  : "Strike will return to Trial Cost-Protection Mode: free ₹0 messages inside active 24h sessions + 1 gentle pre-expiry reminder template before window close.",
                                async () => {
                                  const r = await fetch("/api/admin/settings", {
                                    method: "PUT",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({ unlimited_template_delivery: nextEnabled }),
                                  });
                                  if (r.ok) {
                                    setUnlimitedTemplatesEnabled(nextEnabled);
                                    showNotice(
                                      nextEnabled
                                        ? "Enabled Unlimited Out-of-Window WhatsApp Templates (Billing Active)."
                                        : "Trial Cost-Protection active — Unlimited Out-of-Window Templates turned OFF.",
                                      "success",
                                    );
                                  } else {
                                    showNotice("Failed to update WhatsApp template delivery policy.", "error");
                                  }
                                },
                                nextEnabled,
                              );
                            }}
                          >
                            <span className="adm-switch-thumb" />
                          </button>
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
                          <span style={{ color: "var(--muted)" }}>Out-of-Window Policy</span>
                          <span className={`adm-pill ${unlimitedTemplatesEnabled ? "adm-pill-err" : "adm-pill-ok"}`}>
                            {unlimitedTemplatesEnabled ? "Continuous Paid Templates (₹0.136)" : "Trial Cost Guard (OFF)"}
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

      {/* 360° Clickable Client & Contact Dossier Slide-Over Drawer */}
      {selectedUserId && (() => {
        const d = userDossier;
        const userCostRow = overview?.expenses?.per_user_costs?.find((c) => c.user_id === selectedUserId);
        const waDigits = d?.contact_and_preferences?.whatsapp_destination?.replace(/\D/g, "") || "";

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="User profile and trial dossier"
            onClick={() => {
              setSelectedUserId(null);
              setUserDossier(null);
            }}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 90,
              background: "rgba(14, 20, 16, 0.58)",
              display: "flex",
              justifyContent: "flex-end",
            }}
          >
            <aside
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "min(760px, 100vw)",
                height: "100vh",
                overflowY: "auto",
                background: "var(--surface)",
                borderLeft: "1px solid var(--line)",
                padding: "24px",
                display: "flex",
                flexDirection: "column",
                gap: 20,
                boxShadow: "-12px 0 40px rgba(0, 0, 0, 0.22)",
              }}
            >
              {/* Drawer Header */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, paddingBottom: 14, borderBottom: "1px solid var(--line)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                  <span className="adm-user-avatar" style={{ width: 44, height: 44, fontSize: 15, flexShrink: 0 }}>
                    {d ? get_initials(d.profile.full_name, d.profile.email) : "US"}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <h2 style={{ margin: 0, fontSize: 18, fontWeight: 750, color: "var(--ink)" }}>
                      {d?.profile.full_name || d?.profile.email || "Loading User Profile…"}
                    </h2>
                    <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 2 }}>
                      {d?.profile.email}
                      {d?.profile.user_id ? ` · ID: ${d.profile.user_id.slice(0, 8)}…` : ""}
                    </div>
                    {d && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 7 }}>
                        <span className={`adm-pill ${d.profile.role === "super_admin" ? "adm-pill-lime" : d.profile.role === "admin" ? "adm-pill-ok" : "adm-pill-muted"}`}>
                          {d.profile.role}
                        </span>
                        <span className={`adm-pill ${d.profile.status === "active" ? "adm-pill-ok" : "adm-pill-err"}`}>
                          {d.profile.status}
                        </span>
                        {d.is_list_deleted && (
                          <span className="adm-pill adm-pill-err">
                            In Deleted Accounts List
                          </span>
                        )}
                        <span className={`adm-pill ${d.contact_and_preferences.window_status === "OPEN" ? "adm-pill-ok" : "adm-pill-muted"}`}>
                          WhatsApp Session: {d.contact_and_preferences.window_status}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedUserId(null);
                    setUserDossier(null);
                  }}
                  aria-label="Close user dossier"
                  style={{ border: "1px solid var(--line)", background: "var(--surface-muted)", color: "var(--ink)", borderRadius: 8, width: 32, height: 32, display: "grid", placeItems: "center", cursor: "pointer", flexShrink: 0 }}
                >
                  <X size={16} />
                </button>
              </div>

              {dossierLoading && !d && (
                <div style={{ padding: 40, textAlign: "center", color: "var(--muted)", fontSize: 13.5 }}>
                  Loading full client dossier, trial history &amp; feedback…
                </div>
              )}

              {dossierError && (
                <div style={{ padding: 14, borderRadius: 10, background: "rgba(194, 84, 74, 0.12)", color: "#b83b31", fontSize: 13 }}>
                  {dossierError}
                </div>
              )}

              {d && (
                <>
                  {/* Contact Strip & Quick Moderation Actions */}
                  <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "14px 16px", borderRadius: 12, background: "var(--surface-muted)", border: "1px solid var(--line)" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 650, color: "var(--ink)" }}>
                        <Phone size={13} />
                        {d.contact_and_preferences.whatsapp_destination ? (
                          <>
                            <span>{d.contact_and_preferences.whatsapp_destination}</span>
                            {waDigits && (
                              <a
                                href={`https://wa.me/${waDigits}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ fontSize: 11, color: "var(--info)", display: "inline-flex", alignItems: "center", gap: 3, textDecoration: "none" }}
                              >
                                Chat <ExternalLink size={10} />
                              </a>
                            )}
                          </>
                        ) : (
                          <span style={{ color: "var(--muted)", fontWeight: 500 }}>No WhatsApp number linked yet</span>
                        )}
                      </div>
                      <span style={{ fontSize: 11.5, color: "var(--muted)" }}>
                        Last sign-in: {format_exact_datetime(d.timeline.last_sign_in_at)}
                      </span>
                    </div>

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="adm-btn-secondary"
                        onClick={() =>
                          askConfirm(
                            "Grant +50 AI Credits?",
                            `Add 50 bonus Smart Summary credits to ${d.profile.email}?`,
                            async () => {
                              const r = await fetch("/api/admin/users", {
                                method: "PATCH",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ user_id: d.profile.user_id, bonus_ai_credits: 50 }),
                              });
                              showNotice(r.ok ? "Granted +50 AI credits." : "Failed to update credits.", r.ok ? "success" : "error");
                            },
                          )
                        }
                      >
                        +50 AI
                      </button>
                      <button
                        type="button"
                        className="adm-btn-primary"
                        onClick={() =>
                          askConfirm(
                            "Start brand-new 7-day trial session?",
                            `Preserve ${d.profile.email}'s previous trial utilization record and launch a brand-new 7-day free trial session with fresh quotas?`,
                            async () => {
                              const r = await fetch("/api/admin/users", {
                                method: "PATCH",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ user_id: d.profile.user_id, extend_days: 7, start_new_trial: true }),
                              });
                              showNotice(r.ok ? "Started a new 7-day trial session (old session preserved)." : "Failed to start trial.", r.ok ? "success" : "error");
                            },
                          )
                        }
                        style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                      >
                        <RotateCcw size={12} /> New 7d Trial
                      </button>
                      <button
                        type="button"
                        className="adm-btn-secondary"
                        onClick={() => {
                          setBroadcastForm((prev) => ({
                            ...prev,
                            audience: "single_user",
                            target_user_id: d.profile.user_id,
                          }));
                          setSelectedUserId(null);
                          setTab("notices");
                        }}
                      >
                        Message User
                      </button>
                      <button
                        type="button"
                        className="adm-btn-secondary"
                        onClick={() => {
                          setSelectedClientId(d.profile.user_id);
                          setSelectedUserId(null);
                          setTab("error_logs");
                        }}
                      >
                        Error Logs
                      </button>
                      {d.profile.role !== "super_admin" && (
                        <>
                          <button
                            type="button"
                            className="adm-btn-danger"
                            onClick={() =>
                              askConfirm(
                                "Stop user's free trial?",
                                `Immediately end the active free trial for ${d.profile.email}?`,
                                async () => {
                                  const r = await fetch("/api/admin/users", {
                                    method: "PATCH",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({ user_id: d.profile.user_id, stop_trial: true }),
                                  });
                                  showNotice(r.ok ? "Stopped user's free trial." : "Failed to stop trial.", r.ok ? "success" : "error");
                                },
                                true,
                              )
                            }
                          >
                            Stop Trial
                          </button>
                          <button
                            type="button"
                            className={d.is_list_deleted ? "adm-btn-primary" : "adm-btn-danger"}
                            onClick={() =>
                              askConfirm(
                                d.is_list_deleted ? "Restore account to active list?" : "Remove account from active list?",
                                d.is_list_deleted
                                  ? `Restore ${d.profile.email} back into the Active Directory?`
                                  : `Move ${d.profile.email} to Deleted Accounts (all DB records preserved)?`,
                                async () => {
                                  const r = await fetch("/api/admin/users", {
                                    method: "PATCH",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({
                                      user_id: d.profile.user_id,
                                      list_action: d.is_list_deleted ? "restore" : "archive",
                                    }),
                                  });
                                  showNotice(
                                    r.ok
                                      ? d.is_list_deleted
                                        ? "Account restored to Active Directory."
                                        : "Moved account to Deleted Accounts list."
                                      : "Action failed.",
                                    r.ok ? "success" : "error",
                                  );
                                },
                                !d.is_list_deleted,
                              )
                            }
                          >
                            {d.is_list_deleted ? "Restore" : "Remove"}
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Onboarding & 7-Day Trial Timeline (4 cards) */}
                  <section>
                    <h3 style={{ margin: "0 0 10px", fontSize: 13.5, fontWeight: 700, color: "var(--ink)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <Calendar size={14} /> Onboarding &amp; Trial Timeline
                    </h3>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
                      <div style={{ padding: "12px 13px", borderRadius: 10, border: "1px solid var(--line)", background: "var(--surface-muted)" }}>
                        <span style={{ fontSize: 11, color: "var(--muted)", display: "block" }}>Signed Up</span>
                        <strong style={{ fontSize: 12.5, color: "var(--ink)", display: "block", marginTop: 3 }}>
                          {format_exact_datetime(d.timeline.account_created_at)}
                        </strong>
                        <span style={{ fontSize: 11, color: d.timeline.email_verified_at ? "var(--success)" : "var(--muted)" }}>
                          {d.timeline.email_verified_at ? "Email verified" : "Verification pending"}
                        </span>
                      </div>
                      <div style={{ padding: "12px 13px", borderRadius: 10, border: "1px solid var(--line)", background: "var(--surface-muted)" }}>
                        <span style={{ fontSize: 11, color: "var(--muted)", display: "block" }}>First Mailbox Connected</span>
                        <strong style={{ fontSize: 12.5, color: "var(--ink)", display: "block", marginTop: 3 }}>
                          {d.timeline.first_mailbox_connected_at
                            ? format_exact_datetime(d.timeline.first_mailbox_connected_at)
                            : "Not connected yet"}
                        </strong>
                      </div>
                      <div style={{ padding: "12px 13px", borderRadius: 10, border: "1px solid var(--line)", background: "var(--surface-muted)" }}>
                        <span style={{ fontSize: 11, color: "var(--muted)", display: "block" }}>Current Trial Started</span>
                        <strong style={{ fontSize: 12.5, color: "var(--ink)", display: "block", marginTop: 3 }}>
                          {format_exact_datetime(d.timeline.trial_started_at)}
                        </strong>
                      </div>
                      <div style={{ padding: "12px 13px", borderRadius: 10, border: "1px solid var(--line)", background: "var(--surface-muted)" }}>
                        <span style={{ fontSize: 11, color: "var(--muted)", display: "block" }}>
                          {d.timeline.is_trial_ended ? "Trial Ended" : "Trial Ends"}
                        </span>
                        <strong style={{ fontSize: 12.5, color: d.timeline.is_trial_ended ? "#b83b31" : "var(--ink)", display: "block", marginTop: 3 }}>
                          {format_exact_datetime(d.timeline.trial_ends_at)}
                        </strong>
                        <span style={{ fontSize: 11, color: d.timeline.is_trial_ended ? "#b83b31" : "var(--success)" }}>
                          {d.timeline.is_trial_ended ? "Ended" : format_relative_time(d.timeline.trial_ends_at)}
                        </span>
                      </div>
                    </div>

                    {/* Delivery & Real Variable Cost Incurred Strip */}
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginTop: 10 }}>
                      <div style={{ padding: "11px 13px", borderRadius: 10, border: "1px solid var(--line)" }}>
                        <span style={{ fontSize: 11, color: "var(--muted)", display: "block" }}>Emails Tracked</span>
                        <strong style={{ fontSize: 15, color: "var(--ink)" }}>
                          {format_number(d.delivery_breakdown.total_emails_tracked)}
                        </strong>
                      </div>
                      <div style={{ padding: "11px 13px", borderRadius: 10, border: "1px solid var(--line)" }}>
                        <span style={{ fontSize: 11, color: "var(--muted)", display: "block" }}>WhatsApp Outbox</span>
                        <strong style={{ fontSize: 12.5, color: "var(--ink)" }}>
                          {d.delivery_breakdown.delivered} sent · {d.delivery_breakdown.pending} queued · {d.delivery_breakdown.failed} failed
                        </strong>
                      </div>
                      <div style={{ padding: "11px 13px", borderRadius: 10, border: "1px solid var(--line)" }}>
                        <span style={{ fontSize: 11, color: "var(--muted)", display: "block" }}>Variable Cost Incurred</span>
                        <strong style={{ fontSize: 14, color: "var(--ink)" }}>
                          ₹{userCostRow ? userCostRow.total_cost_inr.toFixed(2) : "0.00"}
                        </strong>
                        {userCostRow && (
                          <span style={{ display: "block", fontSize: 10.5, color: "var(--muted)" }}>
                            AI ₹{userCostRow.ai_cost_inr.toFixed(2)} · WA ₹{userCostRow.whatsapp_cost_inr.toFixed(2)}
                          </span>
                        )}
                      </div>
                    </div>
                  </section>

                  {/* Multi-Session 7-Day Trial History (Older & Newer Sessions Never Overwritten) */}
                  <section>
                    <h3 style={{ margin: "0 0 10px", fontSize: 13.5, fontWeight: 700, color: "var(--ink)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <Clock size={14} /> 7-Day Free Trial Sessions ({d.trial_sessions.length})
                    </h3>
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      {d.trial_sessions.map((ts) => {
                        const aiPct = ts.ai_credits_allocated > 0 ? Math.min(100, Math.round((ts.ai_credits_used / ts.ai_credits_allocated) * 100)) : 0;
                        const waPct = ts.whatsapp_alerts_allocated > 0 ? Math.min(100, Math.round((ts.whatsapp_alerts_used / ts.whatsapp_alerts_allocated) * 100)) : 0;
                        return (
                          <div
                            key={`${ts.session_number}-${ts.starts_at}`}
                            style={{
                              padding: "13px 15px",
                              borderRadius: 12,
                              border: ts.is_current ? "1.5px solid var(--brand-plum)" : "1px solid var(--line)",
                              background: ts.is_current ? "var(--surface)" : "var(--surface-muted)",
                              display: "flex",
                              flexDirection: "column",
                              gap: 9,
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                                <strong style={{ fontSize: 13.5, color: "var(--ink)" }}>
                                  Trial Session #{ts.session_number}
                                </strong>
                                <span
                                  className={`adm-pill ${
                                    ts.is_current && ts.status === "active"
                                      ? "adm-pill-ok"
                                      : ts.status === "archived"
                                        ? "adm-pill-muted"
                                        : "adm-pill-err"
                                  }`}
                                  style={{ fontSize: 10.5 }}
                                >
                                  {ts.is_current ? (ts.status === "active" ? "Current Active" : "Current Ended") : "Archived Record"}
                                </span>
                              </div>
                              <span style={{ fontSize: 11.5, color: "var(--muted)" }}>
                                {format_exact_datetime(ts.starts_at)} → {format_exact_datetime(ts.ends_at)}
                              </span>
                            </div>

                            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
                              <div>
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5 }}>
                                  <span style={{ color: "var(--muted)" }}>AI Summaries Used</span>
                                  <strong>{ts.ai_credits_used} / {ts.ai_credits_allocated}</strong>
                                </div>
                                <div className="adm-bar-track"><div className="adm-bar-fill" style={{ width: `${aiPct}%` }} /></div>
                              </div>
                              <div>
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5 }}>
                                  <span style={{ color: "var(--muted)" }}>WhatsApp Alerts Used</span>
                                  <strong>{ts.whatsapp_alerts_used} / {ts.whatsapp_alerts_allocated}</strong>
                                </div>
                                <div className="adm-bar-track"><div className="adm-bar-fill" style={{ width: `${waPct}%`, background: "var(--info)" }} /></div>
                              </div>
                              <div style={{ fontSize: 11.5, color: "var(--muted)", display: "flex", alignItems: "center" }}>
                                Emails in window: <strong style={{ color: "var(--ink)", marginLeft: 4 }}>{ts.emails_synced_in_window}</strong>
                              </div>
                            </div>

                            {ts.archived_at && (
                              <span style={{ fontSize: 11, color: "var(--muted)" }}>
                                Archived {format_exact_datetime(ts.archived_at)}{ts.archived_by ? ` by ${ts.archived_by}` : ""}
                              </span>
                            )}
                          </div>
                        );
                      })}
                      {d.trial_sessions.length === 0 && (
                        <div style={{ fontSize: 12.5, color: "var(--muted)" }}>No trial sessions recorded yet.</div>
                      )}
                    </div>
                  </section>

                  {/* Connected Mailboxes */}
                  <section>
                    <h3 style={{ margin: "0 0 10px", fontSize: 13.5, fontWeight: 700, color: "var(--ink)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <Mail size={14} /> Connected Mailboxes ({d.mailboxes.length})
                    </h3>
                    {d.mailboxes.length === 0 ? (
                      <div style={{ padding: 14, borderRadius: 10, background: "var(--surface-muted)", fontSize: 12.5, color: "var(--muted)" }}>
                        This user has not connected any mailbox yet.
                      </div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        {d.mailboxes.map((mb) => (
                          <div key={mb.id} style={{ padding: "12px 14px", borderRadius: 10, border: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                            <div>
                              <strong style={{ fontSize: 13, color: "var(--ink)" }}>{mb.email_address}</strong>
                              <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 2 }}>
                                Connected {format_exact_datetime(mb.connected_at)} · Last sync {format_relative_time(mb.last_successful_sync_at)}
                              </div>
                              {mb.last_error_code && (
                                <div style={{ fontSize: 11, color: "#b83b31", marginTop: 2 }}>Error: {mb.last_error_code}</div>
                              )}
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <span className="adm-pill adm-pill-muted">{mb.provider_label}</span>
                              <span className={`adm-pill ${mb.connection_status === "connected" ? "adm-pill-ok" : "adm-pill-err"}`}>
                                {mb.connection_status}
                              </span>
                              <span style={{ fontSize: 11.5, fontWeight: 650, color: "var(--ink)" }}>{mb.email_count} emails</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Landing-Page Feedback & Feature Requests */}
                  <section>
                    <h3 style={{ margin: "0 0 10px", fontSize: 13.5, fontWeight: 700, color: "var(--ink)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <Star size={14} /> Submitted Feedback ({d.feedback.length})
                    </h3>
                    {d.feedback.length === 0 ? (
                      <div style={{ padding: 14, borderRadius: 10, background: "var(--surface-muted)", fontSize: 12.5, color: "var(--muted)" }}>
                        No feedback submitted with this user&apos;s email or connected mailboxes yet.
                      </div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                        {d.feedback.map((fb) => (
                          <div key={fb.id} style={{ padding: "12px 14px", borderRadius: 10, border: "1px solid var(--line)", background: "var(--surface-muted)", display: "flex", flexDirection: "column", gap: 6 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                              <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                                {[1, 2, 3, 4, 5].map((n) => (
                                  <Star key={n} size={13} color={n <= fb.rating ? "#eab308" : "#94a3b8"} fill={n <= fb.rating ? "#eab308" : "none"} />
                                ))}
                                <span className={`adm-pill ${fb.sentiment === "good" ? "adm-pill-ok" : fb.sentiment === "bad" ? "adm-pill-err" : "adm-pill-muted"}`} style={{ marginLeft: 4, textTransform: "capitalize" }}>
                                  {fb.sentiment}
                                </span>
                              </div>
                              <span style={{ fontSize: 11, color: "var(--muted)" }}>
                                {format_exact_datetime(fb.submitted_at)}
                              </span>
                            </div>
                            {fb.tags.length > 0 && (
                              <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                                {fb.tags.map((t) => (
                                  <span key={t} className="adm-pill adm-pill-muted" style={{ fontSize: 10.5 }}>{t}</span>
                                ))}
                              </div>
                            )}
                            {fb.message && (
                              <p style={{ margin: 0, fontSize: 12.5, color: "var(--ink)", whiteSpace: "pre-wrap", lineHeight: 1.45 }}>
                                {fb.message}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    {d.contact_and_preferences.mini_app_interests.length > 0 && (
                      <div style={{ marginTop: 10, fontSize: 12, color: "var(--muted)" }}>
                        Mini-App Votes:{" "}
                        {d.contact_and_preferences.mini_app_interests.map((id) => (
                          <span key={id} className="adm-pill adm-pill-lime" style={{ marginLeft: 5, fontSize: 10.5 }}>{id}</span>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Automation Preferences */}
                  <section>
                    <h3 style={{ margin: "0 0 10px", fontSize: 13.5, fontWeight: 700, color: "var(--ink)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <Sliders size={14} /> Active Preferences &amp; Rules
                    </h3>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      <span className={`adm-pill ${d.contact_and_preferences.pipeline.receive_emails ? "adm-pill-ok" : "adm-pill-err"}`}>
                        Email Sync: {d.contact_and_preferences.pipeline.receive_emails ? "ON" : "OFF"}
                      </span>
                      <span className={`adm-pill ${d.contact_and_preferences.pipeline.use_ai ? "adm-pill-ok" : "adm-pill-err"}`}>
                        Summaries: {d.contact_and_preferences.pipeline.use_ai ? "ON" : "OFF"}
                      </span>
                      <span className={`adm-pill ${d.contact_and_preferences.pipeline.send_whatsapp ? "adm-pill-ok" : "adm-pill-err"}`}>
                        WhatsApp Alerts: {d.contact_and_preferences.pipeline.send_whatsapp ? "ON" : "OFF"}
                      </span>
                      <span className="adm-pill adm-pill-muted">
                        Action Items: {d.contact_and_preferences.include_action_items ? "ON" : "OFF"}
                      </span>
                      <span className="adm-pill adm-pill-muted">
                        Style: {d.contact_and_preferences.summary_style}
                      </span>
                      <span className="adm-pill adm-pill-muted">
                        Digest: {d.contact_and_preferences.digest_schedule} ({d.contact_and_preferences.digest_default_period})
                      </span>
                      <span className="adm-pill adm-pill-muted">
                        Quiet Hours: {d.contact_and_preferences.quiet_hours.enabled ? `${d.contact_and_preferences.quiet_hours.start}–${d.contact_and_preferences.quiet_hours.end}` : "Off"}
                      </span>
                    </div>
                  </section>

                  {/* Credit Ledger */}
                  <section>
                    <h3 style={{ margin: "0 0 8px", fontSize: 13.5, fontWeight: 700, color: "var(--ink)" }}>
                      Recent Credit Ledger ({d.credit_ledger.length})
                    </h3>
                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                      {d.credit_ledger.slice(0, 10).map((row) => (
                        <div key={row.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, padding: "7px 10px", borderRadius: 8, background: "var(--surface-muted)" }}>
                          <span style={{ color: "var(--ink)" }}>{row.reason}</span>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                            <strong style={{ color: row.delta >= 0 ? "var(--success)" : "var(--muted)" }}>
                              {row.delta >= 0 ? `+${row.delta}` : row.delta}
                            </strong>
                            <span style={{ color: "var(--muted)", fontSize: 11 }}>bal {row.balance_after} · {format_relative_time(row.created_at)}</span>
                          </span>
                        </div>
                      ))}
                      {d.credit_ledger.length === 0 && (
                        <div style={{ fontSize: 12, color: "var(--muted)" }}>No ledger entries yet.</div>
                      )}
                    </div>
                  </section>

                  {/* Recent Errors & Moderation Trail */}
                  {(d.recent_errors.length > 0 || d.audit_trail.length > 0) && (
                    <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                      {d.recent_errors.length > 0 && (
                        <div>
                          <h3 style={{ margin: "0 0 8px", fontSize: 13.5, fontWeight: 700, color: "#b83b31" }}>
                            Recent Errors ({d.recent_errors.length})
                          </h3>
                          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                            {d.recent_errors.slice(0, 5).map((err) => (
                              <div key={err.id} style={{ fontSize: 11.5, padding: "8px 10px", borderRadius: 8, background: "rgba(194, 84, 74, 0.08)", border: "1px solid rgba(194, 84, 74, 0.22)" }}>
                                <strong>{err.error_code}</strong> ({err.layer}) · {format_relative_time(err.created_at)}
                                <div style={{ color: "var(--muted)", marginTop: 2 }}>{err.error_message}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {d.audit_trail.length > 0 && (
                        <div>
                          <h3 style={{ margin: "0 0 8px", fontSize: 13.5, fontWeight: 700, color: "var(--ink)" }}>
                            Admin History ({d.audit_trail.length})
                          </h3>
                          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                            {d.audit_trail.slice(0, 8).map((ev) => (
                              <div key={ev.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, padding: "6px 10px", borderRadius: 8, background: "var(--surface-muted)" }}>
                                <span><strong>{ev.action}</strong> {ev.actor_email ? `· ${ev.actor_email}` : ""}</span>
                                <span style={{ color: "var(--muted)" }}>{format_relative_time(ev.created_at)}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </section>
                  )}
                </>
              )}
            </aside>
          </div>
        );
      })()}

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
