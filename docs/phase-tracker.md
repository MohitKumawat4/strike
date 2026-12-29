# Strike — Architecture Restructuring & Cleanup Phase Tracker

**Objective:** Reshape Strike into a clean, modular, Object-Oriented checkpoint-based architecture. Enable seamless layer bypass and telemetry, pluggable dashboard features ("comment this feature" standard), administrative PIN gate (`4002`), AI token and cost metrics (USD & INR), section demarcation comments, and a smooth landing page loader.

---

## 📊 High-Level Phase Overview

| Phase | Focus Area | Status | Progress |
| :--- | :--- | :--- | :--- |
| **Phase 1** | Dead Code Pruning & Type Consolidation | ✅ Completed | 7 / 7 Tasks |
| **Phase 2** | Checkpoint Pipeline & Bypass Telemetry | ✅ Completed | 8 / 8 Tasks |
| **Phase 3** | AI Metrics, Token Usage & Financial Telemetry | ✅ Completed | 6 / 6 Tasks |
| **Phase 4** | Dashboard Feature Registry & Admin PIN Gate (`4002`) | ✅ Completed | 8 / 8 Tasks |
| **Phase 5** | Long-File Demarcation Standard & Landing Page Loader | ✅ Completed | 6 / 6 Tasks |
| **Phase 6** | End-to-End Verification & Quality Gates | ✅ Completed | 5 / 5 Tasks |

---

## 📋 Granular Task Breakdown

### Phase 1 — Dead Code Pruning & Type Consolidation ✅
- [x] **1.1** Remove orphaned queue file: `src/workers/queue.ts` (dead `pg-boss` wrapper).
- [x] **1.2** Remove dummy pass-through: `src/webhooks/google-pubsub.ts`.
- [x] **1.3** Prune empty module directories: `src/modules/accounts/`, `src/modules/auth/`, `src/modules/jobs/`, `src/modules/dashboard/`.
- [x] **1.4** Prune dead AI provider & routing shells: `src/modules/ai/providers/`, `src/modules/ai/routing/model-router.ts`, `src/modules/ai/token-cost/token-usage.ts`.
- [x] **1.5** Consolidate active domain types (`DashboardCounts`) into `src/common/types/domain.ts`.
- [x] **1.6** Reorganize `src/modules/ai/` — flattened `prompts/` into cohesive sibling modules (`ai.client.ts`, `triage.ts`, `summary.ts`).
- [x] **1.7** Run type check (`npx tsc --noEmit`) — 0 errors confirmed.

### Phase 2 — Checkpoint Pipeline & Bypass Telemetry ✅
- [x] **2.1** Define `IPipelineCheckpoint` interface and `PipelineContext` in `src/modules/pipeline/pipeline.types.ts`.
- [x] **2.2** Encapsulate Pre-Filtration into `FiltrationCheckpoint` with bypass condition checks.
- [x] **2.3** Encapsulate AI Triage into `AiTriageCheckpoint` with graceful fallback on model failure/disable.
- [x] **2.4** Encapsulate AI Summarization into `AiSummaryCheckpoint` with bypass handling.
- [x] **2.5** Encapsulate Outbound Delivery into `DeliveryCheckpoint` (supporting WhatsApp/Email notification).
- [x] **2.6** Implement `PipelineOrchestrator` chain-of-responsibility runner with forward handoff logic.
- [x] **2.7** Connect bypass logging: emit structured `CHECKPOINT_BYPASSED` and `STAGE_RECOVERED_AND_BYPASSED` events to `error_logs` table via `layer-logger.ts`.
- [x] **2.8** Update job processor worker (`src/modules/processing/pipeline.ts`) to use `PipelineOrchestrator`.

### Phase 3 — AI Metrics, Token Usage & Financial Telemetry ✅
- [x] **3.1** Update `ai.client.ts` to capture token usage (`promptTokenCount`, `candidatesTokenCount`, `totalTokenCount`) from Gemini API responses.
- [x] **3.2** Create token and cost calculation utility with support for USD ($0.075 / $0.30 per 1M tokens) and INR (₹87 per USD).
- [x] **3.3** Record invocation counts and token metrics in database / telemetry store.
- [x] **3.4** Create API endpoint `/api/admin/ai-metrics` to aggregate total invokes, token volume, and financial cost.
- [x] **3.5** Build AI Telemetry glassmorphic metric cards for the Error Logs tab (Invokes, Tokens, Cost in $ & ₹).
- [x] **3.6** Add breakdown by model and task (Triage vs Summarization).

### Phase 4 — Dashboard Feature Registry & Admin PIN Gate (`4002`) ✅
- [x] **4.1** Create `feature-registry.ts` defining `DashboardFeatureDefinition` interface and active feature list.
- [x] **4.2** Refactor each tab into an independent feature module under `src/app/dashboard/_components/features/` (Overview, Messages, Accounts, Processing, Analytics, Templates, Settings, ErrorLogs).
- [x] **4.3** Refactor `dashboard-shell.tsx` and `search-palette.tsx` to dynamically render from `ACTIVE_DASHBOARD_FEATURES`.
- [x] **4.4** Verify the "comment this feature" standard: commenting out any feature cleanly removes it from UI, nav, and search without crashes.
- [x] **4.5** Build `PinGateModal` component with 4-box input, auto-focus, backspace, and shake animation on invalid entry.
- [x] **4.6** Secure the Error Logs feature with PIN `4002`, persisting unlock status in `sessionStorage`.
- [x] **4.7** Wire bypass error logs and AI metrics cards inside `error-logs.feature.tsx`.
- [x] **4.8** Add graceful fallback route redirection if a protected or commented-out tab is accessed directly.

### Phase 5 — Long-File Demarcation Standard & Landing Page Loader ✅
- [x] **5.1** Insert `/* ══════ The [Feature] starts here ══════ */` and `/* ══════ The [Feature] ends here ══════ */` delimiters into `pipeline-orchestrator.ts` and checkpoints.
- [x] **5.2** Insert delimiters into `src/modules/ai/ai.client.ts`, `triage.ts`, and `summary.ts`.
- [x] **5.3** Insert delimiters into `src/app/dashboard/_components/dashboard-shell.tsx` and feature files.
- [x] **5.4** Insert delimiters into `src/app/_components/landing-experience.tsx`.
- [x] **5.5** Build `landing-loader.tsx` with Strike lightning logo pulse, progress counter, and smooth asset preloading.
- [x] **5.6** Integrate loader into `src/app/page.tsx` with smooth Framer Motion `AnimatePresence` fade transition.

### Phase 6 — End-to-End Verification & Quality Gates ✅
- [x] **6.1** Run `npx tsc --noEmit` and confirm 0 TypeScript compiler errors.
- [x] **6.2** Run `npm test` and verify crypto, AI, Pub/Sub, and pipeline tests pass.
- [x] **6.3** Test checkpoint bypass behavior: toggle AI off and confirm payload forwards to delivery with telemetry logged.
- [x] **6.4** Test PIN gate (`4002`): test invalid PIN rejection and valid PIN unlock.
- [x] **6.5** Test landing page loader and verify zero visual popping / layout shift.

### Phase 7 — Filtration Heuristics Optimization ✅
- [x] **7.1** Verify native Gmail machine learning label extraction (`labelIds`) is active in `normalizeGmailMessage`.
- [x] **7.2** Expand `preFilterEmail` in `src/modules/email/rules/pre-filter.ts` to identify automated senders via regex (`no-reply`, `system`, etc.).
- [x] **7.3** Connect `FiltrationCheckpoint` dropped emails to the `PipelineOrchestrator` telemetry via `recordBypass`.
- [x] **7.4** Verify `filter_unwanted` user control propagates from Dashboard Settings to `FiltrationCheckpoint`.

---

## Strike V2 — Mainstream Launch & Mobile-Ready Roadmap

**Objective:** Elevate Strike into a mainstream consumer-ready web application (with React Native / Play Store reusability baked in), featuring a generous 7-day Free Trial & AI Credit system, a full Super Admin (`mohitkumawatwork@gmail.com`) and Admin panel with Resend.com 2FA OTP, single-purpose plain-English Client Dashboard with zero dev leaks, unlimited date-based email browsing, custom confirmation modals, Landing + `/pricing` pages, and a reliable, deduplicated WhatsApp delivery engine.

**Reference Specifications:**
- [AGENTS.md](../AGENTS.md) — Permanent Strike V2 Engineering & Product Rules
- [architecture-and-mobile-reuse.md](./architecture-and-mobile-reuse.md) — Web + React Native Shared Core & Dual-Auth API
- [admin-and-rbac-spec.md](./admin-and-rbac-spec.md) — Super Admin / Admin RBAC, Resend 2FA OTP & Admin Modules
- [product-and-billing-spec.md](./product-and-billing-spec.md) — 7-Day Free Trial, AI Credits, Client Dashboard, Pricing & WhatsApp Overhaul

| Phase | Focus Area | Status |
| :--- | :--- | :--- |
| **V2 Phase 0** | Project Rules (`AGENTS.md`) & Master V2 Architecture / Specs | Completed |
| **V2 Phase 1** | Shared Core (`src/shared/`), V2 Database Schema, RBAC & Route Guards | Completed |
| **V2 Phase 2** | WhatsApp 24h Window Fix, Strict DB Deduplication & Email Sanitizer | Completed |
| **V2 Phase 3** | 7-Day Free Trial (150 AI / 100 WA), AI Credit Ledger & Usage Alerts | Completed |
| **V2 Phase 4** | Client Dashboard V2, Unlimited Date Email Browser, App Inbox, Bulletin Strip & `/pricing` | Completed |
| **V2 Phase 5** | Super Admin & Admin Panel + Resend.com 2FA OTP + Per-Client Error Logs | Completed |
| **V2 Phase 6** | E2E Verification, Zero-Dev-Leak Audit, Responsive QA (Mobile → TV) & Mobile Handoff | Completed |

---

## Strike V2 — Production Launch & Gap-Closure To-Do Checklist

Track every remaining technical, infrastructure, and verification gap required to take Strike from `feat/v2-admin-pricing` to a full-scale public launch. Check off each item as it is cleared.

### P0 — Launch Blockers (Must Clear Before Public Users)

#### 1. AI Provider (Bedrock Gateway — Claude Haiku 5.5) & Token Verification
- [x] **AI-1** Wire SoftMorphic Amazon Bedrock Gateway (`claude-haiku-5-5`, `$0.10/$0.50` per 1M) as primary provider in `src/modules/ai/ai.client.ts` & `src/modules/ai/token-metrics.ts` (direct Anthropic / Gemini / OpenAI fallbacks)
- [x] **AI-2** Update `strike_finish_job` in Supabase to persist real `input_tokens` & `output_tokens` into `ai_results`
- [x] **AI-3** Add live `BEDROCK_API_KEY` (default `claude-haiku-5-5` via `https://softmorphic.com/api/bedrock`) to `.env.local` *(sync to Vercel in `HOST-1`)*
- [x] **AI-4** Verified live Claude Haiku 5.5 JSON triage (`174` in / `159` out tokens, `₹0.0084` cost) — real token counts & INR/USD spend ready for Admin **Expenses & Profit** tab

#### 2. SMTP Server (Auth & Admin 2FA Emails)
- [x] **SMTP-1** Add `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` to `src/config/server-env.ts` & `.env.example`
- [x] **SMTP-2** Create Hostinger mailbox `strike@mohitkumawat.in` (SPF, DKIM, MX, DMARC live on Hostinger DNS) and add `SMTP_*` env vars to `.env.local` *(sync to Vercel in `HOST-1`)*
- [x] **SMTP-3** Wire `nodemailer` SMTP transport into `src/modules/admin/admin-auth.service.ts` for Admin 2FA OTP emails (SMTP primary, Resend fallback)
- [x] **SMTP-4** Configure the same SMTP credentials in **Supabase Dashboard → Authentication → SMTP Settings** (removes 2 emails/hr free limit)
- [x] **SMTP-5** Set a strong 64-char `ADMIN_2FA_SECRET` in `.env.local` *(sync to Vercel in `HOST-1`)*
- [x] **SMTP-6** Verified live Hostinger SMTP (`smtp.hostinger.com:465`) & Supabase Auth `/auth/v1/otp` (`HTTP 200`) email delivery to `mohitkumawatwork@gmail.com`

#### 3. Subdomain Hosting & DNS (`strike.mohitkumawat.in`)
- [x] **HOST-1** Pushed all 10 V2 Config env vars (`BEDROCK_API_KEY`, `BEDROCK_GATEWAY_URL`, `BEDROCK_MODEL`, `SMTP_*`, `ADMIN_2FA_SECRET`, `NEXT_PUBLIC_SENTRY_DSN`) to Vercel project `mohitkumawatwork-9373/strike` (`production`, `preview`, `development`) *(add `SENTRY_AUTH_TOKEN` later for source map uploads)*
- [x] **HOST-2** Configure `strike.mohitkumawat.in` DNS CNAME + preserve `jewellery`, `www`, `@`, `santrams`, and Hostinger email records, and switch `mohitkumawat.in` nameservers cleanly to Hostinger
- [x] **HOST-3** Verify HTTPS/SSL certificate is active on `https://strike.mohitkumawat.in` (`HTTP/2 200`, `/api/health` healthy)
- [x] **HOST-4** Updated **Supabase → Auth → URL Configuration** (`Site URL` & `Redirect URLs`) to `https://strike.mohitkumawat.in/**`
- [x] **HOST-5** Updated `GOOGLE_OAUTH_REDIRECT_URI` to `https://strike.mohitkumawat.in/api/auth/google/callback` on Vercel (`production`, `preview`; `development` kept on `localhost:3000`)

#### 4. Google Cloud Console OAuth Verification (Remove Red "Unverified App" Warning)
- [x] **GGL-1** Publish Privacy Policy with mandatory *Google API Services User Data Policy (Limited Use)* disclosure (`src/app/privacy/page.tsx`)
- [x] **GGL-2** Verify domain ownership of `mohitkumawat.in` in **Google Search Console** (`sc-domain:mohitkumawat.in` verified via Hostinger TXT record)
- [x] **GGL-3** Add live subdomain redirect URI & `mohitkumawat.in` authorized domain in **Google Cloud Console → OAuth Consent Screen & Credentials**
- [x] **GGL-4** Switch OAuth Consent Screen Publishing Status from **Testing → In Production** (Branding verified & published)
- [x] **GGL-5** Recorded 2m 27s Unlisted YouTube demo video (`https://youtu.be/YaRHtBtqmSw`) showing OAuth consent screen, `gmail.readonly` scope, live sync, and live Strike summaries — submitted in Google Auth Platform Verification Centre
- [ ] **GGL-6** *(6/6 Google Checks PASSED Dec 28, 2026 — CASA AL1 Required)* Complete **ADA-CASA AL1** security assessment via TAC Security (or authorized lab) by **Mar 28, 2027** and reply to Google's verification email with the Letter of Validation (LoV)
- [x] **GGL-7** Pointed **Google Cloud Pub/Sub push subscription** (`strike-gmail-push-sub-v2`) to `https://strike.mohitkumawat.in/api/webhooks/google-pubsub` with OIDC auth (`strike-pubsub-push@gen-lang-client-0981703718.iam.gserviceaccount.com`) and pushed `GOOGLE_PUBSUB_AUDIENCE` + `GOOGLE_PUBSUB_SERVICE_ACCOUNT_EMAIL` to Vercel

#### 5. Meta WhatsApp Business API Production Readiness
- [x] **WA-1** Published Meta App (`4497776820436137`) to **Live** mode with Privacy Policy & Terms URLs on `strike.mohitkumawat.in`
- [x] **WA-2** Verified `WHATSAPP_ACCESS_TOKEN` is already a valid **Permanent System User Token** (`type: SYSTEM_USER`, `expires_at: NEVER`) with full WhatsApp scopes
- [ ] **WA-3** Submit Meta Business Verification (`business_verification_status: pending_submission`) & confirm active payment method when scaling past 250 conversations/day *(phone `+91 86192 96276` is `CONNECTED`, `GREEN` quality, `account_review_status: APPROVED`)*
- [x] **WA-4** Verified all 3 templates (`strike_urgent_alert_v1` UTILITY, `strike_welcome_onboarding_v1`, `strike_daily_greetings_v1`) are **APPROVED** (`en_US`) and live webhook is active
- [ ] **WA-5** *(Pre-launch)* Create & get Meta approval for additional WhatsApp Utility templates covering different cases (e.g., Trial Limit Reached, VIP Sender Alert, Morning Briefing Digest, Reconnect Mailbox Alert) and update template CTA URLs from `strike.vercel.app` → `strike.mohitkumawat.in`

---

### P1 — Backend Wiring & Production Reliability Gaps

- [x] **CODE-1** Wire `summary_style` (`brief`/`standard`/`detailed`), `include_action_items`, and `include_gmail_labels` from `user_settings` into `triage.ts`, `summary.ts`, `delivery.checkpoint.ts`, and `whatsapp.ts`
- [x] **CODE-2** Enforce `quiet_hours` (`enabled`, `start`, `end`, `briefing_time`) via shared `src/shared/credits.ts` helpers in `outbox.ts` (loop-safe deferral) and `/api/cron/daily-briefing`
- [x] **CODE-3** Enforce `max_mailboxes` limit server-side in `src/app/api/auth/google/route.ts` and `callback/route.ts` (allowing reconnect of existing mailboxes)
- [x] **CODE-4** Enforce unified 150-email trial cutoff in `delivery.checkpoint.ts` (halts regular alerts cleanly once trial expires or allowance is exhausted)
- [x] **CODE-5** Set up free 2-min worker ping on **cron-job.org** → `GET https://strike.mohitkumawat.in/api/cron/worker` with `Authorization: Bearer <CRON_SECRET>` (`HTTP 200 OK` verified; syncs Hostinger/Zoho/Yahoo/Outlook/Company mailboxes 24/7 + Quiet Hours flush & retries)
- [x] **CODE-6** Enforce `company_settings.maintenance_mode` on client dashboard (`dashboard-view.tsx`) and `/api/v1/emails` while keeping `/admin` accessible
- [x] **CODE-7** Surface real aggregated **Mini App `"Notify Me"` vote counts** inside the Admin Console (`overview/route.ts` + Overview tab)
- [x] **CODE-8** Verified `/api/v1/visitors/track` fires cleanly via `TopNoticeStrip` on `/`, `/pricing`, and `/dashboard` with matching `visitor_track_schema`
- [ ] **CODE-9** Audited 8 confirmed-unused legacy V1 tab files (`analytics-tab.tsx`, `error-logs-tab.tsx`, `inbox-view.ts`, `inbox-workspace.module.css`, `inbox-workspace.tsx`, `messages-tab.tsx`, `pipeline-controls.tsx`, `processing-tab.tsx`) — ready to delete on your confirmation
- [x] **CODE-10** *(Code Complete — Azure App ID Pending)* Built 3-method mailbox onboarding modal & ingestion connectors for **Google / Google Workspace**, **Microsoft Outlook / Microsoft 365** (Graph OAuth v2.0 `/common`), and **Hostinger, Zoho, Yahoo, GoDaddy, and Custom Company Domains** (read-only TLS IMAP `993` with AES-256-GCM credential encryption) *(manual step: add `MICROSOFT_CLIENT_ID` & `MICROSOFT_CLIENT_SECRET` from Azure App Registration to activate 1-click Microsoft login)*

---

### P2 — Commercial Scale & Post-Launch Phases

- [ ] **GROW-1** Integrate **Razorpay** (UPI AutoPay Monthly Subscriptions + Email Top-Up Packs + `/api/webhooks/razorpay`)
- [ ] **GROW-2** Add production error monitoring (Sentry / Vercel log drain) & uptime check on `/api/health`
- [ ] **GROW-3** Build and launch the #1 user-voted **Mini App** (e.g., *Bill & Subscription Radar* or *OTP Quick-Vault*)
- [ ] **GROW-4** Add remaining mobile `/api/v1/emails/[id]`, `/api/v1/settings`, and `/api/v1/accounts` endpoints
- [ ] **GROW-5** Start **React Native (Google Play Store)** app reusing `src/shared/`
- [ ] **GROW-6** Final E2E QA on `feat/v2-admin-pricing` and merge into `main`
- [ ] **GROW-7 (Pre-Launch / Parked Side Project)** Build **Standalone WhatsApp + Sticky Web Inbox AI Assistant** *(full architectural spec archived below for later implementation)*

---

## Parked Pre-Launch Side Project Blueprint — Standalone WhatsApp + Sticky Web Inbox AI Assistant

> **Status:** Parked for pre-launch / next milestone (all architectural decisions, cost math, guardrails, and cross-channel RAG design preserved below).

### 1. Product Behavior & UX Rules
- **Silent 24-Hour Session Refresh on `"Hi"` (Zero 5-Email Dump):**
  - Inbound `"Hi"` / `"Hello"` refreshes `window_expires_at` silently in the database (never exposing the concept of a 24h window to the user) and responds in **0 AI tokens** with a friendly 2-line prompt (*"Hi! Your inbox is connected. Ask me for emails by time, sender, or topic — e.g. 'Emails from yesterday around 2 PM' or 'Any bank updates this week?'"*).
- **Free 1-Tap `Expand Summary` Preserved:**
  - Every long email (`summary > 220` chars, `body > 450` chars, or hidden action items) continues attaching the free (`₹0`) native Meta interactive `Expand Summary` button inside active sessions, naturally extending the 24h session whenever tapped.
- **Natural-Language Inbox Queries:**
  - Users can ask time-, sender-, mailbox-, or task-based questions on WhatsApp or via the bottom-right sticky Web Assistant (e.g., *"Can I have mails from yesterday at 2 PM?"*, *"Did Amit send any files on my Company mailbox?"*, *"What to-dos are due today?"*).

### 2. Standalone Portable Architecture (Hexagonal Ports & Adapters)
- Isolate inside a self-contained folder (e.g., `src/packages/inbox-agent/`) with **zero** direct Next.js, Supabase, or Meta imports so it can be copied into any future SaaS/CRM project:
  - `MailStoreAdapter` — executes validated structured temporal/sender/mailbox queries & optional `pgvector` similarity search with hard `user_id` scoping.
  - `AiModelAdapter` — wraps structured JSON LLM calls (SoftMorphic Bedrock `claude-haiku-5-5` in Strike).
  - `SessionMemoryAdapter` — reads/writes recent turns + `referenced_message_ids` keyed by `user_id` across `channel: "whatsapp" | "web"`.
  - `RateLimitAdapter` — enforces per-user daily caps and per-message cooldowns before any LLM call.
- A thin Strike bridge adapter connects those ports to Supabase PostgreSQL, Bedrock, Meta WhatsApp Webhook (`after()` + `wamid` deduplication), and the bottom-right sticky Web Dashboard chat widget.

### 3. Hybrid Retrieval (Why Structured SQL + Optional `pgvector` RAG)
- **Primary (~85% of inbox queries) — Structured Temporal/Metadata Tool-Calling (`₹0` DB cost):**
  - Pass 1 receives the user's wall-clock `Asia/Kolkata` timestamp + weekday calendar and emits a Zod-validated filter (`{ from_iso, to_iso, sender, mailbox_id, category, has_todos, keyword }`) queried directly against `email_messages` + `summaries`.
- **Secondary (~15% fuzzy memory + App Help Desk) — Supabase `pgvector` Semantic RAG (`₹0` infra cost):**
  - Embeds concise `subject + sender + summary_text` vectors in PostgreSQL `pgvector` for conceptual recall (*"What did that vendor quote us for hosting?"*) plus Strike product documentation for the Web sticky Help Desk (*"How do I mute a mailbox?"*).
- **Shared Cross-Channel Memory (`WhatsApp ↔ Web Sticky Button`):**
  - Unified `assistant_messages` table keyed by `user_id` (`channel`, `role`, `content`, `referenced_message_ids`) lets a user start a query on WhatsApp and continue follow-ups (*"Open the second one"*) seamlessly inside the Strike Web Dashboard's bottom-right assistant.

### 4. Anti-Abuse & Strict "Mail-Only" Domain Firewall
1. **Layer 0 (0-Token Pre-Gate):** `350`-char input cap, `4s` cooldown, daily quota check (e.g., `8` queries/day during 7-day trial), and instant regex answers for `"hi"` / `"help"`.
2. **Layer 1 (Pass 1 Scope Classifier):** Classifies strictly into `email_query` | `strike_app_help` | `off_topic`. General chat (*"What is the time today?"*, coding, jokes, prompt overrides) halts at Pass 1 (`~₹0.011`) with a polite mail-only refusal.
3. **Layer 2 (Read-Only & Prompt-Injection Isolation):** Never generates raw SQL; wraps retrieved email bodies in `<untrusted_email_content>` delimiters; enforces `.eq("user_id", authUserId)` in adapter code.

### 5. Verified Unit Economics (SoftMorphic Bedrock `claude-haiku-5-5`)
- Rates: `$0.10 / 1M` input, `$0.50 / 1M` output (`₹92.95 / $1`); WhatsApp reply inside user-initiated session = **`₹0.00`**.
- Full 2-pass email query (`~2,200` in + `~320` out tokens) = **`$0.00038` (`~₹0.035` / 3.5 paise per reply; ~28 replies per ₹1)**.
- Worst-case 7-day trial user (`8` queries/day × 7 days = 56 replies) = **`~₹1.96` total**; active monthly user (`300` replies/mo) = **`~₹10.60 / month`**.

*Last Updated: 2026-12-29 | Branch: `main` — Production Launch Checklist Active*
