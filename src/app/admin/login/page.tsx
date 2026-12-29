/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Admin & Super Admin Login with Resend.com 2FA OTP (/admin/login)
 * Styled to match Strike's Deep Forest & Electric Lime brand identity.
 * ═══════════════════════════════════════════════════════════════════════════ */
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck } from "lucide-react";
import { createSupabaseBrowserClient } from "@/database/supabase/browser";

export default function AdminLoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<"credentials" | "otp">("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [challengeId, setChallengeId] = useState("");
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function handleCredentialsSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);

    try {
      const supabase = createSupabaseBrowserClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError) {
        setError(signInError.message);
        return;
      }

      const res = await fetch("/api/admin/auth/request-otp", { method: "POST" });
      const data = (await res.json()) as {
        ok?: boolean;
        requires_otp?: boolean;
        challenge_id?: string;
        message?: string;
        error?: string;
      };

      if (!res.ok) {
        setError(data.error || "Could not sign in to the Admin Console.");
        return;
      }

      // Direct password sign-in when Admin 2FA OTP is turned OFF in Admin Settings (default)
      if (data.requires_otp === false && data.ok) {
        router.replace("/admin");
        router.refresh();
        return;
      }

      if (!data.challenge_id) {
        setError(data.error || "Could not send verification code.");
        return;
      }

      setChallengeId(data.challenge_id);
      setInfo(data.message || "Enter the 6-digit code sent to your email.");
      setStep("otp");
    } finally {
      setLoading(false);
    }
  }

  async function handleOtpSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/admin/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challenge_id: challengeId, otp: otp.trim() }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };

      if (!res.ok || !data.ok) {
        setError(data.error || "Invalid verification code.");
        return;
      }

      router.replace("/admin");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: 440, padding: "36px 34px" }}>
        <div className="auth-header-brand" style={{ justifyContent: "space-between", marginBottom: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div className="auth-mark" aria-hidden="true">
              <svg width="16" height="19" viewBox="0 0 28 32" fill="none">
                <path d="M15 1H26L17.5 12H27L9 31L12 19H1L15 1Z" fill="currentColor" />
              </svg>
            </div>
            <span className="auth-brand-name">
              strike<span className="auth-brand-dot">.</span>
            </span>
          </div>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "4px 10px",
              borderRadius: 999,
              background: "#eef3e3",
              border: "1px solid #d5e2bf",
              color: "#3e532b",
              fontSize: "0.72rem",
              fontWeight: 700,
              letterSpacing: "0.04em",
              textTransform: "uppercase",
            }}
          >
            <ShieldCheck size={13} />
            {step === "otp" ? "Admin 2FA" : "Admin Access"}
          </span>
        </div>

        <div style={{ marginBottom: 22 }}>
          <p className="auth-eyebrow" style={{ margin: "0 0 6px", letterSpacing: "0.1em", textTransform: "uppercase" }}>
            Restricted Access
          </p>
          <h1 style={{ margin: "0 0 6px", fontSize: "1.45rem", fontWeight: 750, color: "#1e2821", letterSpacing: "-0.03em" }}>
            {step === "credentials" ? "Admin Command Center" : "Verify Security Code"}
          </h1>
          <p style={{ margin: 0, fontSize: "0.86rem", color: "#5f6a56", lineHeight: 1.5 }}>
            {step === "credentials"
              ? "Sign in with your administrator email and password."
              : "Enter the 6-digit verification code sent to your email to unlock your admin session."}
          </p>
        </div>

        {error && (
          <div
            style={{
              padding: "11px 13px",
              borderRadius: 10,
              background: "#fef2f2",
              border: "1px solid #fecaca",
              color: "#991b1b",
              fontSize: "0.83rem",
              lineHeight: 1.45,
              marginBottom: 16,
            }}
          >
            {error}
          </div>
        )}

        {info && (
          <div
            style={{
              padding: "11px 13px",
              borderRadius: 10,
              background: "#f1f7e8",
              border: "1px solid #cde0b1",
              color: "#2d431e",
              fontSize: "0.83rem",
              lineHeight: 1.45,
              marginBottom: 16,
            }}
          >
            {info}
          </div>
        )}

        {step === "credentials" ? (
          <form onSubmit={handleCredentialsSubmit} style={{ display: "flex", flexDirection: "column", gap: 15 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: "0.82rem", fontWeight: 600, color: "#1e2821" }}>
              <span>Admin Email</span>
              <div style={{ position: "relative" }}>
                <Mail size={15} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#66715c" }} />
                <input
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your admin email"
                  style={{
                    width: "100%",
                    padding: "11px 12px 11px 36px",
                    borderRadius: 10,
                    border: "1px solid #d7ded0",
                    background: "#fafbf7",
                    color: "#1e2821",
                    fontSize: "0.9rem",
                  }}
                />
              </div>
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: "0.82rem", fontWeight: 600, color: "#1e2821" }}>
              <span>Password</span>
              <div style={{ position: "relative" }}>
                <Lock size={15} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#66715c" }} />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  style={{
                    width: "100%",
                    padding: "11px 38px 11px 36px",
                    borderRadius: 10,
                    border: "1px solid #d7ded0",
                    background: "#fafbf7",
                    color: "#1e2821",
                    fontSize: "0.9rem",
                  }}
                />
                {/* Prevent label from refocusing the input when toggling password visibility */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    setShowPassword((v) => !v);
                  }}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  style={{
                    position: "absolute",
                    right: 10,
                    top: "50%",
                    transform: "translateY(-50%)",
                    border: 0,
                    background: "transparent",
                    color: "#66715c",
                    padding: 4,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                  }}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </label>

            <button
              type="submit"
              disabled={loading}
              style={{
                marginTop: 6,
                background: "#1e2821",
                color: "#d6f58a",
                border: "1px solid #1e2821",
                borderRadius: 10,
                padding: "12px 16px",
                fontWeight: 700,
                fontSize: "0.9rem",
                cursor: loading ? "not-allowed" : "pointer",
                opacity: loading ? 0.75 : 1,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
              }}
            >
              <span>{loading ? "Signing in…" : "Sign In to Admin Console"}</span>
              <ArrowRight size={16} />
            </button>
          </form>
        ) : (
          <form onSubmit={handleOtpSubmit} style={{ display: "flex", flexDirection: "column", gap: 15 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: "0.82rem", fontWeight: 600, color: "#1e2821" }}>
              <span>6-Digit Verification Code</span>
              <div style={{ position: "relative" }}>
                <KeyRound size={15} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#66715c" }} />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  autoFocus
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="000000"
                  style={{
                    width: "100%",
                    padding: "12px 12px 12px 38px",
                    borderRadius: 10,
                    border: "1px solid #8eb057",
                    background: "#fafbf7",
                    color: "#1e2821",
                    fontSize: "1.2rem",
                    letterSpacing: "0.32em",
                    fontWeight: 700,
                  }}
                />
              </div>
            </label>

            <button
              type="submit"
              disabled={loading || otp.length !== 6}
              style={{
                background: "#1e2821",
                color: "#d6f58a",
                border: "none",
                borderRadius: 10,
                padding: "12px 16px",
                fontWeight: 700,
                fontSize: "0.9rem",
                cursor: loading || otp.length !== 6 ? "not-allowed" : "pointer",
                opacity: loading || otp.length !== 6 ? 0.6 : 1,
              }}
            >
              {loading ? "Verifying code…" : "Verify & Enter Admin Console"}
            </button>

            <button
              type="button"
              onClick={() => {
                setStep("credentials");
                setOtp("");
                setError(null);
              }}
              style={{
                background: "transparent",
                border: "none",
                color: "#5f6a56",
                fontSize: "0.82rem",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                fontWeight: 600,
              }}
            >
              <ArrowLeft size={14} />
              Back to email &amp; password
            </button>
          </form>
        )}

        <div style={{ marginTop: 22, paddingTop: 16, borderTop: "1px solid #e7ece0", textAlign: "center", fontSize: "0.8rem", color: "#66715c" }}>
          <Link href="/" style={{ color: "#1e2821", textDecoration: "none", fontWeight: 600 }}>
            ← Return to Strike
          </Link>
        </div>
      </div>
    </div>
  );
}
