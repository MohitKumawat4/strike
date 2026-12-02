/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Super Admin & Admin Console UI
 *
 * 100% real database records (zero dummy data). Responsive from 320px mobile
 * to 1920px+ desktop/TV screens. Every destructive or flow-changing action
 * requires a custom <ConfirmModal /> confirmation.
 * ═══════════════════════════════════════════════════════════════════════════ */
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  Bell,
  Building2,
  FileClock,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Shield,
  ShieldAlert,
  Sliders,
  UserCog,
  Users,
} from "lucide-react";
import { ConfirmModal } from "@/app/dashboard/_components/confirm-modal";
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

type AdminTab =
  | "overview"
  | "users"
  | "admins"
  | "error_logs"
  | "notices"
  | "plans"
  | "visitors_logs"
  | "settings";

type AdminUserRow = UserProfile & { subscription: UserSubscription | null };

type OverviewPayload = {
  me: UserProfile;
  stats: {
    total_users: number;
    active_trials: number;
    total_visitors: number;
    visitors_24h: number;
    total_ai_credits_used: number;
    total_whatsapp_sent: number;
    total_errors: number;
  };
  recent_visitors: SiteVisitorRecord[];
  notices: SiteNotice[];
  plans: PlanConfig[];
  audit_logs: AuditLogEntry[];
  change_logs: ChangeLogEntry[];
  company: CompanySettings | null;
  resend_configured: boolean;
};

export function AdminConsoleClient({ initialProfile }: { initialProfile: UserProfile }) {
  const router = useRouter();
  const isSuperAdmin = initialProfile.role === "super_admin";

  const [tab, setTab] = useState<AdminTab>("overview");
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [admins, setAdmins] = useState<UserProfile[]>([]);
  const [errorLogs, setErrorLogs] = useState<AdminErrorLogItem[]>([]);
  const [selectedClientId, setSelectedClientId] = useState("");
  const [selectedSeverity, setSelectedSeverity] = useState("all");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Forms
  const [noticeForm, setNoticeForm] = useState({ title: "", message: "", level: "info" });
  const [broadcastForm, setBroadcastForm] = useState({
    audience: "all_users",
    target_user_id: "",
    type: "system",
    title: "",
    body: "",
  });
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [changelogForm, setChangelogForm] = useState({ version: "", title: "", public_notes: "" });
  const [companyForm, setCompanyForm] = useState({
    company_name: "Strike",
    support_email: "mohitkumawatwork@gmail.com",
    privacy_url: "/privacy",
    terms_url: "/terms",
    maintenance_mode: false,
    maintenance_message: "",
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

  const loadAll = useCallback(async () => {
    const [ovRes, uRes] = await Promise.all([
      fetch("/api/admin/overview"),
      fetch("/api/admin/users"),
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
        });
      }
    }
    if (uRes.ok) {
      const ud = (await uRes.json()) as { users: AdminUserRow[] };
      setUsers(ud.users || []);
    }
    if (isSuperAdmin) {
      const aRes = await fetch("/api/admin/admins");
      if (aRes.ok) {
        const ad = (await aRes.json()) as { admins: UserProfile[] };
        setAdmins(ad.admins || []);
      }
    }
  }, [isSuperAdmin]);

  const loadErrorLogs = useCallback(async () => {
    const qs = new URLSearchParams();
    if (selectedClientId) qs.set("user_id", selectedClientId);
    if (selectedSeverity !== "all") qs.set("severity", selectedSeverity);
    const res = await fetch(`/api/admin/error-logs?${qs.toString()}`);
    if (res.ok) {
      const data = (await res.json()) as { logs: AdminErrorLogItem[] };
      setErrorLogs(data.logs || []);
    }
  }, [selectedClientId, selectedSeverity]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (tab === "error_logs") {
      void loadErrorLogs();
    }
  }, [tab, loadErrorLogs]);

  function askConfirm(title: string, description: string, onConfirm: () => Promise<void>, destructive = false) {
    setConfirmState({ open: true, title, description, destructive, onConfirm });
  }

  async function runConfirmedAction() {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.onConfirm();
      setConfirmState(null);
      await loadAll();
    } finally {
      setConfirmBusy(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/auth/logout", { method: "POST" });
    router.replace("/admin/login");
  }

  const allNavItems: Array<{ key: AdminTab; label: string; icon: typeof LayoutDashboard; superOnly?: boolean }> = [
    { key: "overview", label: "Overview", icon: LayoutDashboard },
    { key: "users", label: "Users", icon: Users },
    { key: "admins", label: "Admins", icon: UserCog, superOnly: true },
    { key: "error_logs", label: "Client Error Logs", icon: ShieldAlert },
    { key: "notices", label: "Notices & Inbox", icon: Megaphone },
    { key: "plans", label: "Trial & Plans", icon: Sliders },
    { key: "visitors_logs", label: "Visitors & Audit", icon: FileClock },
    { key: "settings", label: "Company & Settings", icon: Building2 },
  ];
  const navItems = allNavItems.filter((item) => !item.superOnly || isSuperAdmin);

  return (
    <div style={{ minHeight: "100vh", background: "#f4f4f5", color: "#111111" }}>
      {/* Top Bar */}
      <header style={{ background: "#000000", color: "#ffffff", borderBottom: "1px solid #27272a" }}>
        <div
          style={{
            maxWidth: 1536,
            margin: "0 auto",
            padding: "14px 20px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Shield size={18} style={{ color: "#a3e635" }} />
            <strong>Strike {isSuperAdmin ? "Super Admin" : "Admin"} Console</strong>
            <span style={{ fontSize: "0.75rem", padding: "2px 8px", borderRadius: 999, background: "#27272a", color: "#e4e4e7" }}>
              {initialProfile.email}
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              askConfirm("Sign out of Admin Console?", "Your 2FA admin session will be closed.", handleLogout, true)
            }
            style={{
              background: "#27272a",
              color: "#ffffff",
              border: "none",
              borderRadius: 8,
              padding: "7px 12px",
              fontSize: "0.82rem",
              fontWeight: 600,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <LogOut size={14} /> Sign Out
          </button>
        </div>
      </header>

      {/* Main Responsive Shell */}
      <div
        style={{
          maxWidth: 1536,
          margin: "0 auto",
          padding: "20px",
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 20,
          alignItems: "start",
        }}
      >
        {/* Navigation Bar */}
        <nav
          aria-label="Admin navigation"
          style={{
            background: "#ffffff",
            border: "1px solid #e4e4e7",
            borderRadius: 14,
            padding: 10,
            display: "flex",
            flexDirection: "column",
            gap: 4,
          }}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "none",
                  background: active ? "#000000" : "transparent",
                  color: active ? "#ffffff" : "#27272a",
                  fontWeight: active ? 700 : 500,
                  fontSize: "0.88rem",
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <Icon size={16} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Active Panel */}
        <main style={{ gridColumn: "span 4", minWidth: 0, display: "flex", flexDirection: "column", gap: 16 }}>
          {statusMessage && (
            <div style={{ padding: "10px 14px", borderRadius: 10, background: "#ecfdf5", border: "1px solid #a7f3d0", color: "#065f46", fontSize: "0.86rem" }}>
              {statusMessage}
            </div>
          )}

          {/* 1. OVERVIEW */}
          {tab === "overview" && overview && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 14 }}>
              {[
                ["Total Users", overview.stats.total_users],
                ["Active 7-Day Trials", overview.stats.active_trials],
                ["Total Visitors", overview.stats.total_visitors],
                ["Visitors (24h)", overview.stats.visitors_24h],
                ["AI Credits Used", overview.stats.total_ai_credits_used],
                ["WhatsApp Alerts Sent", overview.stats.total_whatsapp_sent],
                ["Logged Errors", overview.stats.total_errors],
                ["Resend 2FA", overview.resend_configured ? "Connected" : "Awaiting Key"],
              ].map(([label, val]) => (
                <div key={String(label)} style={{ background: "#ffffff", border: "1px solid #e4e4e7", borderRadius: 14, padding: 18 }}>
                  <div style={{ fontSize: "0.78rem", color: "#666", fontWeight: 600 }}>{label}</div>
                  <div style={{ fontSize: "1.45rem", fontWeight: 800, marginTop: 6 }}>{String(val)}</div>
                </div>
              ))}
            </div>
          )}

          {/* 2. USERS */}
          {tab === "users" && (
            <div style={{ background: "#ffffff", border: "1px solid #e4e4e7", borderRadius: 14, padding: 18, overflowX: "auto" }}>
              <h2 style={{ margin: "0 0 12px", fontSize: "1.1rem" }}>Users ({users.length})</h2>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.84rem" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid #e4e4e7", textAlign: "left", color: "#555" }}>
                    <th style={{ padding: "8px 6px" }}>Name &amp; Email</th>
                    <th style={{ padding: "8px 6px" }}>Role / Status</th>
                    <th style={{ padding: "8px 6px" }}>AI Credits</th>
                    <th style={{ padding: "8px 6px" }}>WhatsApp</th>
                    <th style={{ padding: "8px 6px" }}>Last Login</th>
                    <th style={{ padding: "8px 6px" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.user_id} style={{ borderBottom: "1px solid #f4f4f5" }}>
                      <td style={{ padding: "10px 6px" }}>
                        <strong>{u.full_name || "—"}</strong>
                        <div style={{ color: "#666", fontSize: "0.78rem" }}>{u.email}</div>
                      </td>
                      <td style={{ padding: "10px 6px" }}>
                        {u.role} · <strong>{u.status}</strong>
                      </td>
                      <td style={{ padding: "10px 6px" }}>
                        {u.subscription ? `${u.subscription.ai_credits_used} / ${u.subscription.ai_credits_allocated}` : "—"}
                      </td>
                      <td style={{ padding: "10px 6px" }}>
                        {u.subscription ? `${u.subscription.whatsapp_alerts_used} / ${u.subscription.whatsapp_alerts_allocated}` : "—"}
                      </td>
                      <td style={{ padding: "10px 6px", color: "#666" }}>
                        {u.last_login_at ? new Date(u.last_login_at).toLocaleString() : "Never"}
                      </td>
                      <td style={{ padding: "10px 6px", display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          onClick={() =>
                            askConfirm(
                              "Grant +50 AI Credits?",
                              `Add 50 bonus Smart Summary credits to ${u.email}?`,
                              async () => {
                                await fetch("/api/admin/users", {
                                  method: "PATCH",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ user_id: u.user_id, bonus_ai_credits: 50 }),
                                });
                                setStatusMessage(`Granted +50 AI credits to ${u.email}.`);
                              },
                            )
                          }
                          style={{ padding: "4px 8px", borderRadius: 6, border: "1px solid #d4d4d8", background: "#fff", cursor: "pointer", fontSize: "0.76rem" }}
                        >
                          +50 Credits
                        </button>
                        {u.role !== "super_admin" && (
                          <button
                            type="button"
                            onClick={() =>
                              askConfirm(
                                u.status === "active" ? "Suspend user?" : "Reactivate user?",
                                `Change account status for ${u.email}?`,
                                async () => {
                                  await fetch("/api/admin/users", {
                                    method: "PATCH",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({
                                      user_id: u.user_id,
                                      status: u.status === "active" ? "suspended" : "active",
                                    }),
                                  });
                                  setStatusMessage(`Updated status for ${u.email}.`);
                                },
                                u.status === "active",
                              )
                            }
                            style={{ padding: "4px 8px", borderRadius: 6, border: "1px solid #d4d4d8", background: "#fff", cursor: "pointer", fontSize: "0.76rem" }}
                          >
                            {u.status === "active" ? "Suspend" : "Activate"}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 3. SUPER ADMIN ONLY: ADMIN MANAGEMENT */}
          {tab === "admins" && isSuperAdmin && (
            <div style={{ background: "#ffffff", border: "1px solid #e4e4e7", borderRadius: 14, padding: 18, display: "flex", flexDirection: "column", gap: 16 }}>
              <div>
                <h2 style={{ margin: "0 0 6px", fontSize: "1.1rem" }}>Admin Management (Super Admin Only)</h2>
                <p style={{ margin: 0, fontSize: "0.84rem", color: "#666" }}>
                  Promote registered users to Admin or revoke their access. Admins cannot create or remove other Admins.
                </p>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <input
                  type="email"
                  value={newAdminEmail}
                  onChange={(e) => setNewAdminEmail(e.target.value)}
                  placeholder="Registered user email to promote to Admin"
                  style={{ flex: "1 1 240px", padding: "9px 12px", borderRadius: 8, border: "1px solid #d4d4d8" }}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newAdminEmail.trim()) return;
                    askConfirm(
                      "Promote user to Admin?",
                      `Grant Admin access (with 2FA OTP required) to ${newAdminEmail.trim()}?`,
                      async () => {
                        const res = await fetch("/api/admin/admins", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ email: newAdminEmail.trim(), action: "promote" }),
                        });
                        const d = (await res.json()) as { error?: string };
                        setStatusMessage(res.ok ? `Promoted ${newAdminEmail.trim()} to Admin.` : d.error || "Failed.");
                        if (res.ok) setNewAdminEmail("");
                      },
                    );
                  }}
                  style={{ padding: "9px 16px", borderRadius: 8, background: "#000", color: "#fff", border: "none", fontWeight: 600, cursor: "pointer" }}
                >
                  Add Admin
                </button>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {admins.map((a) => (
                  <div key={a.user_id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 14px", borderRadius: 10, border: "1px solid #e4e4e7", flexWrap: "wrap", gap: 8 }}>
                    <div>
                      <strong>{a.email}</strong> <span style={{ fontSize: "0.75rem", padding: "2px 7px", borderRadius: 999, background: "#f4f4f5" }}>{a.role}</span>
                      <div style={{ fontSize: "0.78rem", color: "#666" }}>Status: {a.status} · Last login: {a.last_login_at ? new Date(a.last_login_at).toLocaleString() : "Never"}</div>
                    </div>
                    {a.role !== "super_admin" && (
                      <button
                        type="button"
                        onClick={() =>
                          askConfirm(
                            "Remove Admin access?",
                            `Demote ${a.email} back to a regular user and revoke their admin session?`,
                            async () => {
                              await fetch("/api/admin/admins", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ email: a.email, action: "demote" }),
                              });
                              setStatusMessage(`Removed admin access for ${a.email}.`);
                            },
                            true,
                          )
                        }
                        style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid #fecaca", background: "#fef2f2", color: "#b91c1c", fontWeight: 600, cursor: "pointer", fontSize: "0.8rem" }}
                      >
                        Remove Admin
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4. PER-CLIENT DUAL-VIEW ERROR LOGS */}
          {tab === "error_logs" && (
            <div style={{ background: "#ffffff", border: "1px solid #e4e4e7", borderRadius: 14, padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: "1.1rem" }}>Per-Client Error Logs (Plain + Technical)</h2>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <select
                    value={selectedClientId}
                    onChange={(e) => setSelectedClientId(e.target.value)}
                    style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid #d4d4d8", fontSize: "0.84rem" }}
                  >
                    <option value="">All Clients</option>
                    {users.map((u) => (
                      <option key={u.user_id} value={u.user_id}>
                        {u.email}
                      </option>
                    ))}
                  </select>
                  <select
                    value={selectedSeverity}
                    onChange={(e) => setSelectedSeverity(e.target.value)}
                    style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid #d4d4d8", fontSize: "0.84rem" }}
                  >
                    <option value="all">All Severities</option>
                    <option value="error">Error</option>
                    <option value="warning">Warning</option>
                    <option value="info">Info</option>
                  </select>
                </div>
              </div>

              {errorLogs.length === 0 ? (
                <p style={{ color: "#666", fontSize: "0.88rem" }}>No real error logs match this filter.</p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {errorLogs.map((log) => (
                    <div key={log.id} style={{ border: "1px solid #e4e4e7", borderRadius: 10, padding: 14 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 6 }}>
                        <strong>
                          [{log.severity.toUpperCase()}] {log.error_code} · <span style={{ color: "#555", fontWeight: 500 }}>{log.user_email}</span>
                        </strong>
                        <span style={{ fontSize: "0.76rem", color: "#666" }}>{new Date(log.occurred_at).toLocaleString()}</span>
                      </div>
                      <p style={{ margin: "0 0 8px", fontSize: "0.86rem", color: "#111" }}>
                        <strong>Plain Summary:</strong> {log.plain_summary}
                      </p>
                      <details style={{ fontSize: "0.8rem", color: "#444" }}>
                        <summary style={{ cursor: "pointer", fontWeight: 600 }}>Technical Details ({log.layer})</summary>
                        <pre style={{ marginTop: 8, padding: 10, borderRadius: 8, background: "#f4f4f5", overflowX: "auto", fontSize: "0.76rem" }}>
                          {JSON.stringify({ message: log.error_message, details: log.technical_details }, null, 2)}
                        </pre>
                      </details>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 5. NOTICES & CLIENT APP INBOX BROADCAST */}
          {tab === "notices" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))", gap: 16 }}>
              <div style={{ background: "#ffffff", border: "1px solid #e4e4e7", borderRadius: 14, padding: 18, display: "flex", flexDirection: "column", gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Top Navbar Bulletin Strip</h2>
                <input
                  placeholder="Short title (e.g. Scheduled Maintenance)"
                  value={noticeForm.title}
                  onChange={(e) => setNoticeForm({ ...noticeForm, title: e.target.value })}
                  style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #d4d4d8" }}
                />
                <textarea
                  placeholder="Notice message shown in the thin top strip"
                  rows={3}
                  value={noticeForm.message}
                  onChange={(e) => setNoticeForm({ ...noticeForm, message: e.target.value })}
                  style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #d4d4d8" }}
                />
                <select
                  value={noticeForm.level}
                  onChange={(e) => setNoticeForm({ ...noticeForm, level: e.target.value })}
                  style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #d4d4d8" }}
                >
                  <option value="info">Info</option>
                  <option value="warning">Warning</option>
                  <option value="maintenance">Maintenance</option>
                </select>
                <button
                  type="button"
                  onClick={() =>
                    askConfirm("Publish top bulletin notice?", `Show "${noticeForm.title}" at the top of the navbar for all visitors and users?`, async () => {
                      await fetch("/api/admin/notices", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ ...noticeForm, is_active: true }),
                      });
                      setNoticeForm({ title: "", message: "", level: "info" });
                      setStatusMessage("Published top navbar bulletin notice.");
                    })
                  }
                  style={{ padding: "9px 14px", borderRadius: 8, background: "#000", color: "#fff", border: "none", fontWeight: 600, cursor: "pointer" }}
                >
                  Publish Notice
                </button>

                {(overview?.notices || []).map((n) => (
                  <div key={n.id} style={{ padding: 10, borderRadius: 8, border: "1px solid #e4e4e7", fontSize: "0.82rem", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <div>
                      <strong>{n.title}</strong> ({n.is_active ? "Active" : "Off"})
                      <div style={{ color: "#666" }}>{n.message}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        askConfirm(n.is_active ? "Turn off notice?" : "Turn on notice?", `Toggle "${n.title}"?`, async () => {
                          await fetch("/api/admin/notices", {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ id: n.id, is_active: !n.is_active }),
                          });
                        })
                      }
                      style={{ padding: "4px 8px", borderRadius: 6, border: "1px solid #d4d4d8", background: "#fff", cursor: "pointer" }}
                    >
                      {n.is_active ? "Disable" : "Enable"}
                    </button>
                  </div>
                ))}
              </div>

              <div style={{ background: "#ffffff", border: "1px solid #e4e4e7", borderRadius: 14, padding: 18, display: "flex", flexDirection: "column", gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: "1.05rem", display: "flex", alignItems: "center", gap: 6 }}>
                  <Bell size={16} /> Send to Client App Inbox
                </h2>
                <select
                  value={broadcastForm.audience}
                  onChange={(e) => setBroadcastForm({ ...broadcastForm, audience: e.target.value })}
                  style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #d4d4d8" }}
                >
                  <option value="all_users">All Users</option>
                  <option value="trial_users">All 7-Day Trial Users</option>
                  <option value="single_user">Specific User</option>
                </select>
                {broadcastForm.audience === "single_user" && (
                  <select
                    value={broadcastForm.target_user_id}
                    onChange={(e) => setBroadcastForm({ ...broadcastForm, target_user_id: e.target.value })}
                    style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #d4d4d8" }}
                  >
                    <option value="">Select a client…</option>
                    {users.map((u) => (
                      <option key={u.user_id} value={u.user_id}>{u.email}</option>
                    ))}
                  </select>
                )}
                <select
                  value={broadcastForm.type}
                  onChange={(e) => setBroadcastForm({ ...broadcastForm, type: e.target.value })}
                  style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #d4d4d8" }}
                >
                  <option value="system">Update</option>
                  <option value="maintenance">Maintenance</option>
                  <option value="plan">Plan Reminder</option>
                  <option value="offer">Offer</option>
                </select>
                <input
                  placeholder="Notification title"
                  value={broadcastForm.title}
                  onChange={(e) => setBroadcastForm({ ...broadcastForm, title: e.target.value })}
                  style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #d4d4d8" }}
                />
                <textarea
                  placeholder="Plain-English message for the client's App Inbox"
                  rows={3}
                  value={broadcastForm.body}
                  onChange={(e) => setBroadcastForm({ ...broadcastForm, body: e.target.value })}
                  style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #d4d4d8" }}
                />
                <button
                  type="button"
                  onClick={() =>
                    askConfirm("Send App Inbox notification?", `Deliver "${broadcastForm.title}" to ${broadcastForm.audience.replace("_", " ")}?`, async () => {
                      const res = await fetch("/api/admin/notifications", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify(broadcastForm),
                      });
                      const d = (await res.json()) as { sent_count?: number };
                      setStatusMessage(`Delivered notification to ${d.sent_count ?? 0} user(s).`);
                      setBroadcastForm({ audience: "all_users", target_user_id: "", type: "system", title: "", body: "" });
                    })
                  }
                  style={{ padding: "9px 14px", borderRadius: 8, background: "#000", color: "#fff", border: "none", fontWeight: 600, cursor: "pointer" }}
                >
                  Send Notification
                </button>
              </div>
            </div>
          )}

          {/* 6. TRIAL & PLAN LIMITS */}
          {tab === "plans" && overview && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14 }}>
              {overview.plans.map((plan) => (
                <div key={plan.code} style={{ background: "#ffffff", border: "1px solid #e4e4e7", borderRadius: 14, padding: 18 }}>
                  <h3 style={{ margin: "0 0 6px" }}>{plan.name}</h3>
                  <div style={{ fontSize: "0.8rem", color: "#666", marginBottom: 12 }}>
                    Code: <code>{plan.code}</code> · {plan.price_display}
                  </div>
                  <div style={{ fontSize: "0.86rem", display: "flex", flexDirection: "column", gap: 6 }}>
                    <div>Duration: <strong>{plan.duration_days} days</strong></div>
                    <div>AI Credits: <strong>{plan.ai_credit_limit}</strong></div>
                    <div>WhatsApp Alerts: <strong>{plan.whatsapp_alert_limit}</strong></div>
                    <div>Daily AI Cap: <strong>{plan.daily_ai_cap}/day</strong></div>
                    <div>Max Mailboxes: <strong>{plan.max_mailboxes}</strong></div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      askConfirm(
                        `Increase ${plan.name} AI Credits by +50?`,
                        `Update ${plan.name} AI credit limit from ${plan.ai_credit_limit} to ${plan.ai_credit_limit + 50} for new signups?`,
                        async () => {
                          await fetch("/api/admin/plans", {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              code: plan.code,
                              duration_days: plan.duration_days,
                              ai_credit_limit: plan.ai_credit_limit + 50,
                              whatsapp_alert_limit: plan.whatsapp_alert_limit,
                              daily_ai_cap: plan.daily_ai_cap,
                              max_mailboxes: plan.max_mailboxes,
                            }),
                          });
                          setStatusMessage(`Updated ${plan.name} AI credit limit.`);
                        },
                      )
                    }
                    style={{ marginTop: 12, padding: "7px 12px", borderRadius: 8, border: "1px solid #d4d4d8", background: "#fff", fontWeight: 600, cursor: "pointer", fontSize: "0.8rem" }}
                  >
                    +50 AI Credits Default
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* 7. VISITORS, AUDIT LOGS & CHANGE LOGS */}
          {tab === "visitors_logs" && overview && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={{ background: "#ffffff", border: "1px solid #e4e4e7", borderRadius: 14, padding: 18 }}>
                <h2 style={{ margin: "0 0 10px", fontSize: "1.05rem", display: "flex", alignItems: "center", gap: 6 }}>
                  <Activity size={16} /> Recent Real Visitors ({overview.stats.total_visitors} total)
                </h2>
                {overview.recent_visitors.length === 0 ? (
                  <p style={{ color: "#666", fontSize: "0.86rem" }}>No visits recorded yet.</p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: "0.82rem" }}>
                    {overview.recent_visitors.map((v) => (
                      <div key={v.id} style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #f4f4f5", paddingBottom: 6 }}>
                        <span><strong>{v.path}</strong> ({v.device_type})</span>
                        <span style={{ color: "#666" }}>{new Date(v.visited_at).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div style={{ background: "#ffffff", border: "1px solid #e4e4e7", borderRadius: 14, padding: 18 }}>
                <h2 style={{ margin: "0 0 10px", fontSize: "1.05rem" }}>Audit Logs</h2>
                <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: "0.82rem" }}>
                  {overview.audit_logs.map((log) => (
                    <div key={log.id} style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #f4f4f5", paddingBottom: 6, flexWrap: "wrap", gap: 8 }}>
                      <span><strong>{log.action}</strong> · {log.actor_email || "system"} ({log.actor_role}) → {log.target_type}</span>
                      <span style={{ color: "#666" }}>{new Date(log.created_at).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ background: "#ffffff", border: "1px solid #e4e4e7", borderRadius: 14, padding: 18, display: "flex", flexDirection: "column", gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Change Logs</h2>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <input placeholder="Version (e.g. v2.0.0)" value={changelogForm.version} onChange={(e) => setChangelogForm({ ...changelogForm, version: e.target.value })} style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #d4d4d8" }} />
                  <input placeholder="Release title" value={changelogForm.title} onChange={(e) => setChangelogForm({ ...changelogForm, title: e.target.value })} style={{ flex: 1, padding: "8px 10px", borderRadius: 8, border: "1px solid #d4d4d8" }} />
                </div>
                <textarea placeholder="Release notes" rows={2} value={changelogForm.public_notes} onChange={(e) => setChangelogForm({ ...changelogForm, public_notes: e.target.value })} style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #d4d4d8" }} />
                <button
                  type="button"
                  onClick={() =>
                    askConfirm("Publish change log?", `Publish ${changelogForm.version}: ${changelogForm.title}?`, async () => {
                      await fetch("/api/admin/settings", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify(changelogForm),
                      });
                      setChangelogForm({ version: "", title: "", public_notes: "" });
                      setStatusMessage("Published change log entry.");
                    })
                  }
                  style={{ alignSelf: "flex-start", padding: "8px 14px", borderRadius: 8, background: "#000", color: "#fff", border: "none", fontWeight: 600, cursor: "pointer" }}
                >
                  Publish Release Note
                </button>
                {overview.change_logs.map((c) => (
                  <div key={c.id} style={{ padding: 10, borderRadius: 8, border: "1px solid #e4e4e7", fontSize: "0.84rem" }}>
                    <strong>{c.version} — {c.title}</strong>
                    <div style={{ color: "#555", marginTop: 4 }}>{c.public_notes}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 8. COMPANY & SYSTEM SETTINGS */}
          {tab === "settings" && (
            <div style={{ background: "#ffffff", border: "1px solid #e4e4e7", borderRadius: 14, padding: 18, display: "flex", flexDirection: "column", gap: 12, maxWidth: 640 }}>
              <h2 style={{ margin: 0, fontSize: "1.1rem" }}>Company &amp; System Settings</h2>
              <input value={companyForm.company_name} onChange={(e) => setCompanyForm({ ...companyForm, company_name: e.target.value })} placeholder="Company name" style={{ padding: "9px 12px", borderRadius: 8, border: "1px solid #d4d4d8" }} />
              <input value={companyForm.support_email} onChange={(e) => setCompanyForm({ ...companyForm, support_email: e.target.value })} placeholder="Support email" style={{ padding: "9px 12px", borderRadius: 8, border: "1px solid #d4d4d8" }} />
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.88rem", fontWeight: 600 }}>
                <input type="checkbox" checked={companyForm.maintenance_mode} onChange={(e) => setCompanyForm({ ...companyForm, maintenance_mode: e.target.checked })} />
                Enable Maintenance Mode
              </label>
              {isSuperAdmin ? (
                <button
                  type="button"
                  onClick={() =>
                    askConfirm(
                      "Save company settings?",
                      companyForm.maintenance_mode
                        ? "Maintenance mode is enabled. Save these global settings?"
                        : "Save updated company profile settings?",
                      async () => {
                        await fetch("/api/admin/settings", {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify(companyForm),
                        });
                        setStatusMessage("Saved company settings.");
                      },
                      companyForm.maintenance_mode,
                    )
                  }
                  style={{ alignSelf: "flex-start", padding: "9px 16px", borderRadius: 8, background: "#000", color: "#fff", border: "none", fontWeight: 600, cursor: "pointer" }}
                >
                  Save Settings
                </button>
              ) : (
                <p style={{ fontSize: "0.82rem", color: "#666" }}>Only Super Admin can edit global company settings.</p>
              )}
            </div>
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
