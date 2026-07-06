# Job Application Tracker

Scans your Gmail daily for job-application-related emails (application
receipts, assessments, interview invites, offers, rejections) and keeps a
dashboard of every application's current status — no manual updating.

This is a self-contained project (own frontend, own backend) living inside
the portfolio repo as `/job-tracker`. It does not share code with the
portfolio site.

## How it works

1. **Gmail (read-only)** — you connect your Gmail account via Google OAuth
   with the `gmail.readonly` scope. Nothing is ever sent, deleted, or
   modified in your mailbox.
2. **Supabase** — Postgres stores `applications` / `application_events`;
   two Edge Functions handle the OAuth callback and the actual sync;
   `pg_cron` triggers the sync once a day.
3. **Classification** — keyword/sender rules catch the vast majority of ATS
   emails (Greenhouse, Lever, Workday, etc.) for free. Emails that look
   job-related but don't match a rule are classified by a single Claude API
   call (optional — skip it and those emails are just ignored).
4. **Frontend** — a small React dashboard (magic-link sign-in) showing a
   Kanban board: Applied → Assessment → Interview → Offer / Rejected /
   Ghosted, plus a manual "Scan now" button.

## One-time setup

### 1. Create a Supabase project

1. Create a project at [supabase.com](https://supabase.com).
2. In the SQL editor, run the migrations in order:
   - `supabase/migrations/0001_init.sql`
   - `supabase/migrations/0002_daily_sync_schedule.sql` — **first replace
     `<PROJECT_REF>` and `<CRON_SECRET>`** in that file (pick any random
     string for the secret; you'll reuse it below).
3. Note your project's URL, `anon` public key, and `service_role` key
   (Settings → API).

### 2. Create a Google OAuth client

1. In [Google Cloud Console](https://console.cloud.google.com), create a
   project (or reuse one) and enable the **Gmail API**.
2. Configure the OAuth consent screen (External is fine; add yourself as a
   test user if the app stays unverified).
3. Create an **OAuth client ID** (type: Web application) with an authorized
   redirect URI of:
   `https://<PROJECT_REF>.supabase.co/functions/v1/gmail-oauth-callback`
4. Note the client ID and client secret.

### 3. Deploy the Edge Functions

Requires the [Supabase CLI](https://supabase.com/docs/guides/cli).

```sh
cd job-tracker
supabase link --project-ref <PROJECT_REF>

supabase secrets set \
  GOOGLE_CLIENT_ID=<google-client-id> \
  GOOGLE_CLIENT_SECRET=<google-client-secret> \
  GOOGLE_OAUTH_REDIRECT_URI=https://<PROJECT_REF>.supabase.co/functions/v1/gmail-oauth-callback \
  SUPABASE_URL=https://<PROJECT_REF>.supabase.co \
  SUPABASE_ANON_KEY=<anon-key> \
  SUPABASE_SERVICE_ROLE_KEY=<service-role-key> \
  FRONTEND_URL=<where-you-deploy-the-app, e.g. https://job-tracker.vercel.app> \
  CRON_SECRET=<same-random-string-used-in-0002_daily_sync_schedule.sql> \
  ANTHROPIC_API_KEY=<optional-claude-api-key>

supabase functions deploy gmail-oauth-callback --no-verify-jwt
supabase functions deploy gmail-sync --no-verify-jwt
```

`--no-verify-jwt` is required because both functions do their own auth
(user JWT for manual scans, `x-cron-secret` for the daily cron) rather than
Supabase's default per-request JWT check.

### 4. Configure the frontend

```sh
cd job-tracker/app
cp .env.example .env
# fill in VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_GOOGLE_CLIENT_ID,
# VITE_GOOGLE_OAUTH_REDIRECT_URI
npm install
npm run dev
```

Deploy `job-tracker/app` (build command `npm run build`, output `dist`) to
Vercel/Netlify/any static host, and set `FRONTEND_URL` above to match.

### 5. Use it

1. Open the deployed app, sign in with a magic link (Supabase Auth sends it
   to your email — no password to manage).
2. Click **Connect Gmail** and grant read-only access.
3. Click **Scan now** for an immediate scan, or just wait — `pg_cron` runs
   the same sync once a day automatically.

## Notes / limitations

- Only ATS/job-pattern emails are ever fetched (Gmail search query in
  `supabase/functions/_shared/gmail.ts`) — your inbox isn't scanned wholesale.
- "Ghosted" is inferred, not detected from an email: an application with no
  new email for 30 days and no terminal status (offer/rejected) is marked
  ghosted by the sync job.
- The Claude fallback is optional. Without `ANTHROPIC_API_KEY` set, emails
  that don't match a keyword rule are simply skipped.
- OAuth tokens live only in the `gmail_accounts` table, which has no RLS
  policies granted to any client role — only the service role (used inside
  the Edge Functions) can read it.
