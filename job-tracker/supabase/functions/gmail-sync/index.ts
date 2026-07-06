// Daily (or on-demand) Gmail scan: finds job-application-related emails,
// classifies them, and upserts the `applications` / `application_events`
// tables.
//
// Two ways to invoke:
//   1. Cron (pg_cron -> pg_net): header `x-cron-secret` matches CRON_SECRET.
//      Syncs every connected account.
//   2. Manual "Scan now" from the dashboard: normal Supabase user JWT in
//      the Authorization header (supabase.functions.invoke sets this
//      automatically for a signed-in user). Syncs only that user.

import { createClient, SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { getMessage, listCandidateMessages, refreshAccessToken } from "../_shared/gmail.ts";
import { classifyEmail } from "../_shared/classify.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CRON_SECRET = Deno.env.get("CRON_SECRET");

const GHOSTED_AFTER_DAYS = 30;

async function syncUser(serviceClient: SupabaseClient, userId: string) {
  const { data: account, error } = await serviceClient
    .from("gmail_accounts")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !account) {
    return { userId, synced: 0, error: "no_connected_account" };
  }

  const { accessToken } = await refreshAccessToken(account.refresh_token);

  const since = account.last_synced_at
    ? new Date(account.last_synced_at)
    : new Date(Date.now() - 90 * 24 * 60 * 60 * 1000); // first sync: last 90 days

  const candidates = await listCandidateMessages(accessToken, { after: since });

  let processed = 0;

  for (const { id: messageId } of candidates) {
    const { data: existingEvent } = await serviceClient
      .from("application_events")
      .select("id")
      .eq("gmail_message_id", messageId)
      .maybeSingle();
    if (existingEvent) continue; // already processed in a previous run

    const message = await getMessage(accessToken, messageId);
    const classification = await classifyEmail({
      from: message.from,
      subject: message.subject,
      snippet: message.snippet,
    });
    if (!classification.isJobRelated || !classification.status) continue;

    const emailAt = new Date(Number(message.internalDate)).toISOString();

    const { data: application } = await serviceClient
      .from("applications")
      .upsert(
        {
          user_id: userId,
          gmail_thread_id: message.threadId,
          company: classification.company ?? "Unknown",
          role: classification.role ?? null,
          status: classification.status,
          last_gmail_message_id: message.id,
          last_email_subject: message.subject,
          last_email_at: emailAt,
        },
        { onConflict: "user_id,gmail_thread_id" },
      )
      .select()
      .single();

    if (application) {
      await serviceClient.from("application_events").insert({
        application_id: application.id,
        user_id: userId,
        status: classification.status,
        gmail_message_id: message.id,
        email_snippet: message.snippet,
        email_at: emailAt,
      });
    }

    processed += 1;
  }

  // Mark stale applications as "ghosted" (no reply in GHOSTED_AFTER_DAYS,
  // and not already in a terminal state).
  const staleCutoff = new Date(Date.now() - GHOSTED_AFTER_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await serviceClient
    .from("applications")
    .update({ status: "ghosted" })
    .eq("user_id", userId)
    .lt("last_email_at", staleCutoff)
    .in("status", ["applied", "oa_assessment", "interview"]);

  await serviceClient
    .from("gmail_accounts")
    .update({ last_synced_at: new Date().toISOString(), access_token: accessToken })
    .eq("user_id", userId);

  return { userId, synced: processed };
}

Deno.serve(async (req) => {
  const serviceClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const cronSecretHeader = req.headers.get("x-cron-secret");

  try {
    if (CRON_SECRET && cronSecretHeader === CRON_SECRET) {
      const { data: accounts, error } = await serviceClient.from("gmail_accounts").select("user_id");
      if (error) throw error;
      const results = [];
      for (const { user_id } of accounts ?? []) {
        results.push(await syncUser(serviceClient, user_id));
      }
      return new Response(JSON.stringify({ mode: "cron", results }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "");
    if (!jwt) {
      return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 });
    }

    const anonClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    const { data: userData, error: userError } = await anonClient.auth.getUser(jwt);
    if (userError || !userData.user) {
      return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 });
    }

    const result = await syncUser(serviceClient, userData.user.id);
    return new Response(JSON.stringify({ mode: "manual", result }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("gmail-sync failed", err);
    return new Response(JSON.stringify({ error: String(err) }), { status: 500 });
  }
});
