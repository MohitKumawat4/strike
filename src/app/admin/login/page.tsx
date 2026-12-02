/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Admin & Super Admin Login with Resend.com 2FA OTP (/admin/login)
 * ═══════════════════════════════════════════════════════════════════════════ */
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, KeyRound, Lock, Mail, ShieldCheck } from "lucide-react";
import { createSupabaseBrowserClient } from "@/database/supabase/browser";

export default function AdminLoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<"credentials" | "otp">("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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

      // Request 6-digit 2FA OTP via Resend.com
      const res = await fetch("/api/admin/auth/request-otp", { method: "POST" });
      const data = (await res.json()) as { challenge_id?: string; message?: string; error?: string };

      if (!res.ok || !data.challenge_id) {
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
    <div
      style={{
        minHeight: "100vh",
        background: "#f4f4f5",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 420,
          background: "#ffffff",
          border: "1px solid #e4e4e7",
          borderRadius: 16,
          padding: 28,
          boxShadow: "0 12px 32px rgba(0,0,0,0.06)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: "#000000",
              color: "#ffffff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <ShieldCheck size={20} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 800, color: "#111" }}>
              Strike Admin Console
            </h1>
            <p style={{ margin: 0, fontSize: "0.82rem", color: "#666" }}>
              Two-factor email verification required
            </p>
          </div>
        </div>

        {error && (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 10,
              background: "#fef2f2",
              border: "1px solid #fecaca",
              color: "#b91c1c",
              fontSize: "0.84rem",
              marginBottom: 14,
            }}
          >
            {error}
          </div>
        )}

        {info && (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 10,
              background: "#f0fdf4",
              border: "1px solid #bbf7d0",
              color: "#166534",
              fontSize: "0.84rem",
              marginBottom: 14,
            }}
          >
            {info}
          </div>
        )}

        {step === "credentials" ? (
          <form onSubmit={handleCredentialsSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: "0.84rem", fontWeight: 600, color: "#111" }}>
              <span>Admin Email</span>
              <div style={{ position: "relative" }}>
                <Mail size={15} style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", color: "#666" }} />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="mohitkumawatwork@gmail.com"
                  style={{ width: "100%", padding: "10px 12px 10px 34px", borderRadius: 10, border: "1px solid #d4d4d8", fontSize: "0.9rem" }}
                />
              </div>
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: "0.84rem", fontWeight: 600, color: "#111" }}>
              <span>Password</span>
              <div style={{ position: "relative" }}>
                <Lock size={15} style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", color: "#666" }} />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  style={{ width: "100%", padding: "10px 12px 10px 34px", borderRadius: 10, border: "1px solid #d4d4d8", fontSize: "0.9rem" }}
                />
              </div>
            </label>

            <button
              type="submit"
              disabled={loading}
              style={{
                marginTop: 4,
                background: "#000000",
                color: "#ffffff",
                border: "none",
                borderRadius: 10,
                padding: "11px 16px",
                fontWeight: 700,
                fontSize: "0.9rem",
                cursor: loading ? "not-allowed" : "pointer",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
              }}
            >
              <span>{loading ? "Checking credentials…" : "Continue to Email OTP"}</span>
              <ArrowRight size={16} />
            </button>
          </form>
        ) : (
          <form onSubmit={handleOtpSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: "0.84rem", fontWeight: 600, color: "#111" }}>
              <span>6-Digit Verification Code</span>
              <div style={{ position: "relative" }}>
                <KeyRound size={15} style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", color: "#666" }} />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="123456"
                  style={{
                    width: "100%",
                    padding: "11px 12px 11px 36px",
                    borderRadius: 10,
                    border: "1px solid #d4d4d8",
                    fontSize: "1.1rem",
                    letterSpacing: "0.25em",
                    fontWeight: 700,
                  }}
                />
              </div>
            </label>

            <button
              type="submit"
              disabled={loading || otp.length !== 6}
              style={{
                background: "#000000",
                color: "#ffffff",
                border: "none",
                borderRadius: 10,
                padding: "11px 16px",
                fontWeight: 700,
                fontSize: "0.9rem",
                cursor: loading ? "not-allowed" : "pointer",
              }}
            >
              {loading ? "Verifying…" : "Verify & Enter Admin Console"}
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
                color: "#555",
                fontSize: "0.82rem",
                cursor: "pointer",
                textDecoration: "underline",
              }}
            >
              Back to email &amp; password
            </button>
          </form>
        )}

        <div style={{ marginTop: 20, textAlign: "center", fontSize: "0.8rem", color: "#666" }}>
          <Link href="/" style={{ color: "#111", textDecoration: "none", fontWeight: 600 }}>
            ← Return to Strike
          </Link>
        </div>
      </div>
    </div>
  );
}
