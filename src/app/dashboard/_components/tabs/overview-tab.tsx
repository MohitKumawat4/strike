/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Account & Plan Tab (Repurposed from overview-tab.tsx)
 *
 * Clean, user-only hub for:
 *  - Profile Name & Email
 *  - 7-Day Free Trial (150 Processed Emails) + Coming Soon Monthly & Top-Up Packs
 *  - Appearance (Light / Dark theme)
 *  - Change Password (guarded by <ConfirmModal />)
 *  - Sign Out (guarded by <ConfirmModal />)
 * Zero admin data, zero token prices, zero AI credit system jargon.
 * ═══════════════════════════════════════════════════════════════════════════ */
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "@/app/theme-provider";
import {
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Moon,
  PlusCircle,
  Sparkles,
  Sun,
  User,
} from "lucide-react";
import { createSupabaseBrowserClient } from "@/database/supabase/browser";
import { ConfirmModal } from "../confirm-modal";
import type { ClientPlanSummary } from "./home-status-tab";
import { DEFAULT_FREE_TRIAL_CONFIG } from "@/shared/credits";

export function AccountPlanTab({
  email,
  initialFullName,
}: {
  email: string;
  initialFullName: string;
}) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();

  const [fullName, setFullName] = useState(initialFullName);
  const [savingName, setSavingName] = useState(false);
  const [plan, setPlan] = useState<ClientPlanSummary | null>(null);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);

  const [signOutModalOpen, setSignOutModalOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    void fetch("/api/v1/plan", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { plan?: ClientPlanSummary } | null) => {
        if (active && data?.plan) setPlan(data.plan);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function handleSaveName(e: React.FormEvent) {
    e.preventDefault();
    if (!fullName.trim()) return;
    setSavingName(true);
    setFeedback(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.updateUser({
        data: { full_name: fullName.trim() },
      });
      if (error) throw error;
      setFeedback({ kind: "ok", text: "Updated your display name." });
      router.refresh();
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Could not update name." });
    } finally {
      setSavingName(false);
    }
  }

  function requestPasswordChange(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (newPassword.length < 6) {
      setFeedback({ kind: "err", text: "New password must be at least 6 characters." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ kind: "err", text: "Passwords do not match." });
      return;
    }
    setPasswordModalOpen(true);
  }

  async function executePasswordChange() {
    setChangingPassword(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword("");
      setConfirmPassword("");
      setFeedback({ kind: "ok", text: "Your password has been updated." });
    } catch (err) {
      setFeedback({ kind: "err", text: err instanceof Error ? err.message : "Could not update password." });
    } finally {
      setChangingPassword(false);
      setPasswordModalOpen(false);
    }
  }

  async function executeSignOut() {
    setSigningOut(true);
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    router.replace("/");
    router.refresh();
  }

  const emailsUsed = plan?.emails_used ?? 0;
  const emailLimit = plan?.email_limit ?? DEFAULT_FREE_TRIAL_CONFIG.ai_credit_limit;
  const usagePct = plan?.usage_percent ?? 0;
  const daysLeft = plan?.days_remaining ?? DEFAULT_FREE_TRIAL_CONFIG.duration_days;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <style>{`
        .ap-grid { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 16px; align-items: start; }
        .ap-col-7 { grid-column: span 7; display: flex; flex-direction: column; gap: 16px; min-width: 0; }
        .ap-col-5 { grid-column: span 5; display: flex; flex-direction: column; gap: 16px; min-width: 0; }
        .ap-card { background: var(--surface); border: 1px solid var(--line); border-radius: 14px; padding: 20px; box-shadow: var(--card-shadow); display: flex; flex-direction: column; gap: 14px; }
        .ap-input { width: 100%; padding: 9px 12px; border-radius: 9px; border: 1px solid var(--field-border); background: var(--field); color: var(--ink); font-size: 0.86rem; }
        @media (max-width: 1024px) {
          .ap-col-7, .ap-col-5 { grid-column: span 12; }
        }
      `}</style>

      <div>
        <h1 style={{ margin: 0, fontSize: "1.45rem", fontWeight: 750, letterSpacing: "-0.02em", color: "var(--ink)" }}>
          Account &amp; Plan
        </h1>
        <p style={{ margin: "3px 0 0", fontSize: "0.86rem", color: "var(--muted)" }}>
          Manage your profile, 7-day free trial status, appearance, and account security.
        </p>
      </div>

      {feedback && (
        <div
          style={{
            padding: "10px 14px",
            borderRadius: 10,
            fontSize: "0.84rem",
            fontWeight: 600,
            background: feedback.kind === "ok" ? "var(--priority-surface)" : "rgba(194, 84, 74, 0.12)",
            border: `1px solid ${feedback.kind === "ok" ? "var(--priority-line)" : "rgba(194, 84, 74, 0.35)"}`,
            color: feedback.kind === "ok" ? "var(--ink)" : "#b83b31",
          }}
        >
          {feedback.text}
        </div>
      )}

      <div className="ap-grid">
        {/* Left: Plan & Upcoming Subscription + Profile */}
        <div className="ap-col-7">
          {/* Active 7-Day Free Trial Card */}
          <section className="ap-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
              <div>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: "0.72rem", fontWeight: 700, padding: "3px 9px", borderRadius: 999, background: "var(--surface-pill)", color: "var(--brand-plum)", textTransform: "uppercase" }}>
                  <Sparkles size={11} /> Active Plan
                </span>
                <h2 style={{ margin: "8px 0 2px", fontSize: "1.15rem", fontWeight: 750, color: "var(--ink)" }}>
                  {plan?.name || "7-Day Free Trial"}
                </h2>
                <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--muted)" }}>
                  {daysLeft} day{daysLeft === 1 ? "" : "s"} remaining · Spam &amp; promotions filtered free
                </p>
              </div>
              <Link
                href="/pricing"
                className="secondary-button"
                style={{ padding: "7px 12px", borderRadius: 8, fontSize: "0.8rem", fontWeight: 650, textDecoration: "none" }}
              >
                View Plans
              </Link>
            </div>

            <div style={{ padding: 14, borderRadius: 10, background: "var(--surface-muted)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.84rem", marginBottom: 8 }}>
                <strong style={{ color: "var(--ink)" }}>{emailsUsed} / {emailLimit} processed emails used</strong>
                <span style={{ color: "var(--muted)" }}>{Math.max(0, emailLimit - emailsUsed)} left</span>
              </div>
              <div style={{ height: 8, borderRadius: 999, background: "var(--line)", overflow: "hidden" }}>
                <div style={{ width: `${usagePct}%`, height: "100%", borderRadius: 999, background: "var(--brand-plum)" }} />
              </div>
            </div>

            {/* Upcoming Monthly & Top-Up Cards (Coming Soon) */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}>
              <div style={{ padding: 14, borderRadius: 10, border: "1px solid var(--line)", background: "var(--canvas)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: 6 }}>
                  <strong style={{ fontSize: "0.86rem", color: "var(--ink)" }}>Monthly Plan</strong>
                  <span style={{ fontSize: "0.68rem", fontWeight: 700, padding: "2px 7px", borderRadius: 999, background: "var(--surface-muted)", color: "var(--muted)", display: "inline-flex", alignItems: "center", gap: 3 }}>
                    <Clock size={10} /> Coming Soon
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: "0.78rem", color: "var(--muted)", lineHeight: 1.45 }}>
                  Monthly subscription with multi-mailbox support. Pricing &amp; email allowance coming soon.
                </p>
              </div>

              <div style={{ padding: 14, borderRadius: 10, border: "1px solid var(--line)", background: "var(--canvas)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: 6 }}>
                  <strong style={{ fontSize: "0.86rem", color: "var(--ink)", display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <PlusCircle size={14} /> Email Top-Up Packs
                  </strong>
                  <span style={{ fontSize: "0.68rem", fontWeight: 700, padding: "2px 7px", borderRadius: 999, background: "var(--surface-muted)", color: "var(--muted)", display: "inline-flex", alignItems: "center", gap: 3 }}>
                    <Clock size={10} /> Coming Soon
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: "0.78rem", color: "var(--muted)", lineHeight: 1.45 }}>
                  Add extra processed emails whenever you have a busy month — no rollover lock-in.
                </p>
              </div>
            </div>
          </section>

          {/* Profile Form */}
          <form className="ap-card" onSubmit={handleSaveName}>
            <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 700, color: "var(--ink)", display: "inline-flex", alignItems: "center", gap: 7 }}>
              <User size={16} /> Your Profile
            </h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
              <div>
                <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 650, color: "var(--muted)", marginBottom: 5 }}>
                  Display Name
                </label>
                <input className="ap-input" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your name" />
              </div>
              <div>
                <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 650, color: "var(--muted)", marginBottom: 5 }}>
                  Account Email
                </label>
                <input className="ap-input" value={email} disabled style={{ opacity: 0.7 }} />
              </div>
            </div>
            <button
              type="submit"
              className="primary-button"
              disabled={savingName}
              style={{ alignSelf: "flex-start", padding: "8px 16px", borderRadius: 9, fontSize: "0.82rem", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <CheckCircle2 size={14} />
              <span>{savingName ? "Saving…" : "Save Profile"}</span>
            </button>
          </form>
        </div>

        {/* Right: Appearance + Change Password + Sign Out */}
        <div className="ap-col-5">
          <section className="ap-card">
            <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 700, color: "var(--ink)" }}>Appearance</h2>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <button
                type="button"
                className={resolvedTheme !== "dark" ? "primary-button" : "secondary-button"}
                onClick={() => setTheme("light")}
                style={{ padding: "10px 12px", borderRadius: 9, fontSize: "0.82rem", fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7 }}
              >
                <Sun size={15} /> Light Mode
              </button>
              <button
                type="button"
                className={resolvedTheme === "dark" ? "primary-button" : "secondary-button"}
                onClick={() => setTheme("dark")}
                style={{ padding: "10px 12px", borderRadius: 9, fontSize: "0.82rem", fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7 }}
              >
                <Moon size={15} /> Dark Mode
              </button>
            </div>
          </section>

          <form className="ap-card" onSubmit={requestPasswordChange}>
            <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 700, color: "var(--ink)", display: "inline-flex", alignItems: "center", gap: 7 }}>
              <KeyRound size={16} /> Change Password
            </h2>
            <div>
              <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 650, color: "var(--muted)", marginBottom: 5 }}>
                New Password
              </label>
              <div style={{ position: "relative" }}>
                <input
                  type={showNewPassword ? "text" : "password"}
                  className="ap-input"
                  style={{ paddingRight: 38 }}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 6 characters"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((v) => !v)}
                  aria-label={showNewPassword ? "Hide new password" : "Show new password"}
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
                    display: "inline-flex",
                    alignItems: "center",
                  }}
                >
                  {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.78rem", fontWeight: 650, color: "var(--muted)", marginBottom: 5 }}>
                Confirm New Password
              </label>
              <div style={{ position: "relative" }}>
                <input
                  type={showConfirmPassword ? "text" : "password"}
                  className="ap-input"
                  style={{ paddingRight: 38 }}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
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
                    display: "inline-flex",
                    alignItems: "center",
                  }}
                >
                  {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
            <button
              type="submit"
              className="secondary-button"
              disabled={!newPassword || !confirmPassword}
              style={{ alignSelf: "flex-start", padding: "8px 14px", borderRadius: 9, fontSize: "0.82rem", fontWeight: 650 }}
            >
              Update Password
            </button>
          </form>

          <section className="ap-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <div>
                <strong style={{ display: "block", fontSize: "0.9rem", color: "var(--ink)" }}>Sign out of Strike</strong>
                <span style={{ fontSize: "0.78rem", color: "var(--muted)" }}>Close your session on this device</span>
              </div>
              <button
                type="button"
                className="secondary-button"
                onClick={() => setSignOutModalOpen(true)}
                style={{ padding: "8px 14px", borderRadius: 8, fontSize: "0.82rem", fontWeight: 650, color: "#b83b31", display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                <LogOut size={14} /> Sign Out
              </button>
            </div>
          </section>
        </div>
      </div>

      <ConfirmModal
        isOpen={passwordModalOpen}
        title="Update account password?"
        description="Your Strike login password will be changed immediately."
        confirmLabel="Update Password"
        cancelLabel="Cancel"
        isLoading={changingPassword}
        onConfirm={() => void executePasswordChange()}
        onClose={() => setPasswordModalOpen(false)}
      />

      <ConfirmModal
        isOpen={signOutModalOpen}
        title="Sign out of Strike?"
        description="You will be returned to the home page and need to sign in again."
        confirmLabel="Sign Out"
        cancelLabel="Cancel"
        isDestructive={true}
        isLoading={signingOut}
        onConfirm={() => void executeSignOut()}
        onClose={() => setSignOutModalOpen(false)}
      />
    </div>
  );
}
