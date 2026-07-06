// Handles Google's OAuth redirect after the user grants read-only Gmail
// access. Exchanges the auth code for tokens, stores the refresh token,
// and bounces back to the dashboard.
//
// The frontend starts the flow by sending the user to Google's consent
// screen with `state` set to the user's current Supabase access token
// (see app/src/components/ConnectGmailButton.tsx), which lets us identify
// which Supabase user this Gmail account belongs to without a separate
// state store.

import { createClient } from "jsr:@supabase/supabase-js@2";

const GOOGLE_CLIENT_ID = Deno.env.get("GOOGLE_CLIENT_ID")!;
const GOOGLE_CLIENT_SECRET = Deno.env.get("GOOGLE_CLIENT_SECRET")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const FRONTEND_URL = Deno.env.get("FRONTEND_URL")!;
const OAUTH_REDIRECT_URI = Deno.env.get("GOOGLE_OAUTH_REDIRECT_URI")!;

function redirectToDashboard(status: "connected" | "error", message?: string) {
  const url = new URL(FRONTEND_URL);
  url.searchParams.set("gmail", status);
  if (message) url.searchParams.set("message", message);
  return new Response(null, { status: 302, headers: { Location: url.toString() } });
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");

  if (oauthError) return redirectToDashboard("error", oauthError);
  if (!code || !state) return redirectToDashboard("error", "missing_code_or_state");

  // Identify which Supabase user is connecting their Gmail account.
  const anonClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data: userData, error: userError } = await anonClient.auth.getUser(state);
  if (userError || !userData.user) {
    return redirectToDashboard("error", "invalid_session");
  }
  const userId = userData.user.id;

  // Exchange the authorization code for tokens.
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: GOOGLE_CLIENT_ID,
      client_secret: GOOGLE_CLIENT_SECRET,
      redirect_uri: OAUTH_REDIRECT_URI,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    console.error("Token exchange failed", await tokenRes.text());
    return redirectToDashboard("error", "token_exchange_failed");
  }

  const tokens = await tokenRes.json();
  if (!tokens.refresh_token) {
    // Happens if the user previously granted consent without revoking it;
    // Google only returns a refresh_token on the first consent (or when
    // prompt=consent is forced, which the frontend always sets).
    return redirectToDashboard("error", "no_refresh_token");
  }

  // Fetch the connected mailbox address for display purposes.
  const profileRes = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  const profile = profileRes.ok ? await profileRes.json() : { emailAddress: "unknown" };

  const serviceClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const { error: upsertError } = await serviceClient.from("gmail_accounts").upsert({
    user_id: userId,
    email_address: profile.emailAddress,
    refresh_token: tokens.refresh_token,
    access_token: tokens.access_token,
    access_token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
  });

  if (upsertError) {
    console.error("Failed to store Gmail account", upsertError);
    return redirectToDashboard("error", "storage_failed");
  }

  return redirectToDashboard("connected");
});
