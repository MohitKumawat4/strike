/* ═══════════════════════════════════════════════════════════════════════════
 * Super Admin API — WhatsApp Template Studio (Claude AI + Meta Graph API)
 *
 * GET    /api/admin/whatsapp-templates — Fetch live templates from Meta WABA
 * POST   /api/admin/whatsapp-templates — action="generate" (Claude Haiku 5.5)
 *                                        action="register" (Submit to Meta WABA)
 * DELETE /api/admin/whatsapp-templates — Remove a template by name from Meta
 *
 * Strictly restricted to `super_admin` sessions.
 * ═══════════════════════════════════════════════════════════════════════════ */
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  get_request_ip,
  record_audit_log,
  require_admin_session,
} from "@/modules/admin/admin-auth.service";
import { generateStructuredAiJson } from "@/modules/ai/ai.client";
import {
  WHATSAPP_TEMPLATES,
  deleteMetaTemplate,
  formatTemplateComponents,
  listMetaTemplates,
  registerTemplateWithMeta,
  type TemplateButton,
  type TemplateCategory,
  type WhatsAppTemplateDefinition,
} from "@/modules/whatsapp/templates";
import { sendWhatsAppMessage, sendWhatsAppTemplate } from "@/modules/whatsapp/whatsapp";
import { createSupabaseAdminClient } from "@/database/supabase/server";

const generate_schema = z.object({
  action: z.literal("generate"),
  prompt: z.string().trim().min(5, "Describe the template goal in at least 5 characters.").max(1200),
  category: z.enum(["UTILITY", "MARKETING", "AUTHENTICATION"]).default("UTILITY"),
  language: z.string().trim().min(2).max(16).default("en_US"),
});

const button_schema = z.object({
  type: z.enum(["QUICK_REPLY", "URL", "PHONE_NUMBER"]),
  text: z.string().trim().min(1).max(25),
  payload: z.string().trim().max(128).optional(),
  url: z.string().trim().url().optional(),
  phone_number: z.string().trim().max(24).optional(),
});

const register_schema = z.object({
  action: z.literal("register"),
  name: z
    .string()
    .trim()
    .min(3)
    .max(64)
    .regex(/^[a-z0-9_]+$/, "Template name must be lowercase letters, numbers, and underscores only."),
  category: z.enum(["UTILITY", "MARKETING", "AUTHENTICATION"]).default("UTILITY"),
  language: z.string().trim().min(2).max(16).default("en_US"),
  description: z.string().trim().max(300).optional(),
  headerText: z.string().trim().max(60).optional(),
  bodyText: z.string().trim().min(10, "Body text is too short.").max(1024),
  footerText: z.string().trim().max(60).optional(),
  sampleVariables: z.array(z.string().trim().min(1).max(120)).max(10).default([]),
  buttons: z.array(button_schema).max(3).default([]),
});

const delete_schema = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9_]+$/),
});

/** Extracts highest sequential placeholder index ({{1}}, {{2}}...) from a Meta template body. */
function count_body_placeholders(body_text: string): number {
  const matches = [...body_text.matchAll(/\{\{(\d+)\}\}/g)];
  if (matches.length === 0) return 0;
  return Math.max(...matches.map((m) => Number(m[1]) || 0));
}

/** Normalizes any Claude-generated draft into safe Meta Cloud API constraints. */
function normalize_generated_template(raw: Record<string, unknown>, fallback_category: TemplateCategory, fallback_language: string) {
  const raw_name = String(raw.name || "strike_custom_template_v1")
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);

  const valid_categories: TemplateCategory[] = ["UTILITY", "MARKETING", "AUTHENTICATION"];
  const category = valid_categories.includes(raw.category as TemplateCategory)
    ? (raw.category as TemplateCategory)
    : fallback_category;

  const header_text = typeof raw.headerText === "string"
    ? raw.headerText.replace(/[\r\n]+/g, " ").trim().slice(0, 60)
    : "";

  const body_text = typeof raw.bodyText === "string"
    ? raw.bodyText.trim().slice(0, 1024)
    : "";

  const footer_text = typeof raw.footerText === "string"
    ? raw.footerText.replace(/[\r\n]+/g, " ").trim().slice(0, 60)
    : "Strike Email Intelligence";

  const placeholder_count = count_body_placeholders(body_text);
  const raw_samples = Array.isArray(raw.sampleVariables)
    ? raw.sampleVariables.map((v) => String(v ?? "").replace(/[\r\n\t]+/g, " ").trim()).filter(Boolean)
    : [];

  // Ensure Meta gets one realistic sample value per {{n}} placeholder
  const sample_variables: string[] = [];
  for (let i = 0; i < placeholder_count; i++) {
    sample_variables.push(raw_samples[i] || `Sample ${i + 1}`);
  }

  const raw_buttons = Array.isArray(raw.buttons) ? raw.buttons : [];
  const buttons: TemplateButton[] = [];
  for (const item of raw_buttons.slice(0, 3)) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const type = rec.type === "URL" || rec.type === "PHONE_NUMBER" ? rec.type : "QUICK_REPLY";
    const text = String(rec.text || "").trim().slice(0, 25);
    if (!text) continue;
    if (type === "URL") {
      const url = typeof rec.url === "string" && rec.url.startsWith("https://")
        ? rec.url.trim()
        : "https://strike.mohitkumawat.in/dashboard";
      buttons.push({ type: "URL", text, url });
    } else if (type === "PHONE_NUMBER" && typeof rec.phone_number === "string" && rec.phone_number.trim()) {
      buttons.push({ type: "PHONE_NUMBER", text, phone_number: rec.phone_number.trim() });
    } else {
      const payload = String(rec.payload || text.toUpperCase().replace(/[^A-Z0-9]+/g, "_")).slice(0, 64);
      buttons.push({ type: "QUICK_REPLY", text, payload });
    }
  }

  return {
    name: raw_name || "strike_utility_notice_v1",
    category,
    language: typeof raw.language === "string" && raw.language.trim() ? raw.language.trim() : fallback_language,
    description: typeof raw.description === "string" ? raw.description.trim().slice(0, 260) : "",
    headerText: header_text,
    bodyText: body_text,
    footerText: footer_text,
    sampleVariables: sample_variables,
    buttons,
    complianceNotes: typeof raw.complianceNotes === "string" ? raw.complianceNotes.trim() : "",
  };
}

export async function GET() {
  const session = await require_admin_session("super_admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  const waba_configured = Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_BUSINESS_ACCOUNT_ID,
  );
  const local_registry = Object.values(WHATSAPP_TEMPLATES).map((t) => ({
    name: t.name,
    category: t.category,
    language: t.language,
    description: t.description,
  }));

  if (!waba_configured) {
    return NextResponse.json({
      waba_configured: false,
      templates: [],
      local_registry,
      error: "WHATSAPP_ACCESS_TOKEN or WHATSAPP_BUSINESS_ACCOUNT_ID is not configured.",
    });
  }

  try {
    const meta_res = await listMetaTemplates();
    return NextResponse.json({
      waba_configured: true,
      templates: Array.isArray(meta_res?.data) ? meta_res.data : [],
      local_registry,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not load Meta templates.";
    return NextResponse.json(
      { waba_configured: true, templates: [], local_registry, error: message },
      { status: 502 },
    );
  }
}

export async function POST(request: Request) {
  const session = await require_admin_session("super_admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  const raw_body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!raw_body || typeof raw_body.action !== "string") {
    return NextResponse.json({ error: "Missing action ('generate' or 'register')." }, { status: 400 });
  }

  // Action 1: Design a Meta-compliant WhatsApp template using Claude Haiku 5.5
  if (raw_body.action === "generate") {
    const parsed = generate_schema.safeParse(raw_body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid prompt." },
        { status: 400 },
      );
    }

    const systemPrompt = `You are a Meta WhatsApp Business Cloud API Template Designer for Strike (an email-to-WhatsApp intelligence assistant at https://strike.mohitkumawat.in).

Design a high-approval-rate WhatsApp message template that strictly obeys Meta's review policies:
1. "name": lowercase snake_case only (a-z, 0-9, _), prefixed with "strike_", e.g. "strike_trial_limit_v1".
2. "category": "${parsed.data.category}" (for UTILITY templates, keep wording strictly transactional/account-alert — zero promotional hype, discounts, or upsell pushiness so Meta approves it as UTILITY rather than re-categorizing to MARKETING).
3. "headerText": crisp plain title (max 55 chars, no newlines, no emojis).
4. "bodyText": plain, friendly everyday English (no technical jargon like AI/API/webhook/database/tokens). Use sequential placeholders {{1}}, {{2}} only where dynamic values belong. Never start or end the body directly with a {{n}} placeholder. Keep generous real text around variables.
5. "sampleVariables": realistic example string for EVERY {{n}} placeholder in exact order (no newlines or tabs).
6. "footerText": short subtle footer (max 55 chars), e.g. "Strike Email Intelligence".
7. "buttons": 1 to 2 useful buttons (QUICK_REPLY text <= 25 chars, or URL pointing to https://strike.mohitkumawat.in/dashboard or https://strike.mohitkumawat.in/pricing).
8. "complianceNotes": 1 concise sentence explaining why this template complies with Meta ${parsed.data.category} rules.

Output valid JSON only with keys:
{
  "name": string,
  "category": "UTILITY" | "MARKETING" | "AUTHENTICATION",
  "language": "${parsed.data.language}",
  "description": string,
  "headerText": string,
  "bodyText": string,
  "footerText": string,
  "sampleVariables": string[],
  "buttons": [
    { "type": "QUICK_REPLY", "text": string, "payload": string } |
    { "type": "URL", "text": string, "url": string }
  ],
  "complianceNotes": string
}`;

    try {
      const ai_res = await generateStructuredAiJson<Record<string, unknown>>({
        systemPrompt,
        userPrompt: `Design a WhatsApp ${parsed.data.category} template (${parsed.data.language}) for this Strike use case:\n\n${parsed.data.prompt}`,
        responseSchemaName: "WhatsAppTemplateDraft",
      });

      const draft = normalize_generated_template(
        ai_res.data || {},
        parsed.data.category,
        parsed.data.language,
      );

      return NextResponse.json({
        draft,
        model: ai_res.model,
        input_tokens: ai_res.inputTokens ?? null,
        output_tokens: ai_res.outputTokens ?? null,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Claude could not generate a template draft.";
      return NextResponse.json({ error: message }, { status: 502 });
    }
  }

  // Action 2: Register an approved template directly with Meta Graph API
  if (raw_body.action === "register") {
    const parsed = register_schema.safeParse(raw_body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid template specification." },
        { status: 400 },
      );
    }

    const d = parsed.data;
    const expected_vars = count_body_placeholders(d.bodyText);
    if (expected_vars > 0 && d.sampleVariables.length < expected_vars) {
      return NextResponse.json(
        {
          error: `Body contains ${expected_vars} variable placeholder(s) ({{1}}..{{${expected_vars}}}), so you must provide ${expected_vars} sample value(s) for Meta review.`,
        },
        { status: 400 },
      );
    }

    const template_def: WhatsAppTemplateDefinition = {
      name: d.name,
      category: d.category,
      language: d.language,
      description: d.description || `Super Admin registered ${d.category} template`,
      headerText: d.headerText || undefined,
      bodyText: d.bodyText,
      footerText: d.footerText || undefined,
      buttons: d.buttons,
      sampleVariables: expected_vars > 0 ? d.sampleVariables.slice(0, expected_vars) : undefined,
    };

    try {
      const meta_result = await registerTemplateWithMeta(template_def);

      await record_audit_log({
        actor_id: session.profile.user_id,
        actor_email: session.profile.email,
        actor_role: session.profile.role,
        action: "WHATSAPP_TEMPLATE_REGISTERED",
        target_type: "whatsapp_template",
        target_id: d.name,
        metadata: {
          name: d.name,
          category: d.category,
          language: d.language,
          meta_id: meta_result?.id ?? null,
          meta_status: meta_result?.status ?? "PENDING",
        },
        ip_address: get_request_ip(request),
      });

      return NextResponse.json({
        ok: true,
        meta: meta_result,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to register template with Meta.";
      return NextResponse.json({ error: message }, { status: 502 });
    }
  }

  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}

export async function DELETE(request: Request) {
  const session = await require_admin_session("super_admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  const parsed = delete_schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid template name." }, { status: 400 });
  }

  try {
    const meta_result = await deleteMetaTemplate(parsed.data.name);

    await record_audit_log({
      actor_id: session.profile.user_id,
      actor_email: session.profile.email,
      actor_role: session.profile.role,
      action: "WHATSAPP_TEMPLATE_DELETED",
      target_type: "whatsapp_template",
      target_id: parsed.data.name,
      metadata: { name: parsed.data.name },
      ip_address: get_request_ip(request),
    });

    return NextResponse.json({ ok: true, meta: meta_result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete template from Meta.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

const wa_broadcast_schema = z.object({
  recipients: z
    .array(
      z.object({
        user_id: z.string().uuid().nullable().optional(),
        email: z.string().email(),
        name: z.string().max(120).optional(),
        phone: z.string().trim().min(7).max(24),
      }),
    )
    .min(1)
    .max(200),
  category: z.enum(["beta_extension", "offer", "announcement", "notice"]).default("announcement"),
  title: z.string().trim().min(2).max(80),
  body: z.string().trim().min(5).max(950),
  segment_label: z.string().max(120).optional().default("Selected WhatsApp Users"),
  allow_template_fallback: z.boolean().optional().default(true),
});

/**
 * PUT /api/admin/whatsapp-templates — Super Admin Official Strike WhatsApp Broadcast
 * Sends utility/announcement messages strictly via the official Strike Business number
 * (free text inside an open 24h window, or approved Utility template when window is closed).
 */
export async function PUT(request: Request) {
  const session = await require_admin_session("super_admin");
  if ("error" in session) {
    return NextResponse.json({ error: session.error }, { status: session.status });
  }

  if (!process.env.WHATSAPP_ACCESS_TOKEN || !process.env.WHATSAPP_PHONE_NUMBER_ID) {
    return NextResponse.json(
      { error: "Official Strike WhatsApp Business credentials are not configured." },
      { status: 503 },
    );
  }

  const parsed = wa_broadcast_schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please select at least one user with a connected WhatsApp number and enter a message." },
      { status: 400 },
    );
  }

  const db = createSupabaseAdminClient();
  const userIds = parsed.data.recipients
    .map((r) => r.user_id)
    .filter((id): id is string => Boolean(id));

  // Check each user's live 24h chat window so open sessions send free text (₹0)
  // and closed sessions cleanly fall back to the Meta-approved Utility template.
  const windowOpenByUser = new Map<string, boolean>();
  if (userIds.length > 0) {
    const { data: settingsRows } = await db
      .from("user_settings")
      .select("user_id, notification_preferences")
      .in("user_id", userIds);
    const nowMs = Date.now();
    for (const row of settingsRows || []) {
      const prefs = (row.notification_preferences && typeof row.notification_preferences === "object"
        ? row.notification_preferences
        : {}) as Record<string, unknown>;
      const exp = typeof prefs.window_expires_at === "string" ? Date.parse(prefs.window_expires_at) : NaN;
      windowOpenByUser.set(row.user_id, Number.isFinite(exp) && exp > nowMs);
    }
  }

  // Deduplicate by normalized phone number so nobody gets the same broadcast twice
  const uniqueByPhone = new Map<
    string,
    { user_id: string | null; email: string; first_name: string; phone: string }
  >();
  for (const r of parsed.data.recipients) {
    const phoneKey = r.phone.replace(/[^\d+]/g, "");
    if (!phoneKey || uniqueByPhone.has(phoneKey)) continue;
    const first_name = (r.name || "").trim().split(/\s+/)[0] || r.email.split("@")[0] || "there";
    uniqueByPhone.set(phoneKey, {
      user_id: r.user_id || null,
      email: r.email.toLowerCase(),
      first_name,
      phone: phoneKey,
    });
  }

  let sent_count = 0;
  let free_window_count = 0;
  let template_fallback_count = 0;
  let failed_count = 0;
  const failed_items: Array<{ email: string; phone: string; error: string }> = [];

  for (const rec of uniqueByPhone.values()) {
    const personalizedTitle = parsed.data.title.replace(/\{\{\s*name\s*\}\}/gi, rec.first_name);
    const personalizedBody = parsed.data.body.replace(/\{\{\s*name\s*\}\}/gi, rec.first_name);
    const isWindowOpen = rec.user_id ? windowOpenByUser.get(rec.user_id) === true : false;

    try {
      if (isWindowOpen) {
        const formatted = [
          `*${personalizedTitle}*`,
          "",
          personalizedBody,
          "",
          "— _Strike Team_",
        ].join("\n");
        await sendWhatsAppMessage(
          rec.phone,
          "text",
          { body: formatted },
          { user_id: rec.user_id || undefined, text_body_override: formatted },
        );
        sent_count++;
        free_window_count++;
      } else if (parsed.data.allow_template_fallback) {
        const template = WHATSAPP_TEMPLATES.URGENT_EMAIL_ALERT;
        const singleLineBody = personalizedBody
          .replace(/[\r\n\t]+/g, " ")
          .replace(/\s{2,}/g, " ")
          .trim();
        const components = formatTemplateComponents(template, [
          "Strike Team",
          personalizedTitle.slice(0, 50),
          singleLineBody.slice(0, 150),
        ]);
        await sendWhatsAppTemplate(
          rec.phone,
          template.name,
          template.language,
          components,
          { user_id: rec.user_id || undefined },
        );
        sent_count++;
        template_fallback_count++;
      } else {
        failed_count++;
        if (failed_items.length < 20) {
          failed_items.push({
            email: rec.email,
            phone: rec.phone,
            error: "24h window closed (template fallback disabled)",
          });
        }
      }
    } catch (err) {
      failed_count++;
      if (failed_items.length < 20) {
        failed_items.push({
          email: rec.email,
          phone: rec.phone,
          error: err instanceof Error ? err.message : "WhatsApp delivery failed",
        });
      }
    }
  }

  await record_audit_log({
    actor_id: session.profile.user_id,
    actor_email: session.profile.email,
    actor_role: session.profile.role,
    action: "ADMIN_WHATSAPP_BROADCAST_SENT",
    target_type: "whatsapp_broadcast",
    metadata: {
      category: parsed.data.category,
      title: parsed.data.title,
      body: parsed.data.body,
      segment_label: parsed.data.segment_label,
      recipient_count: uniqueByPhone.size,
      sent_count,
      free_window_count,
      template_fallback_count,
      failed_count,
    },
    ip_address: get_request_ip(request),
  });

  return NextResponse.json({
    success: sent_count > 0,
    sent_count,
    free_window_count,
    template_fallback_count,
    failed_count,
    failed_items,
  });
}
