/* ═══════════════════════════════════════════════════════════════════════════
 * Strike V2 — Shared Zod Validation Schemas (Web + React Native + Server)
 * ═══════════════════════════════════════════════════════════════════════════ */

import { z } from "zod";

/** Safe query parameters for unlimited date-range + cursor email browsing. */
export const email_query_schema = z.object({
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  cursor: z.string().datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(10).max(100).default(30),
  account_id: z.string().uuid().optional(),
  category: z.enum(["all", "important", "normal", "promotional", "spam"]).default("all"),
  q: z.string().trim().max(120).optional(),
});

/** Client automation & WhatsApp preference update schema. */
export const client_settings_update_schema = z.object({
  whatsapp_destination: z
    .string()
    .trim()
    .regex(/^\+?[1-9]\d{7,15}$/, "Please enter a valid phone number with country code.")
    .nullable()
    .optional(),
  use_ai: z.boolean().optional(),
  send_whatsapp: z.boolean().optional(),
  filter_unwanted: z.boolean().optional(),
  receive_emails: z.boolean().optional(),
  vip_senders: z.array(z.string().trim().min(2).max(120)).max(50).optional(),
  ignore_keywords: z.array(z.string().trim().min(2).max(80)).max(50).optional(),
});

/** Admin notice / top thin-strip bulletin board schema. */
export const site_notice_schema = z.object({
  title: z.string().trim().min(2).max(80),
  message: z.string().trim().min(4).max(260),
  level: z.enum(["info", "warning", "maintenance"]).default("info"),
  cta_label: z.string().trim().max(40).nullable().optional(),
  cta_url: z.string().trim().max(240).nullable().optional(),
  starts_at: z.string().datetime({ offset: true }).optional(),
  ends_at: z.string().datetime({ offset: true }).nullable().optional(),
  is_active: z.boolean().default(true),
});

/** Admin broadcast to client App Inbox. */
export const broadcast_notification_schema = z.object({
  audience: z.enum(["single_user", "trial_users", "all_users"]),
  target_user_id: z.string().uuid().optional(),
  type: z.enum(["maintenance", "plan", "offer", "system"]).default("system"),
  title: z.string().trim().min(2).max(100),
  body: z.string().trim().min(4).max(1000),
});

/** Admin plan limit configuration schema (Free Trial & future paid tiers). */
export const plan_config_update_schema = z.object({
  duration_days: z.number().int().min(1).max(365),
  ai_credit_limit: z.number().int().min(0).max(100000),
  whatsapp_alert_limit: z.number().int().min(0).max(100000),
  daily_ai_cap: z.number().int().min(1).max(5000),
  max_mailboxes: z.number().int().min(1).max(20),
  is_active: z.boolean().optional(),
});

/** Admin 2FA OTP verification payload. */
export const admin_otp_verify_schema = z.object({
  challenge_id: z.string().uuid(),
  otp: z.string().trim().regex(/^\d{6}$/, "Please enter the 6-digit code."),
});

/** Super Admin create/update admin request. */
export const manage_admin_schema = z.object({
  email: z.string().trim().email(),
  full_name: z.string().trim().min(2).max(100).optional(),
  action: z.enum(["promote", "suspend", "activate", "demote"]),
});

/** Company settings update schema. */
export const company_settings_schema = z.object({
  company_name: z.string().trim().min(2).max(100),
  support_email: z.string().trim().email(),
  privacy_url: z.string().trim().min(1).max(200),
  terms_url: z.string().trim().min(1).max(200),
  maintenance_mode: z.boolean(),
  maintenance_message: z.string().trim().max(260).nullable().optional(),
  admin_2fa_enabled: z.boolean().optional().default(false),
});

/** Privacy-safe visitor tracking payload. */
export const visitor_track_schema = z.object({
  path: z.string().trim().min(1).max(200),
  referrer: z.string().trim().max(300).nullable().optional(),
  device_type: z.enum(["mobile", "tablet", "desktop", "unknown"]).default("unknown"),
});
