import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/common/security/integration-auth";
import { createSupabaseAdminClient } from "@/database/supabase/server";
import { runMailboxSyncPage } from "@/modules/email/ingestion/coordinator";
import { runProcessingBatch } from "@/modules/processing/pipeline";
import { runDeliveryOutbox } from "@/modules/whatsapp/outbox";
import { checkAndRenew24hWindows } from "@/modules/whatsapp/whatsapp";
import { check_trial_milestones_for_active_users } from "@/modules/billing/credits.service";

export const maxDuration = 60;

export async function GET(request: Request) {
    if (!isCronAuthorized(request))
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const db = createSupabaseAdminClient();
    
    // Queue and sync all connected mailboxes (essential for IMAP & Outlook polling, plus Gmail fallback)
    const { data: accounts } = await db
        .from("email_accounts")
        .select("id, user_id")
        .eq("connection_status", "connected")
        .limit(20);
    for (const account of accounts || []) {
        await db.rpc("strike_request_sync", { p_account: account.id });
    }

    const results = [];
    try {
        for (const account of (accounts || []).slice(0, 10)) {
            results.push(await runMailboxSyncPage(db, account.user_id, account.id));
        }
        results.push(await runProcessingBatch(db, 15, 2));
        results.push(await runDeliveryOutbox(db));
        results.push(await checkAndRenew24hWindows(db));
        results.push(await check_trial_milestones_for_active_users(db));
    } catch (e) {
        console.error("Worker pipeline error:", e);
    }
    
    return NextResponse.json({ results });
}
