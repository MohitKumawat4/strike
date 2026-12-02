# Strike V2 — System Architecture & React Native Reusability Guide

This document defines the architectural boundaries for Strike V2 so that the **Web Application** ships first while maximizing direct code reuse for the upcoming **React Native (Google Play Store)** mobile app.

---

## 1. High-Level System Architecture

```mermaid
flowchart TD
    Web["Next.js 16 Web App (Landing, Pricing, Client Dashboard, Admin Panel)"] --> API["Next.js REST API (/api/v1/* + /api/admin/*)"]
    Mobile["Future React Native App (Android / Play Store)"] --> API
    Web --> Shared["src/shared/ (Pure TypeScript Core)"]
    Mobile -. "Direct Reuse (packages/shared)" .-> Shared
    API --> Shared
    API --> Modules["src/modules/ (Pipeline, AI, WhatsApp, Billing, Admin, 2FA)"]
    Modules --> DB["Supabase / PostgreSQL (RLS + RBAC)"]
    Modules --> Resend["Resend.com (Admin 2FA OTP & System Mail)"]
    Modules --> WA["WhatsApp Cloud API / GCP Functions"]
    Modules --> AI["AI Provider Layer (Abstracted)"]
```

---

## 2. React Native Reusability Contract (`src/shared/`)

To avoid rewriting logic when building the React Native Android app, all platform-independent logic lives inside `src/shared/` and obeys strict import boundaries:

### Allowed Inside `src/shared/`
- **Domain Types & Interfaces:** `src/shared/types/` (UserProfile, EmailItem, PlanConfig, CreditUsage, NotificationItem, NoticeBanner, ApiResponses).
- **Validation Schemas:** `src/shared/schemas/` (Zod schemas shared by Web forms, Mobile forms, and Server API routes).
- **Email Text Sanitizer & Formatter:** `src/shared/email-sanitizer.ts` (strips invisible Unicode spacers `\u034f`/`\u200b`/`\ufeff`/`\u00ad`, long tracking URLs, image/CID markers, divider spam, collapses blank lines to max `\n\n`).
- **Credit & Trial Calculations:** `src/shared/credits.ts` (days remaining, percentage used, threshold warnings, remaining balance helpers).
- **Plain-English Copy & Status Mappers:** `src/shared/labels.ts` (maps internal statuses to everyday English without dev leaks).
- **Typed REST API Client:** `src/shared/api-client.ts` (pure `fetch`-based client accepting a `getAccessToken()` callback — works identically with browser cookies on Web and Supabase JWT Bearer token on React Native).

### Forbidden Inside `src/shared/`
- Any `next/*` import (`next/navigation`, `next/headers`, `next/server`)
- Any DOM API (`window`, `document`, `localStorage`)
- Any Node-only built-in (`node:fs`, `node:crypto`, `Buffer`)
- Any CSS / Tailwind / React DOM component

When starting the React Native app, `src/shared/` can be promoted directly into a shared workspace package (`packages/shared`) with zero refactoring.

---

## 3. Dual-Auth API Design (Web + Mobile)

All client-facing API routes under `/api/v1/*` will authenticate via a shared helper (`authenticateApiUser(request)`):
1. **Bearer JWT (React Native / Mobile):** Reads `Authorization: Bearer <token>` and validates via Supabase `auth.getUser(token)`.
2. **Session Cookies (Next.js Web):** Falls back to `createSupabaseServerClient().auth.getUser()`.

### Planned `/api/v1/*` Client Endpoints
| Endpoint | Method | Purpose |
| :--- | :---: | :--- |
| `/api/v1/emails` | `GET` | Cursor + date-range paginated email browser (`from`, `to`, `cursor`, `limit`, `accountId`, `category`, `q`). **No 100-item cap.** |
| `/api/v1/emails/[id]` | `GET` | Single email clean reader view (plain sanitized body + summary + action items — **no raw JSON**). |
| `/api/v1/notifications` | `GET`, `PATCH` | Client App Inbox (list notifications, unread count, mark read / mark all read). |
| `/api/v1/notices/active` | `GET` | Currently active thin-strip bulletin notice for the top navbar. |
| `/api/v1/plan` | `GET` | Current 7-day trial / subscription status, AI credit usage, WhatsApp alert usage, credit ledger history. |
| `/api/v1/settings` | `GET`, `PATCH` | Read/update automation toggles (AI, WhatsApp, Auto-filter), WhatsApp number, VIP senders & ignored words. |
| `/api/v1/accounts` | `GET`, `DELETE` | List connected Gmail mailboxes, trigger sync, disconnect mailbox. |
| `/api/v1/visitors/track` | `POST` | Privacy-safe hashed visit recording (path, referrer, device type, timestamp). |

---

## 4. Shared Environment Variable Contract

| Variable | Web (Next.js) | Mobile (React Native / Expo) | Exposure |
| :--- | :--- | :--- | :--- |
| Supabase URL | `NEXT_PUBLIC_SUPABASE_URL` | `EXPO_PUBLIC_SUPABASE_URL` | Public Client |
| Supabase Publishable Key | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public Client |
| API Base URL | `NEXT_PUBLIC_APP_URL` | `EXPO_PUBLIC_API_BASE_URL` | Public Client |
| Supabase Service Role | `SUPABASE_SERVICE_ROLE_KEY` | *Never in mobile* | Server Only |
| Resend API Key | `RESEND_API_KEY` | *Never in mobile* | Server Only |
| Resend From Address | `RESEND_FROM_EMAIL` | *Never in mobile* | Server Only |
| Admin 2FA Session Secret | `ADMIN_2FA_SECRET` | *Never in mobile* | Server Only |
| Encryption Key | `ENCRYPTION_KEY` | *Never in mobile* | Server Only |
| AI / Gmail / WhatsApp Keys | `GEMINI_API_KEY`, `GOOGLE_*`, `WHATSAPP_*` | *Never in mobile* | Server Only |

---

## 5. Responsive Design Breakpoints (Mobile → TV)
- **Mobile (`320px – 767px`):** Single-column layout, collapsible navigation drawer, sticky header, touch targets `>= 44px`, full-screen / bottom-sheet email reader.
- **Tablet (`768px – 1279px`):** Compact icon+label sidebar, 2-column metric cards, slide-over reader drawer.
- **Desktop (`1280px – 1919px`):** Full sidebar + structured multi-column workspace.
- **Large Desktop / TV (`1920px+`):** Centered max-width shell (`max-w-[1536px]`) with comfortable readable measure and scaled spacing so cards and tables never stretch across ultrawide or TV screens.
