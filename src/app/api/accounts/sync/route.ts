import { NextResponse, after } from "next/server";
import { createSupabaseServerClient, createSupabaseAdminClient } from "@/database/supabase/server";
import { requestMailboxSync, runMailboxSyncPage } from "@/modules/email/ingestion/coordinator";
import { runProcessingBatch } from "@/modules/processing/pipeline";
import { runDeliveryOutbox } from "@/modules/whatsapp/outbox";

export const maxDuration = 60;

export async function POST(request: Request) {
    try {
        const db = await createSupabaseServerClient();
        const { data: { user }, error } = await db.auth.getUser();
        if (error || !user)
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        const body = await request.json().catch(() => ({}));
        let query = db.from("email_accounts").select("id").eq("user_id", user.id).eq("provider", "gmail").eq("connection_status", "connected");
        if (body.accountId)
            query = query.eq("id", body.accountId);
        const { data: accounts, error: queryError } = await query;
        if (queryError)
            throw queryError;
        if (!accounts?.length)
            return NextResponse.json({ error: "No connected Gmail accounts." }, { status: 404 });
        const admin = createSupabaseAdminClient();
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

