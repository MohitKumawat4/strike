/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Top Thin-Strip Bulletin Notice
 *
 * Renders an optional thin announcement bar above the navbar when an active
 * notice is published from the Admin / Super Admin Notice Manager.
 * Hidden completely when no active notice exists.
 * ═══════════════════════════════════════════════════════════════════════════ */
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Info, Wrench, X } from "lucide-react";
import type { SiteNotice } from "@/shared/types";

export function TopNoticeStrip() {
  const [notice, setNotice] = useState<SiteNotice | null>(null);
  const [dismissedId, setDismissedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetch("/api/v1/notices/active")
      .then((res) => (res.ok ? res.json() : { notice: null }))
      .then((data: { notice?: SiteNotice | null }) => {
        if (active && data?.notice) {
          setNotice(data.notice);
        }
      })
      .catch(() => {});

    // Record real privacy-safe visitor telemetry once per page path per session
    try {
      const path = window.location.pathname || "/";
      const key = `strike_visit_${path}`;
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, "1");
        const w = window.innerWidth;
        const device_type = w < 768 ? "mobile" : w < 1200 ? "tablet" : "desktop";
        void fetch("/api/v1/visitors/track", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            path,
            referrer: document.referrer || null,
            device_type,
          }),
        }).catch(() => {});
      }
    } catch {
      // Non-fatal in private browsing modes
    }

    return () => {
      active = false;
    };
  }, []);

  if (!notice || dismissedId === notice.id) return null;

  const isMaintenance = notice.level === "maintenance";
  const isWarning = notice.level === "warning";

  const bg = isMaintenance
    ? "#1f1422"
    : isWarning
    ? "#2c2112"
    : "#111827";
  const accent = isMaintenance ? "#f59e0b" : isWarning ? "#fbbf24" : "#a3e635";

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        width: "100%",
        background: bg,
        color: "#f9fafb",
        borderBottom: "1px solid rgba(255,255,255,0.08)",
        fontSize: "0.8rem",
        lineHeight: 1.4,
        zIndex: 60,
      }}
    >
      <div
        style={{
          maxWidth: 1440,
          margin: "0 auto",
          padding: "7px 16px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", minWidth: 0 }}>
          <span style={{ color: accent, display: "inline-flex", flexShrink: 0 }}>
            {isMaintenance ? (
              <Wrench size={14} />
            ) : isWarning ? (
              <AlertTriangle size={14} />
            ) : (
              <Info size={14} />
            )}
          </span>
          <strong style={{ fontWeight: 600 }}>{notice.title}:</strong>
          <span style={{ color: "rgba(249,250,251,0.88)" }}>{notice.message}</span>
          {notice.cta_label && notice.cta_url && (
            <Link
              href={notice.cta_url}
              style={{
                color: accent,
                fontWeight: 600,
                textDecoration: "underline",
                textUnderlineOffset: 2,
              }}
            >
              {notice.cta_label}
            </Link>
          )}
        </div>
        <button
          type="button"
          onClick={() => setDismissedId(notice.id)}
          aria-label="Dismiss notice"
          style={{
            background: "transparent",
            border: "none",
            color: "rgba(249,250,251,0.7)",
            cursor: "pointer",
            padding: 2,
            display: "inline-flex",
            flexShrink: 0,
          }}
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
