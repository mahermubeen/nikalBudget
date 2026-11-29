# Nikal Budget

**Live demo:** https://nikal-budget.vercel.app

A mobile-first budgeting PWA for people who juggle several credit cards. It tracks each card's statement cycle, works out which bills fall due in a month, and plans **cash-outs**: how much to draw from which card so every bill and expense is covered.

## What it does

- **Credit cards:** statement day, due day and limits per card; statements for each month are predicted from the card's cycle.
- **Monthly budget:** incomes and expenses with pending/done status; expenses are regular, card bills (linked to a statement) or loan installments.
- **Dashboard KPIs:** income, card bills, other expenses, balance (money actually received minus money actually paid) and **need** (what is still short, card bills first).
- **Cash-out planner:** suggests withdrawals across cards to cover the need and keeps each card's available limit in step.
- **Next month:** copies recurring incomes and expenses and predicts next month's card statements.
- **PWA:** installable on iOS, Android and desktop ([docs/pwa.md](docs/pwa.md)). Multi-currency display.

## Stack

| Layer | Choice |
|---|---|
| Client | React 18, Vite, TanStack Query, Wouter, Tailwind + shadcn/ui |
| Server | Express (TypeScript), zod validation, Drizzle ORM |
| Data | Postgres on Supabase; RLS enabled on every table |
| Auth | Supabase Auth (email + password), server-side sessions in Postgres |
| Hosting | Vercel: static client + one serverless function (`api/`) |

## Architecture

```
browser ──HTTPS──> Vercel
                    ├─ static client (dist/public)
                    └─ api/app.ts ──> server/app.ts (Express)
                                        ├─ supabaseAuth.ts  sign-in/up, sessions, isAuthenticated
                                        ├─ routes.ts        validated routes (server/validation.ts)
                                        └─ storage.ts       every query filtered by the signed-in user
                                              │
                                              └──> Postgres (Supabase pooler, TLS)
```

- The browser never talks to the database or to Supabase's Data API. All reads and writes go through the server.
- **Authorization:** every storage method takes the signed-in user's id and filters on it in SQL (incomes and expenses through their budget). A guessed id from another account matches nothing and the API returns 404. `tests/authorization.test.ts` tries every route as another user.
- **Defence in depth:** RLS is enabled with no policies on every table (`migrations/0001_enable_rls.sql`), so the public Supabase anon key cannot read data through PostgREST. The server connects as the table owner and is unaffected.
- **Sessions:** an httpOnly, `sameSite=lax` cookie that is `secure` in production. Sessions are stored in Postgres and the Supabase access token is validated on each request (cached for 5 minutes).
- See [SECURITY.md](SECURITY.md) for the threat model and [ARCHITECTURE.md](ARCHITECTURE.md) for more detail.

## Run locally

Requirements: Node 20.19+ (22 recommended) and a Postgres database (a free Supabase project or local Postgres).

```bash
npm ci
cp .env.example .env          # set DATABASE_URL; leave SUPABASE_* empty for dev login
npm run db:push               # create tables from shared/schema.ts (new database)
psql "$DATABASE_URL" -f migrations/0001_enable_rls.sql
npx tsx server/seed.ts        # optional demo data (demo@example.com)
npm run dev                   # http://localhost:5000
```

With `SUPABASE_URL` and `SUPABASE_ANON_KEY` empty and `NODE_ENV=development`, `/api/login` signs you in as a local demo user. In production that mode is impossible: the server refuses to start without Supabase and a 32+ character `SESSION_SECRET`.

To use real auth locally, set the Supabase variables and follow [docs/supabase-auth.md](docs/supabase-auth.md).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | API + client with hot reload on :5000 |
| `npm test` | API tests against an in-memory Postgres (PGlite) with the real migrations, plus unit tests |
| `npm run lint` / `npm run typecheck` | ESLint / `tsc --noEmit` |
| `npm run build` | Vercel function bundle, client build, standalone server (`dist/index.js`) |
| `npm start` | Run the standalone production build |
| `npm run db:generate` | New SQL migration from `shared/schema.ts` changes |
| `scripts/check.sh [--full]` | The full quality gate (lint, types, tests, build, audit, secret scan, RLS check) |

## Deploy (Vercel)

1. Import the repo in Vercel. `vercel.json` already sets the build and routes `/api/*` to the function.
2. Set environment variables: `DATABASE_URL` (Supabase pooler, port 6543), `SESSION_SECRET`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `RESET_PASSWORD_URL`, `NODE_ENV=production`, and optionally `DATABASE_CA_CERT`.
3. Apply `migrations/0001_enable_rls.sql` in the Supabase SQL editor, then check **Advisors → Security** shows no RLS warnings.

## Project layout

```
client/src/     pages, components (components/ui is generated shadcn), hooks, lib
server/         app.ts, routes.ts, storage.ts, supabaseAuth.ts, validation.ts, budgetMath.ts
shared/         schema.ts: Drizzle tables, relations, insert schemas
api/            Vercel entry (wraps server/app.ts)
migrations/     SQL migrations (baseline + RLS)
tests/          vitest + supertest
docs/           standards (ai-repo-kit), Supabase auth, PWA, design guidelines
```

## License

Copyright (c) 2025 Mubeen Ahmad. **All rights reserved.** The source is public for portfolio review only; it may not be copied, reused or redistributed. See [LICENSE](LICENSE).
