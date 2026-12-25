/* ══════ The Triage feature starts here ══════ */
import { generateStructuredAiJson } from "./ai.client";
import { decodeHtmlEntities } from "@/modules/email/ingestion/email-content";

export const TRIAGE_PROMPT_VERSION = "2026.12.human-first";

export type UserCustomPriorityRules = {
  instructions?: string;
  vipSenders?: string[];
  ignoreKeywords?: string[];
};

export type SummaryStyle = "brief" | "standard" | "detailed";

export type TriageInput = {
  subject: string;
  sender: string;
  recipient?: string;
  snippet?: string;
  bodyText?: string;
  userCustomRules?: UserCustomPriorityRules;
  summaryStyle?: SummaryStyle;
};

export type ExtractedActionItem = {
  action: string;
  deadline?: string;
  assignee?: string;
};

export type TriageResult = {
  category: "important" | "normal" | "promotional" | "spam";
  importance: number;
  confidence: number;
  reason: string;
  summary_text?: string;
  extracted_items?: ExtractedActionItem[];
};

function cleanSummaryOutputText(text: string): string {
  if (!text) return "";
  let cleaned = decodeHtmlEntities(text).trim();
  cleaned = cleaned.replace(/^(Executive\s+summary|Summary|Key\s+takeaways?|Brief):\s*/i, "");
  return cleaned;
}

/**
 * Builds the AI prompt instructions for single-pass classification, scoring,
 * and executive summary generation, incorporating user-defined VIP and custom rules.
 */
export function buildTriagePrompt(input: TriageInput): { systemPrompt: string; userPrompt: string } {
  let customInstructionsSection = "";
  if (input.userCustomRules) {
    const { instructions, vipSenders, ignoreKeywords } = input.userCustomRules;
    const rulesList: string[] = [];

    if (instructions && instructions.trim()) {
      rulesList.push(`- USER EXPLICIT PRIORITY GUIDANCE: ${instructions.trim()}`);
    }
    if (vipSenders && vipSenders.length > 0) {
      rulesList.push(`- VIP SENDER DOMAINS/ADDRESSES (Always score ≥ 0.85 Important): ${vipSenders.join(", ")}`);
    }
    if (ignoreKeywords && ignoreKeywords.length > 0) {
      rulesList.push(`- USER IGNORE / LOW-PRIORITY PATTERNS (Score < 0.30): ${ignoreKeywords.join(", ")}`);
    }

    if (rulesList.length > 0) {
      customInstructionsSection = `\n\nUSER-DEFINED CUSTOM TRIAGE PREFERENCES (STRICT PRIORITY):\n${rulesList.join("\n")}`;
    }
  }

  // Match user-selected summary length preference from WhatsApp & Rules settings
  const summary_length_guide =
    input.summaryStyle === "brief"
      ? "Provide a crisp 1-sentence executive summary addressed directly to the recipient in second person ('you'), covering only the single most important takeaway."
      : input.summaryStyle === "detailed"
      ? "Provide a thorough 4-5 sentence executive summary addressed directly to the recipient in second person ('you'), covering full context, key dates/figures, and next steps."
      : "Provide a crisp 2-3 sentence executive summary addressed directly to the recipient in second person ('you'), explaining what the email is about and what is needed.";

  const systemPrompt = `You are Strike AI, an intelligent personal email briefing assistant.
Strike's core philosophy: "Important" does NOT mean only corporate emergencies — it means anything a user should NOT miss or ignore as background noise. Only exclude spam, bulk promotions, marketing newsletters, and ignorable digests.

Your task is to analyze incoming emails in a single pass to:
1. Classify them into one of four categories:
   - "important" (score 0.65–0.98) — ALWAYS classify as "important" if ANY of these apply:
     • True urgent/emergency alerts (score 0.92–0.98 ONLY for genuine emergencies): security/fraud alerts, OTPs, failed payments, same-day/overdue deadlines, flight/train cancellations, or critical urgent escalations.
     • Direct human-to-human emails (score 0.72–0.88): any personal Gmail/Outlook/work message from a real person (friend, family, colleague, client, recruiter, LinkedIn direct message, or even a short "Hi" / casual check-in — must NOT be missed, but reserve 0.92+ strictly for genuine emergencies).
     • Emails with questions expecting a reply, plans, upcoming calls/events/meetings, reminders, or concrete to-dos (score 0.75–0.89, or 0.92+ only if due today/urgent).
     • Routine transactional / daily-life alerts (score 0.65–0.85): bills, invoices, receipts for real orders, bookings, delivery tracking, job interview updates.
   - "normal" (score 0.30–0.55) — Automated non-urgent FYI notifications or passive confirmations with zero human conversation and zero required action (e.g., automated "we received your submission" receipts).
   - "promotional" (score 0.05–0.25) — Marketing campaigns, newsletters, product discounts, coupons, sales blasts, weekly digests, job-board digests, or social/forum digests (Quora, Product Hunt, Naukri promos, etc.).
   - "spam" (score 0.00–0.15) — Unsolicited bulk junk, scam attempts, phishing, unwanted mass spam.${customInstructionsSection}
2. ${summary_length_guide}
3. Extract any specific actionable tasks, reminders, calls, or to-dos with deadlines.

Output valid JSON matching this schema:
{
  "category": "important" | "normal" | "promotional" | "spam",
  "importance": number, // 0.00 to 1.00 (0.92-0.98 ONLY for true emergencies/OTPs/same-day deadlines; 0.70-0.88 for direct human emails & daily-life alerts; 0.05-0.25 for promo/newsletters/spam)
  "confidence": number, // 0.00 to 1.00
  "reason": string, // 1-2 sentence justification for the classification
  "summary_text": string, // Direct executive brief (do not prefix with "Summary:")
  "extracted_items": [
    {
      "action": string, // Specific action item, reminder, or task
      "deadline": string, // Mentioned deadline or "None"
      "assignee": string // Person responsible or "You"
    }
  ]
}`;

  const userPrompt = `Analyze the following email:
From: ${input.sender}
To: ${input.recipient || "User"}
Subject: ${input.subject}
Preview Snippet: ${input.snippet || "(No snippet)"}

Message Content:
${(input.bodyText || input.snippet || "").slice(0, 1800)}

Respond with JSON only.`;

  return { systemPrompt, userPrompt };
}

/**
 * Evaluates an email using AI structured JSON generation in a single pass,
 * generating classification, importance score, executive brief, and action items.
 */
export async function triageEmailWithAi(
  params: TriageInput
): Promise<{
  result: TriageResult;
  model: string;
  promptVersion: string;
  inputTokens?: number;
  outputTokens?: number;
}> {
  const { systemPrompt, userPrompt } = buildTriagePrompt(params);

  try {
    const aiResponse = await generateStructuredAiJson<{
      category: "important" | "normal" | "promotional" | "spam";
      importance: number;
      confidence: number;
      reason: string;
      summary_text?: string;
      extracted_items?: Array<{
        action?: string;
        deadline?: string;
        assignee?: string;
      }>;
    }>({
      systemPrompt,
      userPrompt,
      responseSchemaName: "EmailTriageAndSummaryResult",
    });

    const validCategories = ["important", "normal", "spam", "promotional"] as const;
    const category = validCategories.includes(aiResponse.data.category)
      ? aiResponse.data.category
      : "normal";

    const importance = Math.max(0, Math.min(1, Number(aiResponse.data.importance) || 0.5));
    const confidence = Math.max(0, Math.min(1, Number(aiResponse.data.confidence) || 0.8));

    const rawSummary = aiResponse.data.summary_text || params.snippet || params.subject || "";
    const summaryText = cleanSummaryOutputText(rawSummary);

    const extractedItems = (Array.isArray(aiResponse.data.extracted_items)
      ? aiResponse.data.extracted_items
      : []
    ).map((item: { action?: string; deadline?: string; assignee?: string }) => ({
      action: decodeHtmlEntities(item.action || ""),
      deadline: item.deadline ? decodeHtmlEntities(item.deadline) : "None",
      assignee: item.assignee ? decodeHtmlEntities(item.assignee) : "You",
    }));

    return {
      result: {
        category,
        importance: Number(importance.toFixed(2)),
        confidence: Number(confidence.toFixed(2)),
        reason: aiResponse.data.reason || "Processed via Strike single-pass AI.",
        summary_text: summaryText,
        extracted_items: extractedItems,
      },
      model: aiResponse.model,
      promptVersion: TRIAGE_PROMPT_VERSION,
      inputTokens: aiResponse.inputTokens,
      outputTokens: aiResponse.outputTokens,
    };
  } catch (error) {
    console.warn("AI single-pass triage failed, falling back to deterministic heuristic classification:", error);
    // Advanced deterministic heuristic classification engine
    const textToAnalyze = `${params.subject} ${params.sender} ${params.snippet || ""} ${params.bodyText || ""}`.toLowerCase();

    // 1. Check for Important / Urgent
    const isImportant =
      textToAnalyze.includes("urgent") ||
      textToAnalyze.includes("action required") ||
      textToAnalyze.includes("important:") ||
      textToAnalyze.includes("invoice") ||
      textToAnalyze.includes("payment") ||
      textToAnalyze.includes("billing") ||
      textToAnalyze.includes("security alert") ||
      textToAnalyze.includes("verification code") ||
      textToAnalyze.includes("contract") ||
      textToAnalyze.includes("deadline") ||
      textToAnalyze.includes("interview") ||
      textToAnalyze.includes("meeting scheduled");

    // 2. Check for Promotional / Marketing
    const isPromotional =
      textToAnalyze.includes("unsubscribe") ||
      textToAnalyze.includes("newsletter") ||
      textToAnalyze.includes("special offer") ||
      textToAnalyze.includes("discount") ||
      textToAnalyze.includes("sale") ||
      textToAnalyze.includes("promo") ||
      textToAnalyze.includes("% off") ||
      textToAnalyze.includes("deals") ||
      textToAnalyze.includes("digest");

    // 3. Check for Spam
    const isSpam =
      textToAnalyze.includes("winner") ||
      textToAnalyze.includes("lottery") ||
      textToAnalyze.includes("crypto gift") ||
      textToAnalyze.includes("claim prize");

    let category: "important" | "normal" | "promotional" | "spam" = "normal";
    let importance = 0.50;
    let reason = "Standard correspondence without immediate action triggers.";

    if (isSpam) {
      category = "spam";
      importance = 0.05;
      reason = "Detected suspicious marketing or spam characteristics.";
    } else if (isImportant) {
      category = "important";
      importance = 0.88;
      reason = "Contains urgent keywords, billing details, or explicit action triggers.";
    } else if (isPromotional) {
      category = "promotional";
      importance = 0.20;
      reason = "Marketing newsletter or promotional discount communication.";
    }

    return {
      result: {
        category,
        importance,
        confidence: 0.85,
        reason,
        summary_text: params.snippet || params.subject || "",
        extracted_items: [],
      },
      model: "strike-heuristic-classifier",
      promptVersion: TRIAGE_PROMPT_VERSION,
    };
  }
}
/* ══════ The Triage feature ends here ══════ */
