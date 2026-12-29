import { NextResponse, after } from "next/server";
import { verifyPubSubRequest } from "@/common/security/integration-auth";
import { createSupabaseAdminClient } from "@/database/supabase/server";
import { requestMailboxSync, runMailboxSyncPage } from "@/modules/email/ingestion/coordinator";
import { runProcessingBatch } from "@/modules/processing/pipeline";
import { runDeliveryOutbox } from "@/modules/whatsapp/outbox";

export const maxDuration = 60;

export async function POST(request: Request) {
    if (!await verifyPubSubRequest(request))
        return NextResponse.json({ error: "Unauthorized push" }, { status: 401 });
    let email: string;
    try {
        const body = await request.json();
        const payload = JSON.parse(Buffer.from(body.message.data, "base64").toString("utf8"));
        if (typeof payload.emailAddress !== "string")
            throw new Error();
        email = payload.emailAddress;
    }
    catch {
        return NextResponse.json({ status: "ignored", reason: "Invalid payload" });
    }
    try {
        const db = createSupabaseAdminClient();
        const { data: rawAccounts, error } = await db.from("email_accounts").select("id, user_id, granted_scopes").eq("provider", "gmail").eq("email_address", email).eq("connection_status", "connected");
        if (error)
            throw error;
        const accounts = (rawAccounts || []).filter(
            (a) => !((a.granted_scopes as string[] | null) || []).some((s) => s.startsWith("strike_provider:"))
        );
        for (const account of accounts || [])
            await requestMailboxSync(db, account.id);

        // Run real-time background processing via Next.js after() without blocking the 200 response to Google Pub/Sub
        if (accounts && accounts.length > 0) {
            after(async () => {
                try {
                    // Drain the exact mailbox(es) that received this Gmail push so no mailbox starves another
                    for (const account of accounts) {
                        await runMailboxSyncPage(db, account.user_id, account.id);
                    }
                    // Run AI triage and summarization batch for pending messages
                    await runProcessingBatch(db, 15, 2);
                    // Deliver pending important alerts (waits for the 30s sliding batch hold, or 0s for instant OTPs)
                    await runDeliveryOutbox(db, undefined, 15, { waitForDebounce: true });
                } catch (err) {
                    console.error("Background webhook processing error:", err);
                }
            });
        }

        return NextResponse.json({ status: "queued", accounts: accounts?.length || 0 });
    }
    catch {
        return NextResponse.json({ error: "Could not persist sync request" }, { status: 503 });
    }
}

