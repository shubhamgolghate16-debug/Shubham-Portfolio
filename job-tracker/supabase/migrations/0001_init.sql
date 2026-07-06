-- Job Application Tracker: core schema
-- Single-user-per-row model: every table is keyed by auth.uid() so this
-- also works safely if more than one person ever signs in to the same project.

create extension if not exists pgcrypto;

create type application_status as enum (
  'applied',
  'oa_assessment',
  'interview',
  'offer',
  'rejected',
  'ghosted'
);

-- One row per Gmail account connected for sync. Never exposed to clients
-- directly (no RLS policies granted to anon/authenticated) -- only the
-- service role (used by edge functions) can read/write this table.
create table gmail_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email_address text not null,
  refresh_token text not null,
  access_token text,
  access_token_expires_at timestamptz,
  last_synced_at timestamptz,
  last_history_id text,
  created_at timestamptz not null default now()
);

alter table gmail_accounts enable row level security;
-- Intentionally no policies: only the service-role key (edge functions) can
-- touch this table, since it holds OAuth tokens.

create table applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  company text not null,
  role text,
  status application_status not null default 'applied',
  gmail_thread_id text not null,
  last_gmail_message_id text,
  last_email_subject text,
  last_email_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, gmail_thread_id)
);

create index applications_user_id_idx on applications (user_id);

alter table applications enable row level security;

create policy "Users can view their own applications"
  on applications for select
  using (auth.uid() = user_id);

create policy "Users can update their own applications"
  on applications for update
  using (auth.uid() = user_id);
-- No insert/delete policy for regular users: rows are created only by the
-- gmail-sync edge function (service role), which bypasses RLS.

create table application_events (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  status application_status not null,
  gmail_message_id text,
  email_snippet text,
  email_at timestamptz,
  created_at timestamptz not null default now()
);

create index application_events_application_id_idx on application_events (application_id);

alter table application_events enable row level security;

create policy "Users can view their own application events"
  on application_events for select
  using (auth.uid() = user_id);

create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger applications_set_updated_at
  before update on applications
  for each row execute function set_updated_at();
