<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Strike V2 — Project Engineering & Product Rules

All future web and mobile (React Native) development in this repository MUST follow these rules without exception.

## 1. Zero Developer Information Leakage (Client UI)
- **Never** expose internal providers, libraries, database names, AI model names, or architecture jargon in any client-facing page, tooltip, toast, or error message.
- Forbidden client-visible terms: `Gemini`, `OpenAI`, `Supabase`, `PostgreSQL`, `RLS`, `Resend`, `GCP`, `Pub/Sub`, `Heuristic`, `JSON`, `Raw Snippet`, `Outbox`, `Cron`, `Webhook`, `Tokens`, `Latency`.
- **Never** render raw JSON objects or a "Snippet / Raw" developer tab in the client dashboard.

## 2. Plain, Everyday English Everywhere
- Use simple, friendly, everyday English across all client pages, emails, WhatsApp messages, and notifications so every user segment can understand and use the app effortlessly.
- Use plain terms: "Smart Summary" (not "AI Triage"), "Auto-Filter" (not "Heuristic Pre-Filter"), "Sync" (not "Ingestion"), "Alerts" (not "Outbox Dispatch").

## 3. Single-Purpose Client Modules & Zero Duplication
- Each client dashboard route has **one** clear responsibility:
  - `/dashboard` — Account status, trial countdown, AI credit & WhatsApp usage bars, quick actions (**no duplicate email list**).
  - `/dashboard/emails` — The **only** place to browse, search, filter, and read emails (with unlimited date-range + cursor pagination; never hardcode a 100-item cap).
  - `/dashboard/notifications` — App Inbox for messages from Strike (maintenance, plan reminders, offers).
  - `/dashboard/automation` — WhatsApp number, 24h status, AI/WhatsApp/Filter ON/OFF toggles, VIP senders & ignored words.
  - `/dashboard/accounts` — Connected Gmail mailboxes (connect, sync, disconnect).
  - `/dashboard/account` — Profile, 7-day trial / plan details, credit history, password change, sign out.
- **No public Error Logs:** Error logs belong **exclusively** in `/admin/error-logs` (filterable by client, with both Plain Summary and Technical Details).
- **No route redirect loops or duplicate routes:** Enforce strict one-way redirects in `src/proxy.ts` with open-redirect protection on `?next=`.

## 4. Mandatory Custom Confirmation Modals
- **Never** use `window.alert()`, `window.confirm()`, or `window.prompt()`.
- Sign-in requires **no** confirmation prompt.
- Every action that holds significant authority or changes system flow MUST open a custom UI `<ConfirmModal />` ("Confirm / Cancel"):
  - Enabling/disabling AI summaries, WhatsApp alerts, or auto-filter
  - Stopping/pausing the system or maintenance mode
  - Logging out, changing password, disconnecting a Gmail account
  - Creating/removing Admins, suspending users, modifying plan limits, broadcasting notices

## 5. Zero Fake or Dummy Data
- Never seed or render fake error logs, simulated metrics, placeholder visitor counts, or fabricated prices.
- Upcoming paid tiers on `/pricing` MUST display **"Pricing Coming Soon"** until real pricing is approved.

## 6. Strict RBAC & Resend.com 2FA OTP
- Three roles enforced in both PostgreSQL RLS and Next.js server routes/middleware: `super_admin`, `admin`, `user`.
- Initial Super Admin: `mohitkumawatwork@gmail.com`.
- Only `super_admin` may create, suspend, or remove `admin` accounts. No `admin` can create/remove admins or touch a `super_admin`.
- Both `super_admin` and `admin` MUST pass **Resend.com Email OTP 2FA** before accessing `/admin/*` or `/api/admin/*`.

## 7. WhatsApp Delivery Integrity & Clean Typography
- Check the 24-hour window state **before** updating it. Do **not** send a 5-email digest on every inbound `"Hi"` when the window is already open.
- **Never send the same email twice:** Enforce DB-level deduplication on `delivery_outbox(user_id, message_id)` across both real-time alerts and reopened-window digests.
- Every WhatsApp message and clean email view MUST pass through the shared sanitizer (`src/shared/email-sanitizer.ts`) to strip invisible Unicode spacers (`\u034f`, `\u200b`, `\ufeff`, etc.), image/CID placeholders, long tracking URLs, divider spam, and collapse consecutive blank lines to at most one (`\n\n`).

## 8. React Native (Google Play Store) Reusability Boundary
- All pure TypeScript business logic, domain types, Zod schemas, email sanitizer, credit/trial math, and typed REST client helpers MUST live in `src/shared/` with **zero** `next/*`, DOM (`window`/`document`), or Node-only (`node:*`) imports.
- All client-facing API routes (`/api/v1/*`) MUST support both Supabase session cookies (Web) and `Authorization: Bearer <jwt>` (React Native).

## 9. Full-Spectrum Responsiveness
- Every page (Landing, Pricing, Auth, Client Dashboard, Admin Panel) MUST be responsive from **320px mobile** through **tablet**, **desktop**, and **1920px+ ultrawide/TV screens** (using readable max-width containers on large displays).

