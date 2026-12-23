/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Shared Domain Types (Web + React Native Portable)
 *
 * Pure TypeScript definitions with ZERO next/*, DOM, or node:* imports so
 * this module can be lifted directly into packages/shared for React Native.
 * ═══════════════════════════════════════════════════════════════════════════ */

export type UserRole = "user" | "admin" | "super_admin";
export type AccountStatus = "active" | "suspended";
export type BillingCycle = "trial" | "monthly" | "quarterly" | "yearly";
export type NoticeLevel = "info" | "warning" | "maintenance";
export type NotificationType = "maintenance" | "plan" | "offer" | "system";

export interface UserProfile {
  user_id: string;
  full_name: string;
  email: string;
  role: UserRole;
  status: AccountStatus;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlanConfig {
  code: string;
  name: string;
  billing_cycle: BillingCycle;
  duration_days: number;
  ai_credit_limit: number;
  whatsapp_alert_limit: number;
  daily_ai_cap: number;
  max_mailboxes: number;
  is_active: boolean;
  is_coming_soon: boolean;
  price_display: string;
  updated_at: string;
}

export interface UserSubscription {
  id: string;
  user_id: string;
  plan_code: string;
  status: "active" | "expired" | "cancelled";
  starts_at: string;
  expires_at: string;
  ai_credits_allocated: number;
  ai_credits_used: number;
  whatsapp_alerts_allocated: number;
  whatsapp_alerts_used: number;
  created_at: string;
  updated_at: string;
}

export interface CreditLedgerEntry {
  id: string;
  user_id: string;
  message_id: string | null;
  delta: number;
  reason: string;
  balance_after: number;
  created_at: string;
}

export interface SiteNotice {
  id: string;
  title: string;
  message: string;
  level: NoticeLevel;
  cta_label: string | null;
  cta_url: string | null;
  starts_at: string;
  ends_at: string | null;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
}

export interface UserNotification {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  body: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface ClientEmailActionItem {
  action: string;
  deadline?: string;
  assignee?: string;
}

/** Client-safe email representation (no raw JSON, no internal model/DB metadata). */
export interface ClientEmailItem {
  id: string;
  account_id: string;
  mailbox_email?: string;
  provider_message_id: string;
  thread_id: string | null;
  sender_name: string;
  sender_raw: string;
  subject: string;
  preview_text: string;
  clean_body?: string;
  received_at: string;
  has_attachments: boolean;
  category: "important" | "normal" | "promotional" | "spam" | "uncategorized";
  importance_percent: number | null;
  summary_text: string | null;
  action_items: ClientEmailActionItem[];
  whatsapp_sent: boolean;
}

export interface PaginatedEmailsResponse {
  items: ClientEmailItem[];
  next_cursor: string | null;
  total_matching: number;
  has_more: boolean;
}

export interface SiteVisitorRecord {
  id: string;
  visitor_hash: string;
  path: string;
  referrer: string | null;
  device_type: "mobile" | "tablet" | "desktop" | "unknown";
  visited_at: string;
}

export interface AuditLogEntry {
  id: string;
  actor_id: string | null;
  actor_email: string | null;
  actor_role: UserRole | "system";
  action: string;
  target_type: string;
  target_id: string | null;
  metadata: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
}

export interface ChangeLogEntry {
  id: string;
  version: string;
  title: string;
  public_notes: string;
  internal_notes: string | null;
  published_at: string;
  created_by: string | null;
}

export interface CompanySettings {
  id: string;
  company_name: string;
  support_email: string;
  privacy_url: string;
  terms_url: string;
  maintenance_mode: boolean;
  maintenance_message: string | null;
  admin_2fa_enabled?: boolean;
  updated_by: string | null;
  updated_at: string;
}

export interface AdminErrorLogItem {
  id: string;
  user_id: string | null;
  user_email?: string | null;
  layer: string;
  severity: "info" | "warning" | "error" | "critical";
  error_code: string;
  plain_summary: string;
  error_message: string;
  technical_details: Record<string, unknown>;
  occurred_at: string;
}
