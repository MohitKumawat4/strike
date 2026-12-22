/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Protected Super Admin & Admin Panel (/admin)
 * Server-enforced RBAC + Resend.com 2FA session check.
 * ═══════════════════════════════════════════════════════════════════════════ */

import localFont from "next/font/local";
import { redirect } from "next/navigation";
import { require_admin_session } from "@/modules/admin/admin-auth.service";
import { AdminConsoleClient } from "./_components/admin-console-client";

const adminFont = localFont({
  src: "../_fonts/geist-latin.woff2",
  display: "swap",
  variable: "--font-dashboard",
});

export default async function AdminPage() {
  const session = await require_admin_session("admin");
  if ("error" in session) {
    redirect("/admin/login");
  }

  return <AdminConsoleClient initialProfile={session.profile} fontVariable={adminFont.variable} />;
}
