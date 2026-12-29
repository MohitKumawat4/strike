import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { gmail_v1 } from "googleapis";
import { getPipelineControls, afterResume } from "@/common/pipeline-controls";
import { createGmailGateway } from "../providers/gmail/gmail.client";
import { isGmailNotFound } from "../providers/gmail/gmail.errors";
import {
    fetch_imap_messages_page,
    fetch_outlook_messages_page,
    resolve_account_provider,
} from "../providers/email-provider";
import { decodeHtmlEntities, extractCleanEmailContent } from "./email-content";
import { logLayerError } from "@/common/logging/layer-logger";
export async function requestMailboxSync(db: SupabaseClient, accountId: string) {
    const { error } = await db.rpc("strike_request_sync", { p_account: accountId });
    if (error)
        throw error;
}
export function normalizeGmailMessage(m: gmail_v1.Schema$Message) {
    const header = (name: string) => m.payload?.headers?.find(h => h.name?.toLowerCase() === name.toLowerCase())?.value || "";
    const snippet = decodeHtmlEntities(m.snippet || "");
    const body = extractCleanEmailContent(m.payload, snippet);
    const attachments = (part: gmail_v1.Schema$MessagePart): boolean => Boolean(part.filename) || Boolean(part.parts?.some(attachments));
    return { provider_message_id: m.id, thread_id: m.threadId || null, sender: { raw: decodeHtmlEntities(header("From")) }, recipients: [{ raw: header("To") }], subject: decodeHtmlEntities(header("Subject") || "(No Subject)"), snippet, body_text: body.bodyText, body_html: body.bodyHtml || null, received_at: new Date(Number(m.internalDate) || Date.parse(header("Date")) || Date.now()).toISOString(), has_attachments: m.payload ? attachments(m.payload) : false, labels: m.labelIds || [] };
}
const INITIAL_SYNC_MAX_MESSAGES = 20;
const PAGE_BATCH_SIZE = 20;

interface SyncJobRow {
    account_id: string;
    generation: number;
    claimed_generation: number;
    status: string;
    mode: string;
    page_offset: number;
    page_token: string | null;
    baseline: string | null;
    start_history_id: string | null;
    attempts: number;
}

/**
 * Atomically claims a sync job for a specific mailbox (if accountId is provided)
 * so one busy/backfilling mailbox can never starve another mailbox's real-time push.
 */
async function claim_mailbox_sync_job(
    db: SupabaseClient,
    owner: string,
    userId?: string,
    accountId?: string
): Promise<SyncJobRow | undefined> {
    if (!accountId) {
        const { data: jobs, error } = await db.rpc("strike_claim_sync", { p_owner: owner, p_user: userId ?? null });
        if (error)
            throw error;
        return jobs?.[0] as SyncJobRow | undefined;
    }

    const now_iso = new Date().toISOString();
    const lease_expires_iso = new Date(Date.now() + 2 * 60 * 1000).toISOString();

    // Read current generation first so claimed_generation matches when strike_commit_sync_page evaluates idle vs pending
    const { data: existing, error: read_error } = await db
        .from("mailbox_sync_jobs")
        .select("account_id, generation, status, lease_expires_at, next_retry_at")
        .eq("account_id", accountId)
        .maybeSingle();
    if (read_error)
        throw read_error;
    if (!existing)
        return undefined;

    const is_pending_ready =
        existing.status === "pending" &&
        (!existing.next_retry_at || Date.parse(existing.next_retry_at) <= Date.now());
    const is_expired_running =
        existing.status === "running" &&
        Boolean(existing.lease_expires_at) &&
        Date.parse(existing.lease_expires_at) < Date.now();

    if (!is_pending_ready && !is_expired_running)
        return undefined;

    // Guard against concurrent lease races by matching the exact observed status
    let claim_query = db
        .from("mailbox_sync_jobs")
        .update({
            status: "running",
            lease_owner: owner,
            lease_expires_at: lease_expires_iso,
            claimed_generation: existing.generation,
            updated_at: now_iso,
        })
        .eq("account_id", accountId)
        .eq("status", existing.status);

    if (is_expired_running) {
        claim_query = claim_query.lt("lease_expires_at", now_iso);
    }

    const { data: claimed, error: claim_error } = await claim_query.select("*").maybeSingle();
    if (claim_error)
        throw claim_error;
    return (claimed as SyncJobRow | null) ?? undefined;
}

/** One durable page per claim; every trigger uses this coordinator. */
export async function runMailboxSyncPage(db: SupabaseClient, userId?: string, accountId?: string) {
    const owner = randomUUID();
    const job = await claim_mailbox_sync_job(db, owner, userId, accountId);
    if (!job)
        return { processed: 0 };
    let account: {
        id: string;
        user_id: string;
        provider: string;
        granted_scopes: string[] | null;
        email_address: string;
        encrypted_refresh_token: string;
        history_id: string | null;
    } | undefined;
    try {
        const accountResult = await db.from("email_accounts").select("id,user_id,provider,granted_scopes,email_address,encrypted_refresh_token,history_id").eq("id", job.account_id).single();
        if (accountResult.error)
            throw accountResult.error;
        account = accountResult.data;
        if (!account)
            throw new Error("ACCOUNT_NOT_FOUND");
        const { data: settings, error: settingsError } = await db.from("user_settings").select("notification_preferences").eq("user_id", account.user_id).maybeSingle();
        if (settingsError)
            throw settingsError;
        const prefs = settings?.notification_preferences || {};
        if (!getPipelineControls(prefs).receive_emails) {
            await db.from("mailbox_sync_jobs").update({ status: "idle", lease_owner: null, lease_expires_at: null }).eq("account_id", account.id).eq("lease_owner", owner).throwOnError();
            return { processed: 0, paused: true };
        }

        const providerKind = resolve_account_provider(account);

        // ══════ PROVIDER 1: Microsoft 365 & Outlook (Graph Mail API) ══════
        if (providerKind === "outlook") {
            const outlookBatch = await fetch_outlook_messages_page({
                encryptedRefreshToken: account.encrypted_refresh_token,
                cursorIso: account.history_id,
                maxMessages: INITIAL_SYNC_MAX_MESSAGES,
            });
            if (outlookBatch.rotatedEncryptedRefreshToken) {
                await db
                    .from("email_accounts")
                    .update({
                        encrypted_refresh_token: outlookBatch.rotatedEncryptedRefreshToken,
                        updated_at: new Date().toISOString(),
                    })
                    .eq("id", account.id);
            }
            const messages = outlookBatch.messages.filter((m) =>
                afterResume(m.received_at, prefs.receive_after)
            );
            const progress = {
                mode: "initial",
                page_token: null,
                baseline: null,
                start_history_id: null,
                checkpoint: outlookBatch.checkpoint,
                done: true,
            };
            const { error: commitError } = await db.rpc("strike_commit_sync_page", {
                p_account: account.id,
                p_owner: owner,
                p_messages: messages,
                p_progress: progress,
            });
            if (commitError)
                throw commitError;
            return { processed: messages.length, missing: 0 };
        }

        // ══════ PROVIDER 2: Business Hosting & Webmail via TLS IMAP (Hostinger, Zoho, Yahoo, Custom Domain) ══════
        if (providerKind === "imap") {
            const imapBatch = await fetch_imap_messages_page({
                encryptedCredentials: account.encrypted_refresh_token,
                lastUidCursor: account.history_id,
                maxMessages: INITIAL_SYNC_MAX_MESSAGES,
            });
            const messages = imapBatch.messages.filter((m) =>
                afterResume(m.received_at, prefs.receive_after)
            );
            const progress = {
                mode: "initial",
                page_token: null,
                baseline: null,
                start_history_id: null,
                checkpoint: imapBatch.checkpoint,
                done: true,
            };
            const { error: commitError } = await db.rpc("strike_commit_sync_page", {
                p_account: account.id,
                p_owner: owner,
                p_messages: messages,
                p_progress: progress,
            });
            if (commitError)
                throw commitError;
            return { processed: messages.length, missing: 0 };
        }

        // ══════ PROVIDER 3: Google Gmail & Google Workspace ══════
        const gmail = createGmailGateway(account.encrypted_refresh_token);
        const profile = (await gmail.getProfile()).data;
        if (profile.emailAddress?.toLowerCase() !== account.email_address.toLowerCase())
            throw new Error("MAILBOX_IDENTITY_MISMATCH");
        let mode = job.mode;
        let baseline = job.baseline;
        let start = job.start_history_id;
        let page = job.page_token;
        if (mode === "initial") {
            mode = account.history_id ? "history" : "full";
            start = account.history_id;
            baseline = profile.historyId || null;
            page = null;
        }
        let ids: string[] = [];
        let next: string | null = null;
        let checkpoint: string | null = null;
        if (mode === "history") {
            if (!start) {
                mode = "full";
                baseline = profile.historyId || null;
                page = null;
            }
            else {
                try {
                    const response = await gmail.listHistory(start, page || undefined);
                    ids = [...new Set((response.data.history || []).flatMap(h => (h.messagesAdded || []).flatMap(a => a.message?.id ? [a.message.id] : [])))];
                    next = response.data.nextPageToken || null;
                    checkpoint = response.data.historyId || start;
                }
                catch (error) {
                    if (!isGmailNotFound(error))
                        throw error;
                    // History cursor expired (404): re-seed latest messages and establish a fresh baseline
                    mode = "full";
                    baseline = profile.historyId || null;
                    page = null;
                }
            }
        }
        if (mode === "full") {
            // Always anchor to the live profile.historyId so we immediately track incoming emails after this page
            baseline = profile.historyId || baseline;
            if (!baseline)
                throw new Error("MISSING_HISTORY_BASELINE");
            // Bound initial sync to the latest 20 messages instead of crawling years of Gmail archive
            const response = await gmail.listMessages(INITIAL_SYNC_MAX_MESSAGES);
            ids = (response.data.messages || []).flatMap(m => m.id ? [m.id] : []);
            next = null;
            checkpoint = baseline;
        }
        const offset = mode === job.mode ? job.page_offset || 0 : 0;
        const moreInPage = mode !== "full" && ids.length > offset + PAGE_BATCH_SIZE;
        ids = mode === "full" ? ids.slice(0, INITIAL_SYNC_MAX_MESSAGES) : ids.slice(offset, offset + PAGE_BATCH_SIZE);
        const messages = [];
        let missing = 0;
        // Small pages bound request runtime. A failed page is replayed without changing its cursor.
        const fetched = await Promise.allSettled(ids.map(id => gmail.getMessage(id)));
        for (const result of fetched) {
            if (result.status === "rejected") {
                missing++;
                console.error("Individual email fetch failed:", result.reason);
                continue;
            }
            const { data: m } = result.value;
            if (!m?.id) {
                missing++;
                continue;
            }
            const normalized = normalizeGmailMessage(m);
            if (afterResume(normalized.received_at, prefs.receive_after))
                messages.push(normalized);
        }
        let progress: Record<string, unknown> = { mode, page_token: next, baseline, start_history_id: start, done: false };
        if (moreInPage) {
            progress.page_token = page;
            progress.page_offset = offset + PAGE_BATCH_SIZE;
        }
        else if (!next) {
            // Both bounded initial sync ("full") and completed incremental sync ("history")
            // immediately commit checkpoint + last_successful_sync_at and return to "initial" idle state
            progress = { mode: "initial", page_token: null, baseline: null, start_history_id: null, checkpoint, done: true };
        }
        const { error: commitError } = await db.rpc("strike_commit_sync_page", { p_account: account.id, p_owner: owner, p_messages: messages, p_progress: progress });
        if (commitError)
            throw commitError;
        if (missing)
            await logLayerError({ layer: "ingestion", severity: "warning", userId: account.user_id, accountId: account.id, errorCode: "GMAIL_MESSAGES_UNAVAILABLE", errorMessage: `${missing} messages were unavailable during import.`, technicalDetails: { operation: "messages.get", httpStatus: 404, count: missing, correlationId: owner }, supabaseClient: db });
        return { processed: messages.length, missing };
    }
    catch (error) {
        const message = error instanceof Error ? error.message : JSON.stringify(error);
        const attempts = job.attempts + 1;
        await db.from("mailbox_sync_jobs").update({ status: attempts >= 5 ? "failed" : "pending", attempts, next_retry_at: new Date(Date.now() + Math.min(300000, 15000 * 2 ** attempts)).toISOString(), error_message: message, lease_owner: null, lease_expires_at: null }).eq("account_id", job.account_id).eq("lease_owner", owner).throwOnError();
        await logLayerError({ layer: "ingestion", severity: "error", userId: account?.user_id, accountId: job.account_id, errorCode: "MAILBOX_SYNC_FAILED", errorMessage: message, technicalDetails: { mode: job.mode, correlationId: owner, retryable: attempts < 5 }, supabaseClient: db });
        return { processed: 0, error: message };
    }
}
