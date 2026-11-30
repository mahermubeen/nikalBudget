# Architecture

## Overview

Nikal Budget is a single-tenant-per-user web app. A React PWA talks only to its own Express API. The API authenticates with Supabase Auth, validates every request, scopes every query to the signed-in user, and stores everything in one Postgres database. On Vercel the API runs as one serverless function; locally and with `npm start` it runs as a plain Node server. Both use the same `createApp()`.

```mermaid
flowchart LR
  user[User / PWA] -->|HTTPS, session cookie| api[Express API<br/>server/app.ts]
  api -->|validate token, sign-in, reset| auth[Supabase Auth]
  api -->|Drizzle, TLS, as table owner| db[(Postgres<br/>RLS on, no policies)]
  anon[Anyone with the anon key] -. PostgREST: 0 rows .-> db
```

## Numbers

| | Value |
|---|---|
| Expected users / peak req/s | Personal/small-group use: tens of users, < 5 req/s |
| Data size | A few hundred rows per user per year |
| Latency target (p95, dashboard load) | < 500 ms from a warm function. The function runs in `sin1`, the same region as the database (`ap-southeast-1`) |
| Monthly cost ceiling | Free tiers (Vercel Hobby, Supabase Free) |

## Components

| Part | Responsibility | Code |
|---|---|---|
| App factory | Middleware, logging, error handling; one instance per process | `server/app.ts` |
| Auth | Sign-in/up, reset, sessions, `isAuthenticated`, fail-closed config | `server/supabaseAuth.ts` |
| Routes | HTTP API: validate, call one service or storage method, respond | `server/routes.ts` |
| Budget service | Business rules (card-bill payment, card limits, cash-out, next month), one transaction per operation | `server/services/budgetService.ts` |
| Validation | zod schemas for every request | `server/validation.ts` |
| Storage | All SQL; every user-data query filtered by `userId` | `server/storage.ts` |
| Budget math | Pure KPI calculations | `server/budgetMath.ts` |
| Schema | Tables, relations, insert schemas | `shared/schema.ts`, `migrations/` |
| Entrypoints | Vercel function / standalone server | `api/app.ts`, `server/index.ts` |

## Data flow: loading a month

1. `GET /api/budgets/2026/1` with the session cookie.
2. `isAuthenticated` validates the Supabase access token (cached for 5 minutes) and sets `req.supabaseUser`.
3. `validate("params", yearMonthParams)` coerces and range-checks year and month.
4. `budgetService.getMonth` runs two queries in parallel: the budget with incomes, expenses and linked statements/loans (one relational query), and the card statements due that month (filtered by due date in SQL).
5. `computeTotals` derives the KPIs. The GET never writes: a month with no budget returns `exists: false`, and the first income or expense creates it.

## Data model and access control

`users` 1─* `credit_cards` 1─* `card_statements`; `users` 1─* `loans` (a bank loan or a person the user owes: optional total, paid so far, optional installment); `users` 1─* `receivables` ("To Receive": money lent out, with the amount returned so far); `users` 1─* `budgets` (one per year/month) 1─* `incomes`, `expenses`. An expense is `REGULAR`, `CARD_BILL` (linked to a statement) or `LOAN` (linked to a loan; marking it paid adds its amount to the loan's `paid_amount`). Recording money received on a receivable can also add it as income to that month. Money is `numeric(12,2)`. Deletes cascade from the user.

`budgets (user_id, year, month)` and `card_statements (card_id, year, month)` are unique, and on-demand creation uses `INSERT … ON CONFLICT DO NOTHING`, so concurrent requests cannot create duplicates. Every operation that writes more than one row (paying a card bill, cash-out and its reset, next month) runs in one transaction, and balance changes are applied in SQL (`available_limit = available_limit + $delta`), so concurrent clicks cannot lose an update and `numeric` keeps exact cents.

Access control lives in the application layer: the server connects as the table owner, and `storage.ts` adds `user_id = $me` (or `budget_id IN (my budgets)`) to every read and write. RLS with no policies is a second wall against the public Data API, not the primary mechanism, because the server is the only client.

## Caching

- Validated access tokens: in-memory map, 5-minute TTL, capped at 1,000 entries per instance.
- API responses: `Cache-Control: no-store` (personal financial data). Static assets: immutable, 1 year (`vercel.json`).
- Client: TanStack Query cache, invalidated after each mutation.

## Rate limiting and quotas

`express-rate-limit` per IP: strict limits on the credential routes, and 300 requests/min on every `/api` route (see SECURITY.md). Counters are in memory per instance and fail open when an instance restarts. Supabase Auth applies global limits.

## Scaling and bottlenecks

At 10x load the first limit is Postgres connections: each warm function instance holds a pool of up to 5, and Supabase's transaction pooler (port 6543) multiplexes them. Next is the per-request token validation call to Supabase (the cache absorbs most of it). Neither matters at the expected size.

## Decisions and trade-offs

| Decision | Why | Alternative rejected |
|---|---|---|
| All data access through the Express API | One place for authorisation, validation and business rules; the client never holds DB credentials | Supabase client + RLS policies from the browser: would split the business logic and needs careful `auth.uid()` policies on every table |
| RLS on, zero policies | Makes the public anon key harmless while the server (owner) keeps full access | Disabling the Data API entirely: also fine, but RLS is visible in migrations and checked by the gate |
| Server-side sessions holding Supabase tokens | httpOnly cookie, no tokens in JS, easy logout | Storing JWTs in localStorage: exposed to XSS |
| One `createApp()` for Vercel and Node | Removed a 1,400-line copy that had drifted (production was running stale logic) | Hand-syncing two route files |
| PGlite for API tests | Real Postgres semantics and the real migrations, no Docker in CI | Mocking the storage layer: would not catch missing SQL filters |
