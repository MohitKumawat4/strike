import { getPipelineControls } from "@/common/pipeline-controls";
import { NextResponse, after } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient, createSupabaseAdminClient } from "@/database/supabase/server";
import { saveUserSettings } from "@/database/user-settings";
import {
  sanitize_mailbox_setting,
  sanitize_mailbox_settings_map,
  type MailboxSettingsMap,
} from "@/shared/labels";
const schema = z
  .object({
    receive_emails: z.boolean(),
    filter_unwanted: z.boolean(),
    use_ai: z.boolean(),
    send_whatsapp: z.boolean(),
  })
  .strict();
export async function PUT(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: "Invalid pipeline controls." },
      { status: 400 },
    );
  let { error, preferences } = await saveUserSettings(supabase, {
    user_id: user.id,
    notification_preferences: { pipeline: parsed.data },
  });
  if (error) {
    // Retry with admin client in case cookie session is refreshing
    const admin = createSupabaseAdminClient();
    const fallback = await saveUserSettings(admin, {
      user_id: user.id,
      notification_preferences: { pipeline: parsed.data },
    });
    if (!fallback.error) {
      error = null;
      preferences = fallback.preferences;
    }
  }
  if (error)
    return NextResponse.json(
      { error: "Could not save controls. Please try again." },
      { status: 500 },
    );
  if (parsed.data.receive_emails) {
    const { requestMailboxSync, runMailboxSyncPage } = await import("@/modules/email/ingestion/coordinator");
    const { runProcessingBatch } = await import("@/modules/processing/pipeline");
    const { runDeliveryOutbox } = await import("@/modules/whatsapp/outbox");
    const admin = createSupabaseAdminClient();
    const { data: accounts, error: accountError } = await admin.from("email_accounts").select("id").eq("user_id", user.id).eq("connection_status", "connected");
    if (!accountError) for (const account of accounts || []) {
      try { await requestMailboxSync(admin, account.id); } catch { console.error("Controls saved but sync request could not be queued", account.id); }
    }
    // Schedule immediate background drain and process on resume
    after(async () => {
      try {
        await runMailboxSyncPage(admin, user.id);
        await runProcessingBatch(admin, 5, 1, user.id);
        await runDeliveryOutbox(admin, user.id);
      } catch (err) {
        console.error("Pipeline toggle post-save execution error:", err);
      }
    });
  }
  return NextResponse.json({ pipeline: getPipelineControls(preferences) });
}

// Support both PUT and PATCH so Web dashboard switches and future mobile clients work seamlessly
export async function PATCH(request: Request) {
  return PUT(request);
}

const sender_rules_schema = z.object({
  custom_priority_rules: z
    .object({
      instructions: z.string().max(2000).optional().default(""),
      vipSenders: z.array(z.string().max(320)).max(250),
      ignoreKeywords: z.array(z.string().max(320)).max(250),
    })
    .optional(),
  mailbox_setting: z
    .object({
      account_id: z.string().uuid(),
      label: z.string().max(40).optional().default(""),
      emoji: z.string().max(16).optional().default(""),
      number_tag: z.string().max(10).optional().default(""),
      delivery_mode: z
        .enum(["all_non_spam", "strict_important", "mute_whatsapp"])
        .optional()
        .default("all_non_spam"),
    })
    .optional(),
});

function normalize_rule_list(entries: string[]): string[] {
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const item of entries) {
    const cleaned = item.trim().toLowerCase().replace(/^<|>$/g, "");
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    normalized.push(cleaned);
  }
  return normalized;
}

/**
 * Persists user VIP sender / Ignore lists and per-mailbox custom settings
 * server-side so browser cookie refreshes cannot silently drop updates.
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: auth_error,
  } = await supabase.auth.getUser();
  if (auth_error || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = sender_rules_schema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success || (!parsed.data.custom_priority_rules && !parsed.data.mailbox_setting)) {
    return NextResponse.json(
      { error: "Invalid settings payload." },
      { status: 400 },
    );
  }

  const admin = createSupabaseAdminClient();
  const update_values: {
    user_id: string;
    custom_priority_rules?: {
      instructions: string;
      vipSenders: string[];
      ignoreKeywords: string[];
    };
    notification_preferences?: Record<string, unknown>;
    updated_at: string;
  } = {
    user_id: user.id,
    updated_at: new Date().toISOString(),
  };

  let normalized_rules:
    | { instructions: string; vipSenders: string[]; ignoreKeywords: string[] }
    | undefined;
  if (parsed.data.custom_priority_rules) {
    normalized_rules = {
      instructions: parsed.data.custom_priority_rules.instructions.trim(),
      vipSenders: normalize_rule_list(parsed.data.custom_priority_rules.vipSenders),
      ignoreKeywords: normalize_rule_list(
        parsed.data.custom_priority_rules.ignoreKeywords,
      ),
    };
    update_values.custom_priority_rules = normalized_rules;
  }

  let next_mailbox_map: MailboxSettingsMap | undefined;
  if (parsed.data.mailbox_setting) {
    const ms = parsed.data.mailbox_setting;
    // Verify the authenticated user owns this mailbox before saving settings for it
    const { data: owned_account } = await admin
      .from("email_accounts")
      .select("id")
      .eq("id", ms.account_id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!owned_account) {
      return NextResponse.json({ error: "Mailbox not found." }, { status: 404 });
    }

    const { data: existing_row } = await admin
      .from("user_settings")
      .select("notification_preferences")
      .eq("user_id", user.id)
      .maybeSingle();
    const existing_prefs = (existing_row?.notification_preferences ?? {}) as Record<
      string,
      unknown
    >;
    const prev_map = sanitize_mailbox_settings_map(existing_prefs.mailbox_settings);

    const next_entry = sanitize_mailbox_setting({
      label: ms.label,
      emoji: ms.emoji,
      number_tag: ms.number_tag,
      delivery_mode: ms.delivery_mode,
      updated_at: new Date().toISOString(),
    });

    next_mailbox_map = { ...prev_map, [ms.account_id]: next_entry };
    update_values.notification_preferences = { mailbox_settings: next_mailbox_map };
  }

  let { error } = await saveUserSettings(supabase, update_values);
  if (error) {
    // Retry with admin client in case the browser cookie session is mid-refresh
    const fallback = await saveUserSettings(admin, update_values);
    if (!fallback.error) {
      error = null;
    }
  }
  if (error) {
    return NextResponse.json(
      { error: "Could not save settings. Please try again." },
      { status: 500 },
    );
  }

  return NextResponse.json({
    success: true,
    ...(normalized_rules ? { custom_priority_rules: normalized_rules } : {}),
    ...(next_mailbox_map ? { mailbox_settings: next_mailbox_map } : {}),
  });
}

