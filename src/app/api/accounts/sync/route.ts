import { NextResponse, after } from "next/server";
import { createSupabaseServerClient, createSupabaseAdminClient } from "@/database/supabase/server";
import { requestMailboxSync, runMailboxSyncPage } from "@/modules/email/ingestion/coordinator";
import { runProcessingBatch } from "@/modules/processing/pipeline";
import { runDeliveryOutbox } from "@/modules/whatsapp/outbox";
import { get_user_max_mailboxes } from "@/modules/billing/credits.service";
import {
  IMAP_PRESETS,
  type ImapPresetKey,
  serialize_encrypted_imap_credentials,
  upsert_connected_email_account,
  verify_and_resolve_imap_credentials,
} from "@/modules/email/providers/email-provider";

export const maxDuration = 60;

export async function POST(request: Request) {
    try {
        const db = await createSupabaseServerClient();
        const { data: { user }, error } = await db.auth.getUser();
        if (error || !user)
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        const body = await request.json().catch(() => ({}));
        const admin = createSupabaseAdminClient();

        // ══════ ACTION 1: Connect Business Domain / Webmail Mailbox via Read-Only TLS IMAP ══════
        if (body.action === "connect_imap") {
            const presetRaw = String(body.preset || "hostinger").toLowerCase();
            const preset: ImapPresetKey =
                presetRaw in IMAP_PRESETS ? (presetRaw as ImapPresetKey) : "custom";
            const emailInput = String(body.email || "").trim().toLowerCase();
            const passwordInput = String(body.password || "");
            const hostInput = typeof body.host === "string" ? body.host.trim() : "";
            const portInput = Number(body.port) || 993;

            const [max_mailboxes, existing_res] = await Promise.all([
                get_user_max_mailboxes(admin, user.id),
                admin.from("email_accounts").select("id, email_address").eq("user_id", user.id),
            ]);
            const existing = existing_res.data || [];
            const already_connected = existing.some(
                (acc) => acc.email_address.toLowerCase() === emailInput,
            );
            if (!already_connected && existing.length >= max_mailboxes) {
                return NextResponse.json(
                    {
                        error: `Your current plan supports up to ${max_mailboxes} connected mailboxes. Disconnect an existing mailbox before adding a new one.`,
                    },
                    { status: 403 },
                );
            }

            try {
                // 1. Live TLS port 993 read-only handshake (auto-resolves Zoho .in/.com or custom imap.<domain>)
                const verifiedCreds = await verify_and_resolve_imap_credentials({
                    preset,
                    email: emailInput,
                    password: passwordInput,
                    host: hostInput,
                    port: portInput,
                });

                // 2. Encrypt credentials with AES-256-GCM before storing (uses DNS-verified preset badge)
                const resolvedPreset = verifiedCreds.preset || preset;
                const encryptedCreds = serialize_encrypted_imap_credentials(verifiedCreds);
                const savedAccount = await upsert_connected_email_account(admin, {
                    userId: user.id,
                    provider: "imap",
                    emailAddress: verifiedCreds.email,
                    encryptedCredentials: encryptedCreds,
                    grantedScopes: [`strike_provider:imap:${resolvedPreset}`, "imap.readonly"],
                    providerUserId: `imap:${verifiedCreds.host}`,
                });

                // 3. Queue and run initial bounded sync (latest 20 emails) immediately
                await requestMailboxSync(admin, savedAccount.id);
                const initialSync = await runMailboxSyncPage(admin, user.id, savedAccount.id);

                after(async () => {
                    try {
                        const { notify_mailbox_connected_whatsapp } = await import("@/modules/whatsapp/whatsapp");
                        const { notify_owner_activity_via_smtp, record_audit_log } = await import("@/modules/admin/admin-auth.service");
                        const providerLabel = IMAP_PRESETS[resolvedPreset]?.label || "Business Mail";
                        const nowIso = new Date().toISOString();
                        await notify_mailbox_connected_whatsapp(admin, {
                            userId: user.id,
                            emailAddress: verifiedCreds.email,
                            providerLabel,
                        });
                        await record_audit_log({
                            actor_id: user.id,
                            actor_email: user.email || verifiedCreds.email,
                            actor_role: "user",
                            action: "MAILBOX_CONNECTED",
                            target_type: "email_account",
                            target_id: savedAccount.id,
                            metadata: { mailbox_email: verifiedCreds.email, provider: providerLabel },
                        });
                        await notify_owner_activity_via_smtp({
                            event_type: "mailbox_connected",
                            user_email: user.email || verifiedCreds.email,
                            headline: `New mailbox connected: ${verifiedCreds.email}`,
                            details: [
                                { label: "Connected Mailbox", value: verifiedCreds.email },
                                { label: "Provider", value: providerLabel },
                            ],
                            timestamp_iso: nowIso,
                        });
                        await runProcessingBatch(admin, 15, 2, user.id);
                        await runDeliveryOutbox(admin, user.id, 15, { waitForDebounce: true });
                    } catch (bgErr) {
                        console.error("Initial IMAP background processing error:", bgErr);
                    }
                });

                return NextResponse.json({
                    success: true,
                    emailAddress: verifiedCreds.email,
                    host: verifiedCreds.host,
                    imported: initialSync.processed || 0,
                    message: `Connected ${verifiedCreds.email} and synced ${initialSync.processed || 0} recent emails.`,
                });
            } catch (imapErr) {
                const friendly =
                    imapErr instanceof Error
                        ? imapErr.message
                        : "Could not verify mailbox connection.";
                return NextResponse.json({ error: friendly }, { status: 400 });
            }
        }

        // ══════ ACTION 2: Sync Connected Mailboxes (Gmail, Microsoft 365/Outlook, and IMAP) ══════
        let query = db.from("email_accounts").select("id").eq("user_id", user.id).eq("connection_status", "connected");
        if (body.accountId)
            query = query.eq("id", body.accountId);
        const { data: accounts, error: queryError } = await query;
        if (queryError)
            throw queryError;
        if (!accounts?.length)
            return NextResponse.json({ error: "No connected mailboxes found." }, { status: 404 });
        for (const account of accounts)
            await requestMailboxSync(admin, account.id);

        // Await the Gmail sync page directly so last_successful_sync_at and newly imported emails
        // are already persisted before the UI refreshes; keep AI processing + WhatsApp delivery in after()
        let imported_count = 0;
        for (const account of accounts) {
            const sync_result = await runMailboxSyncPage(admin, user.id, account.id);
            imported_count += sync_result.processed || 0;
        }

        after(async () => {
            try {
                // Run AI classification/triage batch
                await runProcessingBatch(admin, 15, 3, user.id);
                // Send any pending WhatsApp messages (honors 30s sliding batch hold, instant for OTPs)
                await runDeliveryOutbox(admin, user.id, 15, { waitForDebounce: true });
            } catch (err) {
                console.error("Manual sync background processing error:", err);
            }
        });

        return NextResponse.json({
            success: true,
            imported: imported_count,
            message: imported_count > 0
                ? `Synced ${imported_count} new email${imported_count === 1 ? "" : "s"} across ${accounts.length} mailbox${accounts.length === 1 ? "" : "es"}.`
                : `Checked ${accounts.length} mailbox${accounts.length === 1 ? "" : "es"} — you are up to date.`,
        }, { status: 200 });
    }
    catch {
        return NextResponse.json({ error: "Could not queue mailbox sync." }, { status: 503 });
    }
}

