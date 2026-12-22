/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Coming Soon Mini Apps Hub (Repurposed from templates-tab.tsx)
 *
 * Showcases upcoming focused Mini Apps built on Strike's email stream with
 * "Coming Soon" badges and a real "Notify Me" interest toggle persisted to
 * `user_settings.notification_preferences.mini_app_interests`.
 * Zero fake data, zero admin/internal leaks.
 * ═══════════════════════════════════════════════════════════════════════════ */
"use client";

import { useState } from "react";
import {
  Bell,
  BellRing,
  Blocks,
  Check,
  Clock,
  KeyRound,
  Package,
  Receipt,
  Reply,
  UserCheck,
} from "lucide-react";
import { createSupabaseBrowserClient } from "@/database/supabase/browser";
import { saveUserSettings } from "@/database/user-settings";
import type { UserSettings } from "../dashboard-shell";

type MiniAppDefinition = {
  id: string;
  name: string;
  tagline: string;
  icon: typeof Receipt;
  highlights: string[];
};

const UPCOMING_MINI_APPS: MiniAppDefinition[] = [
  {
    id: "bill_radar",
    name: "Bill & Subscription Radar",
    tagline: "Never get surprised by an auto-debit, EMI, or forgotten renewal again.",
    icon: Receipt,
    highlights: [
      "Spots recurring bills, credit card dues, and SaaS renewals automatically",
      "Shows your upcoming monthly spend in one clean view",
      "Sends a polite WhatsApp reminder 48 hours before payment due dates",
    ],
  },
  {
    id: "travel_delivery",
    name: "Travel & Delivery Tracker",
    tagline: "Every flight, train PNR, hotel booking, and parcel in one live timeline.",
    icon: Package,
    highlights: [
      "Extracts booking codes, boarding times, and check-in details",
      "Tracks order confirmations and out-for-delivery updates",
      "Keeps your itinerary one tap away on WhatsApp",
    ],
  },
  {
    id: "otp_vault",
    name: "OTP Quick-Vault",
    tagline: "Instant, clutter-free verification codes without digging through your inbox.",
    icon: KeyRound,
    highlights: [
      "Highlights time-sensitive login and banking verification codes",
      "One-tap copy inside your dashboard",
      "Automatically clears expired codes after 10 minutes",
    ],
  },
  {
    id: "lead_followup",
    name: "Client Follow-Up Radar",
    tagline: "Stay on top of important client inquiries, proposals, and deadlines.",
    icon: UserCheck,
    highlights: [
      "Flags important client or business emails awaiting your reply",
      "Sends a gentle nudge if a VIP thread sits unanswered for 24 hours",
      "Built for freelancers, founders, and busy professionals",
    ],
  },
  {
    id: "reply_drafts",
    name: "One-Tap Reply Drafts",
    tagline: "Approve short, natural email replies right from Strike or WhatsApp.",
    icon: Reply,
    highlights: [
      "Suggests crisp 1–2 sentence replies tailored to each email",
      "Always asks your approval before sending anything",
      "Saves hours of typing repetitive acknowledgements",
    ],
  },
];

export function MiniAppsTab({
  userSettings,
  onUpdateUserSettings,
}: {
  userSettings: UserSettings | null;
  onUpdateUserSettings?: (updates: Partial<UserSettings>) => void;
}) {
  const [interests, setInterests] = useState<string[]>(userSettings?.mini_app_interests || []);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  async function toggleInterest(app: MiniAppDefinition) {
    setSavingId(app.id);
    const exists = interests.includes(app.id);
    const nextInterests = exists
      ? interests.filter((id) => id !== app.id)
      : [...interests, app.id];

    try {
      const supabase = createSupabaseBrowserClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { error } = await saveUserSettings(supabase, {
        user_id: user.id,
        notification_preferences: {
          mini_app_interests: nextInterests,
        },
        updated_at: new Date().toISOString(),
      });

      if (!error) {
        setInterests(nextInterests);
        onUpdateUserSettings?.({ mini_app_interests: nextInterests });
        setToast(
          exists
            ? `Removed early-access notification for ${app.name}.`
            : `You're on the early-access list for ${app.name}!`,
        );
        setTimeout(() => setToast(null), 3200);
      }
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Hero Banner */}
      <section
        style={{
          padding: "24px 26px",
          borderRadius: 16,
          background: "var(--forest, #1e2821)",
          color: "#f2f6ec",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 18,
          boxShadow: "0 14px 36px rgba(30, 40, 33, 0.14)",
        }}
      >
        <div style={{ maxWidth: 680 }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: "0.72rem",
              fontWeight: 700,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              padding: "4px 10px",
              borderRadius: 999,
              background: "rgba(214, 245, 138, 0.16)",
              color: "#d6f58a",
              marginBottom: 10,
            }}
          >
            <Blocks size={13} /> Coming Soon to Strike
          </span>
          <h1 style={{ margin: "0 0 6px", fontSize: "1.55rem", fontWeight: 750, letterSpacing: "-0.025em", color: "#ffffff" }}>
            Strike Mini Apps
          </h1>
          <p style={{ margin: 0, fontSize: "0.9rem", color: "rgba(242, 246, 236, 0.8)", lineHeight: 1.55 }}>
            Focused, lightweight tools that turn your everyday emails into instant trackers and reminders — right inside Strike and WhatsApp. Tap <strong>Notify Me</strong> on any Mini App below so we build your favorites first.
          </p>
        </div>
        <div
          style={{
            padding: "12px 16px",
            borderRadius: 12,
            background: "rgba(255, 255, 255, 0.06)",
            border: "1px solid rgba(255, 255, 255, 0.12)",
            fontSize: "0.82rem",
            color: "#d6f58a",
            fontWeight: 650,
          }}
        >
          {interests.length} Mini App{interests.length === 1 ? "" : "s"} requested
        </div>
      </section>

      {toast && (
        <div
          style={{
            padding: "10px 14px",
            borderRadius: 10,
            background: "var(--priority-surface)",
            border: "1px solid var(--priority-line)",
            color: "var(--ink)",
            fontSize: "0.84rem",
            fontWeight: 600,
          }}
        >
          {toast}
        </div>
      )}

      {/* Bento Grid of Upcoming Mini Apps */}
      <section
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
          gap: 16,
        }}
      >
        {UPCOMING_MINI_APPS.map((app) => {
          const Icon = app.icon;
          const requested = interests.includes(app.id);
          const busy = savingId === app.id;
          return (
            <article
              key={app.id}
              style={{
                background: "var(--surface)",
                border: `1px solid ${requested ? "var(--brand-plum)" : "var(--line)"}`,
                borderRadius: 14,
                padding: 20,
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: 16,
                boxShadow: "var(--card-shadow)",
              }}
            >
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 12 }}>
                  <div
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 10,
                      background: "var(--tint-rose-bg)",
                      color: "var(--tint-rose-icon)",
                      display: "grid",
                      placeItems: "center",
                    }}
                  >
                    <Icon size={18} />
                  </div>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      padding: "3px 9px",
                      borderRadius: 999,
                      background: "var(--surface-muted)",
                      color: "var(--muted)",
                    }}
                  >
                    <Clock size={11} /> Coming Soon
                  </span>
                </div>

                <h2 style={{ margin: "0 0 6px", fontSize: "1.02rem", fontWeight: 700, color: "var(--ink)" }}>
                  {app.name}
                </h2>
                <p style={{ margin: "0 0 14px", fontSize: "0.84rem", color: "var(--muted)", lineHeight: 1.5 }}>
                  {app.tagline}
                </p>

                <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 7 }}>
                  {app.highlights.map((h) => (
                    <li key={h} style={{ display: "flex", alignItems: "flex-start", gap: 7, fontSize: "0.8rem", color: "var(--ink)", lineHeight: 1.45 }}>
                      <Check size={14} style={{ color: "var(--success)", flexShrink: 0, marginTop: 2 }} />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void toggleInterest(app)}
                className={requested ? "primary-button" : "secondary-button"}
                style={{
                  width: "100%",
                  padding: "9px 14px",
                  borderRadius: 9,
                  fontSize: "0.82rem",
                  fontWeight: 700,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 7,
                }}
              >
                {requested ? <BellRing size={14} /> : <Bell size={14} />}
                <span>
                  {busy
                    ? "Saving…"
                    : requested
                      ? "Notifying You First ✓"
                      : "Notify Me When Ready"}
                </span>
              </button>
            </article>
          );
        })}
      </section>
    </div>
  );
}
