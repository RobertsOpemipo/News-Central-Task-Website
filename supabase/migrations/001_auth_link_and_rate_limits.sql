-- =============================================================================
-- Upgrade an existing database to the hardened schema. Non-destructive and
-- safe to re-run. Use this INSTEAD of `drizzle-kit push` on a database that
-- already holds users (push would offer to TRUNCATE the users table to add the
-- new unique constraint: always answer "No" if you ever see that prompt).
--
--   npm run db:migrate        (or paste into the Supabase SQL editor)
-- =============================================================================

begin;

-- 1. Link profiles to Supabase Auth by immutable user id instead of by email.
alter table public.users add column if not exists auth_user_id uuid;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'users_auth_user_id_unique') then
    alter table public.users add constraint users_auth_user_id_unique unique (auth_user_id);
  end if;
end $$;

-- Link existing profiles to their auth accounts where the email is confirmed.
-- (Profiles with no confirmed auth account stay unlinked and cannot be claimed
-- by signing up with that email address.)
update public.users u
set auth_user_id = a.id
from auth.users a
where u.auth_user_id is null
  and lower(u.email) = lower(a.email)
  and a.email_confirmed_at is not null
  and not exists (select 1 from public.users x where x.auth_user_id = a.id);

-- 2. Deleting a user no longer fails because tasks reference them.
alter table public.tasks drop constraint if exists tasks_assigned_to_id_users_id_fk;
alter table public.tasks
  add constraint tasks_assigned_to_id_users_id_fk
  foreign key (assigned_to_id) references public.users(id) on delete set null;

alter table public.tasks drop constraint if exists tasks_verified_by_id_users_id_fk;
alter table public.tasks
  add constraint tasks_verified_by_id_users_id_fk
  foreign key (verified_by_id) references public.users(id) on delete set null;

-- 3. Shared rate-limit counters (works across serverless instances).
create table if not exists public.rate_limits (
  key text primary key,
  count integer not null default 0,
  window_start timestamptz not null default now()
);

commit;

-- Never expose this table through Supabase's public Data API.
alter table public.rate_limits enable row level security;
revoke all on table public.rate_limits from anon, authenticated;
