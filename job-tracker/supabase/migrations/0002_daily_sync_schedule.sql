-- Schedules the daily Gmail sync by calling the gmail-sync edge function
-- via pg_cron + pg_net.
--
-- IMPORTANT: before running this migration, replace the two placeholders
-- below:
--   <PROJECT_REF>   -- your Supabase project ref, e.g. abcdefghijklmnop
--   <CRON_SECRET>   -- a random string you also set as the CRON_SECRET
--                       secret on the gmail-sync function (see README)
--
-- The gmail-sync function checks the "x-cron-secret" header against the
-- CRON_SECRET env var before running a sync for *all* connected accounts,
-- so this value must be treated as a secret.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'daily-gmail-sync',
  '0 13 * * *', -- 13:00 UTC daily; adjust to whatever local time suits you
  $$
  select net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/gmail-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', '<CRON_SECRET>'
    ),
    body := '{}'::jsonb
  );
  $$
);

-- To remove/replace the schedule later:
-- select cron.unschedule('daily-gmail-sync');
