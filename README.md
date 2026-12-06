# TaskDeck — Newsroom Assignment & Clearance Platform

**Live demo → [news-central-task-website.vercel.app](https://news-central-task-website.vercel.app/)** · one-click demo logins, no sign-up needed

[![CI](https://github.com/RobertsOpemipo/News-Central-Task-Website/actions/workflows/ci.yml/badge.svg)](https://github.com/RobertsOpemipo/News-Central-Task-Website/actions/workflows/ci.yml)

TaskDeck is a full-stack workflow app for a broadcast newsroom. Editors assign stories to desks and reporters. Reporters file proof of their work. Desk leads review each filing and sign it off or flag it for a rewrite. Producers manage it all on a drag-and-drop broadcast calendar.

![Landing page](docs/screenshots/landing.png)

---

## Try it

Open the [live demo](https://news-central-task-website.vercel.app/login) and choose a role. Each role sees different controls, and the server enforces each role's permissions.

| Role | Demo user | What you can do |
|---|---|---|
| **Managing Editor** (Admin) | Elena Rostova | Assign, edit and delete any story, reschedule on the calendar, review every desk |
| **Desk Lead** | Marcus Vance | Assign, edit and review stories for the *Broadcast & Control Room* desk only |
| **Reporter** (Member) | Amara Kalu | File proof of work for assigned stories; cannot review or edit |

The demo data resets every night, so you can try anything without breaking it.

<img src="docs/screenshots/demo-login.png" alt="One-click demo login" width="640" />

## Features

- **Daily rundown.** A day-by-day board of stories for each desk, with completion stats and a slide-out drawer for filing proof.
- **Review desk.** A paginated, searchable review table filtered by status and desk. Reviewers seal or flag a filed story in one click.
- **Broadcast calendar.** Day, week and month views across multiple years. Admins drag a story to any date to reschedule it.
- **Accounts and roles.** Email/password sign-up through Supabase Auth, with three roles: Member, Desk Lead and Admin.

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| Framework | **Next.js 16** (App Router, Server Components, Server Actions) | No separate API layer. Every mutation is a typed server function. |
| Language | **TypeScript** (strict) | Types are shared end to end, from the DB schema to the UI props. |
| Auth | **Supabase Auth** via `@supabase/ssr` | Cookie-based sessions that work in server components and in the proxy. |
| Database | **PostgreSQL** (Supabase) + **Drizzle ORM** | Type-safe SQL and parameterised queries, with the schema defined in code. |
| Validation | **Zod** | Every server action validates its input at runtime. |
| UI | **Tailwind CSS v4**, **Framer Motion**, **Lucide** | |
| Testing | **Vitest** (unit + Postgres integration) | |
| Hosting & CI | **Vercel**, **GitHub Actions**, **Dependabot** | |

## Architecture

```
Browser ──► Vercel edge ──► proxy.ts ─────────────► Server Components (read)
                            (refresh session,        Server Actions   (write)
                             gate /dashboard)              │
                                                           ├─ getCurrentUser()  → Supabase Auth (verifies the session)
                                                           ├─ permissions.ts    → pure role rules
                                                           ├─ Zod schemas       → input validation
                                                           ├─ rate-limit.ts     → atomic Postgres counter
                                                           └─ Drizzle ──► Postgres (RLS on, server-only access)
```

### Data model

```
units ─┬─< users (role: MEMBER | UNIT_LEAD | ADMIN, auth_user_id → Supabase Auth)
       └─< tasks ── assigned_to → users
                 └─ verified_by → users

Task status:  PENDING ──file proof──► AWAITING_REVIEW ──seal──► COMPLETED (locked)
                                            │
                                            └──flag──► FLAGGED ──re-file──► AWAITING_REVIEW
```

## Security

I designed security in from the start. Each control below is enforced on the server:

| Threat | Mitigation | Where |
|---|---|---|
| Privilege escalation at sign-up | Registration ignores any role or desk sent from the client. Every new account starts as a `MEMBER`. | `src/app/actions/auth.ts` |
| Taking over an existing profile by registering its email | Profiles are bound to the immutable Supabase user id. A legacy profile links only after Supabase confirms the email. Emails that already have a profile are refused at sign-up. | `src/lib/auth.ts` |
| Bypassing the app through Supabase's public Data API (the anon key is public) | **Row Level Security** is on for every table and the API roles have no privileges. All data access goes through server code. | `supabase/security.sql`, `src/db/schema.ts` |
| Calling server actions directly with forged input | Every action re-authenticates, checks permissions **against the target row**, and validates input with Zod. The UI and the server use the same rule functions. | `src/app/actions/tasks.ts`, `src/lib/permissions.ts` |
| Brute force and spam | Per-IP and per-account limits on login, registration and demo login, plus per-user limits on mutations, all stored in Postgres so they hold across serverless instances | `src/lib/rate-limit.ts` |
| Account enumeration | Every credential failure returns one generic message | `src/app/actions/auth.ts` |
| Leaking internal errors | Database and runtime errors are logged on the server and replaced with a generic message | `src/lib/errors.ts` |
| XSS, clickjacking, protocol downgrade | Strict security headers: CSP, HSTS, `frame-ancestors 'none'`, `nosniff`, COOP and Permissions-Policy | `next.config.ts` |
| Undoing an editor's sign-off | Completed stories are locked against re-filing | `src/lib/permissions.ts` |
| Exposing the demo-reset endpoint publicly | Requires the `CRON_SECRET` bearer token, compared in constant time | `src/app/api/demo-reset/route.ts` |
| Vulnerable dependencies | `npm audit` runs in CI, and Dependabot opens weekly update PRs | `.github/` |

## Running locally

**Requirements:** Node.js 22+ and a Supabase project (the free tier is fine).

```bash
git clone https://github.com/RobertsOpemipo/News-Central-Task-Website.git
cd News-Central-Task-Website
npm install
cp .env.example .env.local   # then fill in the values
```

Set up the database:

```bash
npm run db:push      # create tables (new database)
npm run db:harden    # enable RLS + revoke Data API access, prints a status table
npm run db:seed      # demo desks, staff, stories (+ demo logins if SUPABASE_SERVICE_ROLE_KEY & DEMO_PASSWORD are set)
npm run dev
```

> **Upgrading a database that already has data?** Run `npm run db:migrate` **before** `db:push`. It adds the new columns and constraints without touching existing rows. If `drizzle-kit push` ever offers to truncate a table, answer **No**.

### Scripts

| Script | Purpose |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run lint` / `typecheck` | ESLint / `tsc --noEmit` |
| `npm test` | Vitest. Integration tests also run when `DATABASE_URL` is set. |
| `npm run db:push` | Sync the Drizzle schema to the database |
| `npm run db:migrate` | Safe upgrade for an existing database |
| `npm run db:harden` | Apply RLS and privilege lockdown, then verify it |
| `npm run db:seed` | (Re)create the demo data and demo auth accounts |

## Deployment (Vercel)

1. Add the variables from `.env.example` in **Vercel → Settings → Environment Variables**. `SUPABASE_SERVICE_ROLE_KEY` is only needed locally for seeding.
2. In **Supabase → Authentication → Providers → Email**, keep **Confirm email** turned on.
3. Deploy. `vercel.json` defines a nightly schedule that calls `/api/demo-reset` to restore the demo data (only when `DEMO_MODE=true`).

## Testing & CI

Every push runs [GitHub Actions](.github/workflows/ci.yml):

- lint, type-check, production build
- unit tests for permissions, validation, error handling and demo data
- integration tests against a real Postgres 16 service: schema push, RLS hardening, seed, and the rate limiter's atomicity under concurrent requests
- a check that the public `anon` role **cannot** read any table
- `npm audit` on production dependencies

## Project structure

```
src/
  app/
    actions/        Server actions (auth, tasks): the only write path
    api/demo-reset/ Nightly demo reset (scheduled)
    dashboard/      Rundown, review desk, broadcast calendar
    login/ register/
  db/               Drizzle schema, client, demo data, seed & SQL runner
  lib/              auth, permissions, rate limiting, validation, errors
  proxy.ts          Session refresh + route gate
supabase/           security.sql and upgrade migration
tests/              unit/ and integration/
```

## What I'd build next

- Admin UI to promote users and assign desks
- Audit log table recording who changed what and when
- Realtime updates on the review desk (Supabase Realtime)
- Playwright end-to-end tests for each role's journey
- Nonce-based CSP to drop `'unsafe-inline'` for scripts

---

Built by [@RobertsOpemipo](https://github.com/RobertsOpemipo). All newsroom names and stories in the demo are fictional.
