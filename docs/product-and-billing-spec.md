# Strike V2 — Product, Pricing, Client Dashboard & WhatsApp Specification

This document defines the user-facing experience, 7-day Free Trial & AI Credit system, public Landing/Pricing pages, Client Dashboard module map, and WhatsApp delivery overhaul.

---

## 1. Public Landing Page (`/`) & Pricing Page (`/pricing`)

- **Landing Page (`/`):**
  - Clear, everyday-English value proposition (no AI model names or database/cloud jargon).
  - Prominent callout banner & CTA: **"Start your 7-Day Free Trial right after creating your account."**
  - Direct navigation link to `/pricing`.
- **Dedicated Pricing Page (`/pricing`):**
  - **Active Plan Card — 7-Day Free Trial (Free on Signup):** Clearly explains that every new account automatically starts with a generous 7-day free trial (AI summaries + WhatsApp alerts + connected Gmail).
  - **Upcoming Paid Plans (Monthly, Quarterly, Yearly):** Clean, structured comparison cards clearly badged **"Pricing Coming Soon"** (zero fabricated prices).
  - CTA to create an account and start the 7-day free trial immediately.

---

## 2. 7-Day Free Trial & AI Credit System

### Starting Defaults (Option C — Generous, Editable from Admin Panel)
| Limit | Default Value | Admin-Editable |
| :--- | :---: | :---: |
| Trial Duration | **7 days** | Yes |
| AI Summary Credits | **150 credits** | Yes |
| WhatsApp Alerts | **100 alerts** | Yes |
| Daily AI Abuse Cap | **35 credits / day** | Yes |
| Connected Gmail Mailboxes | **2 mailboxes** | Yes |

### Credit Accounting Rules
- **1 AI Credit** = 1 email analyzed & summarized (single-pass).
- Emails filtered out as spam/promotional before AI **cost 0 credits**.
- **1 WhatsApp Alert** = 1 real email alert dispatched to WhatsApp (reopen greetings / system replies **cost 0 alerts**).
- Every credit deduction or admin bonus grant writes an immutable row to `ai_credit_ledger`.
- **Automatic In-App Notifications:** Triggered at 80% usage, 100% usage (AI pauses gracefully while clean email viewing continues), and 2 days before trial expiry.
- **Future Paid Tiers:** Schema (`plan_configs`, `user_subscriptions`, `ai_credit_ledger`) supports `trial`, `monthly`, `quarterly`, and `yearly` cycles out of the box.

---

## 3. Client Dashboard — Single-Purpose Modules (Zero Duplication)

Every route has **one clear purpose**, uses **plain everyday English**, leaks **zero developer details**, and has **zero redirect loops**:

1. **Top Thin Bulletin Strip (Global):** Displays active notice from Admin Notice Manager (hidden when none active).
2. **`/dashboard` (Home):** At-a-glance status ONLY — trial days left, AI Credits progress bar, WhatsApp Alerts progress bar, connected mailboxes count, WhatsApp 24-hour status, quick shortcuts. *(No duplicate email list.)*
3. **`/dashboard/emails` (Emails):** The **only** place to browse, search, filter, and read emails.
   - **Unlimited Date-Based Browsing:** Quick ranges (`Today`, `Last 7 Days`, `Last 30 Days`, `Custom Date Range From–To`) + cursor-based "Load Older" pagination (**removes the 100-message cap**).
   - **Clean Reader Drawer:** Shows clean sanitized email body, AI Summary, Action Items, and `Open in Gmail`. **No `Snippet / Raw` JSON tab.**
4. **`/dashboard/notifications` (App Inbox):** Dedicated inbox for notifications from Strike (maintenance updates, trial/plan reminders, credit warnings, offers) with unread count and mark-read actions.
5. **`/dashboard/automation` (WhatsApp & Smart Controls):** WhatsApp number setup, 24h status, clean ON/OFF switches (**AI Summaries**, **WhatsApp Alerts**, **Auto-Hide Spam/Promos**), Important Senders (VIP), and Ignored Words.
6. **`/dashboard/accounts` (Connected Mailboxes):** Connect Gmail, sync now, last synced time, disconnect mailbox.
7. **`/dashboard/account` (Plan & Security):** Profile name, email, 7-day trial & credit usage history, change password, sign out.

### Custom Confirmation Modal Matrix (`<ConfirmModal />`)
- **No confirmation needed:** Sign In.
- **Confirmation modal REQUIRED (Confirm / Cancel):**
  - Enabling or disabling AI Summaries
  - Enabling or disabling WhatsApp Alerts
  - Enabling or disabling Auto-Filter / pausing the system
  - Disconnecting a Gmail account
  - Changing password
  - Logging out
  - Every Admin / Super Admin moderation or system action

---

## 4. WhatsApp Delivery Engine & Typography Overhaul

### A. Smart 24-Hour Window Handling (No Digest on Every "Hi")
- Before refreshing `window_expires_at`, inspect whether the window was already open (`wasWindowClosed = !expiresAt || Date.now() >= Date.parse(expiresAt)`).
- **If already open:** Refresh the 24-hour timer silently (or process explicit button clicks) — **never** send a 5-email digest on every `"Hi"`.
- **If previously closed:** Only include **unsent** qualifying emails (verified against `delivery_outbox` where no row with `status IN ('accepted', 'delivered', 'sent')` exists for `(user_id, message_id)`). If none are pending, send a single short 1-line activation confirmation.

### B. Strict Database Deduplication (Never Send Twice)
- Enforce uniqueness on `delivery_outbox(user_id, message_id)` and verify `status NOT IN ('accepted', 'delivered', 'sent')` before any dispatch.
- Any email delivered via a reopened-window digest is recorded in `delivery_outbox` as `accepted`/`delivered` so it can never be sent again.

### C. Clean Typography & Email Sanitizer (`src/shared/email-sanitizer.ts`)
- Strip invisible Unicode spacers (`\u034f`, `\u200b–\u200f`, `\u2060`, `\ufeff`, `\u00ad`, `\u180e`, `\u2800`).
- Strip image/CID placeholders (`[image: ...]`, `[cid: ...]`), base64 URIs, standalone image URLs, and long tracking URLs (`>60` chars or `utm_`/`al_imp`/`click.`/`unsubscribe`).
- Strip ASCII divider walls (`-----`, `=====`), repeated identical lines, and stray markdown control characters that break WhatsApp formatting.
- Trim every line and collapse consecutive blank lines strictly to **at most 1 blank line (`\n\n`)** — eliminating 10+ line gaps permanently.
