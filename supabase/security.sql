-- =============================================================================
-- News Central / TaskDeck: database hardening
--
-- Run AFTER `npm run db:push` (which creates the tables), either with
-- `npm run db:harden` or by pasting this file into the Supabase SQL editor.
-- Safe to run more than once.
--
-- Why: Supabase publishes the `public` schema through its REST & GraphQL Data
-- API, authenticated with the anon key that is embedded in every browser
-- bundle. Tables without Row Level Security are therefore readable AND
-- writable by anyone on the internet, bypassing every check in the app.
--
-- This app only reaches the database through server-side code (Drizzle over
-- DATABASE_URL, as the table owner), so the Data API needs no access at all.
-- =============================================================================

-- 1. Row Level Security on, with no policies => the Data API sees nothing.
alter table public.units       enable row level security;
alter table public.users       enable row level security;
alter table public.tasks       enable row level security;
alter table public.rate_limits enable row level security;

-- 2. Belt and braces: remove table privileges from the API roles entirely.
revoke all on table public.units, public.users, public.tasks, public.rate_limits
  from anon, authenticated;

-- 3. Enum types are harmless, but there is no reason for the API to see them.
revoke usage on type public.user_role, public.day_of_week, public.task_status
  from anon, authenticated;

-- 4. Verify: every row below should show rls_enabled = true.
select c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
order by 1;
