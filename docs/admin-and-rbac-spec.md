# Strike V2 — Super Admin, Admin Panel & RBAC Specification

This document specifies the role hierarchy, mandatory Resend.com 2FA OTP authentication, and every administrative module for Strike V2.

---

## 1. Role Hierarchy & Security Boundaries

Roles are stored in `user_profiles.role` (`user` | `admin` | `super_admin`) and enforced at **three layers**:
1. **PostgreSQL RLS:** Regular users can never read or mutate admin tables, other users' data, or error logs.
2. **Next.js Middleware (`src/proxy.ts`):** Blocks `/admin/*` unless the user is authenticated, has role `admin` or `super_admin`, **and** holds a valid, unexpired 2FA-verified admin session cookie.
3. **Server API Guards (`/api/admin/*`):** Every admin API route verifies role + 2FA session server-side and checks `requireSuperAdmin()` on privileged mutations.

### Initial Super Admin
- **Seeded Super Admin Email:** `mohitkumawatwork@gmail.com`

### Permission Matrix
| Capability | Super Admin | Admin | Regular User |
| :--- | :---: | :---: | :---: |
| Create / Invite new Admins | **Yes** | No (`403`) | No (`403`) |
| Suspend / Remove Admins | **Yes** | No (`403`) | No (`403`) |
| Modify or Remove a Super Admin | Self-protected | **Blocked (`403`)** | No (`403`) |
| View & Manage Client Users (Name, Email, Last Login, Plan, Credits) | Yes | Yes | No |
| View Per-Client Error Logs (Plain + Technical) | Yes | Yes | No |
| Manage Top Navbar Notice / Bulletin Board | Yes | Yes | Read active only |
| Send Client App Inbox Notifications | Yes | Yes | Read own only |
| Manage Free Trial & Plan Limits | Yes | Yes | Read own only |
| View Visitor Analytics & Timestamps | Yes | Yes | No |
| View Audit Logs | Yes | Yes | No |
| Manage Change Logs (Release Notes) | Yes | Yes | Read public notes |
| Company Settings & Maintenance Mode | Yes | Limited (Read / Non-critical) | No |

---

## 2. Two-Factor Authentication (2FA) via Resend.com OTP

All `admin` and `super_admin` logins require a verified 6-digit email OTP delivered via **Resend.com**:

1. Admin submits email + password at `/admin/login`.
2. Server verifies credentials with Supabase Auth and confirms `user_profiles.role IN ('admin', 'super_admin')` and `status = 'active'`.
3. Server generates a cryptographically random 6-digit OTP, stores `SHA-256(otp + salt)` in `admin_otp_challenges` with:
   - `expires_at = now + 5 minutes`
   - `max_attempts = 5`
   - `resend_cooldown = 60 seconds`
   - `ip_address` & `user_agent`
4. Server sends the OTP email via Resend (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`).
   - *Before credentials are added:* Server returns a clear setup error (`RESEND_NOT_CONFIGURED`) rather than silently bypassing 2FA in production.
5. Admin enters the 6-digit OTP on `/admin/verify-otp`.
6. Upon valid verification:
   - Marks challenge `consumed_at = now()`.
   - Creates a row in `admin_2fa_sessions` (e.g., 12-hour TTL) and sets an `HttpOnly`, `Secure`, `SameSite=Lax` signed session cookie.
   - Updates `user_profiles.last_login_at = now()`.
   - Appends an immutable entry to `audit_logs`.

---

## 3. Admin Modules (Zero Dummy Data Policy)

> **Strict Rule:** No simulated rows, fake charts, or placeholder counters are permitted anywhere in the Admin or Super Admin panels. Every metric must come from live database records.

1. **Overview (`/admin`):** Total users, active 7-day trials, active users today, total & daily visitors, total AI credits used, total WhatsApp alerts sent, unresolved error count.
2. **Admin Management (`/admin/admins` — Super Admin Only):** List all admins, create/invite new admin, suspend/reactivate, remove admin role (every action guarded by custom `<ConfirmModal />` and logged to `audit_logs`).
3. **User Management (`/admin/users`):** Full user directory showing **Name, Email, Role, Plan/Trial Status, AI Credits (Used / Total), WhatsApp Alerts (Used / Total), Signup Date, Last Login Timestamp**. Actions: adjust credits, extend trial, suspend/reactivate account.
4. **Per-Client Error Logs (`/admin/error-logs`):**
   - **Client Selector:** Dropdown/search to pick a specific user (or All Users).
   - **Filters:** Severity (`error` / `warning` / `info`), layer (`ingestion` / `filtration` / `triage` / `summarization` / `delivery` / `auth`), date range.
   - **Dual-Perspective Detail Panel:** Every error shows:
     - *General Summary:* Plain-English explanation of what happened for the client and whether their email/alert was affected.
     - *Technical Details:* Error code, HTTP status, stage, message ID, stack trace / sanitized payload, timestamp.
5. **Notice / Bulletin Board Manager (`/admin/notices`):** Create, edit, schedule (`starts_at` / `ends_at`), activate/deactivate the thin top strip displayed across the navbar (e.g., scheduled maintenance, new release announcements).
6. **App Inbox Broadcaster (`/admin/notifications`):** Send notifications directly to a specific user's App Inbox, all trial users, or all users (maintenance alerts, plan reminders, offers).
7. **Trial & Plan Limits (`/admin/plans`):** Live configuration of the 7-day Free Trial defaults (duration, AI credits, WhatsApp alerts, daily cap, max mailboxes) and future paid plans.
8. **Visitor Tracking (`/admin/visitors`):** Real server-recorded visitor log with hashed visitor ID (privacy-safe), page path, device type, referrer, and **timestamp**, plus daily/total counts.
9. **Audit Logs (`/admin/audit-logs`):** Immutable, searchable record of every admin/super-admin action and critical account event with actor, action, target, metadata, IP, and timestamp.
10. **Change Logs (`/admin/changelogs`):** Create and publish versioned release notes (version, date, plain-English public summary, internal technical notes).
11. **Company & System Settings (`/admin/settings`):** Company name, support email, legal URLs, global maintenance mode switch (with custom `<ConfirmModal />`), Resend configuration status.
