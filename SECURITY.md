# Security

## Reporting a vulnerability

Please report privately via GitHub → **Security → Report a vulnerability**. Don't open a public issue. You'll get a reply within 7 days.

## Risks considered

| Risk | How it's handled |
|---|---|
| Secrets | Environment variables only (`.env.example` holds placeholders); `.env*` gitignored; gitleaks in pre-commit and CI. No service-role key is used anywhere. |
| Authentication | Supabase Auth (email + password, email confirmation). The server keeps the Supabase tokens in a Postgres-backed session; `isAuthenticated` validates the access token on each request (5-minute cache) and refreshes it once if expired. A session without a token is never trusted. `server/supabaseAuth.ts` |
| Fail-closed config | In production the server refuses to start without `SUPABASE_URL`/`SUPABASE_ANON_KEY` (so the dev demo-login cannot be exposed) or without a 32+ character `SESSION_SECRET`. `assertAuthConfigured`, `resolveSessionSecret`; tested in `tests/auth-config.test.ts` |
| Authorisation (IDOR) | Every storage method takes `userId` and filters in SQL; incomes/expenses are scoped through `budgets.user_id`; linked statement/loan/card ids are ownership-checked. Unowned ids return 404. `server/storage.ts`; tested route-by-route in `tests/authorization.test.ts` |
| Input validation / injection | zod schemas on every body, param and query (`server/validation.ts`); 100 kB body limit; Drizzle parameterised queries; the only raw SQL (reorder) uses bound parameters and constant identifiers. |
| XSS / CSRF | React escaping; no `dangerouslySetInnerHTML` with user data. Session cookie is httpOnly, `sameSite=lax`, `secure` in production, regenerated on login. State-changing `/api` requests that the browser marks cross-site (`Sec-Fetch-Site`, or a foreign `Origin` on older browsers) get 403 (`server/httpSecurity.ts`; tested in `tests/authorization.test.ts`). Every state-changing `/api` request must also carry a CSRF token: a signed double-submit cookie (`__Host-nb.csrf`, HMAC with the session secret) echoed in `X-CSRF-Token` (`server/csrf.ts`), tested in `tests/csrf.test.ts`. |
| Browser hardening | Every response carries a CSP (`script-src 'self'`, no inline scripts; `frame-ancestors 'none'`), `X-Frame-Options: DENY`, `nosniff`, a strict `Referrer-Policy`, a `Permissions-Policy` and COOP. Vercel adds HSTS. Set in `server/httpSecurity.ts` and `vercel.json`, which `tests/security-headers.test.ts` keeps identical. |
| Money integrity | Operations that change several balances (card-bill payment, cash-out, next month) run in one transaction and apply changes in SQL (`col = col + delta`), so a failure or concurrent click cannot leave limits and totals out of step. Unique constraints stop duplicate months and statements. `server/services/budgetService.ts`; tested in `tests/budget-service.test.ts` |
| Rate limiting / abuse | Per-IP limits on sign-in, signup, reset and change-password (20/15 min) and forgot-password (5/hour) with `trust proxy` 1 for Vercel; page-serving fallbacks and every `/api` route 300/min per IP (`server/pageLimiter.ts`). Supabase Auth limits apply on top. |
| Database access (RLS) | RLS enabled with no policies on every `public` table, and Data API roles' grants revoked (`migrations/0001_enable_rls.sql`), so the public anon key reads nothing via PostgREST. This includes `sessions`, which holds users' tokens. The server connects as the table owner. Kit gate `database: row level security on every table`. |
| Password reset | Reset links use the fixed `RESET_PASSWORD_URL` (never the request's Host header). The same response is returned whether or not the email exists. The new password is set as the user via their recovery token. |
| Error handling / logging | 5xx responses are generic; details go to server logs only. Logs contain method, path (control characters stripped), status and time: no bodies, emails, tokens or session objects. `server/app.ts` |
| Transport | HTTPS on Vercel. DB over TLS; certificate verified when `DATABASE_CA_CERT` is set (`server/db.ts`). |
| Personal data | Name, email, optional phone number, and the user's budget figures. No card numbers (only an optional last 4 digits). Deleting a user cascades to all their data. |
| Dependencies | Lockfile committed; `npm audit` in the gate (0 production vulnerabilities); Dependabot; CodeQL. |

## Break-it passes

- **2026-11-29, local (PGlite):** signed in as one user and tried to read, update, delete, reorder, link and cash out against another user's card, loan, income, expense and statement ids. Before the fix all writes succeeded. After it, every attempt gets 404/400 or is ignored, and the victim's rows are byte-for-byte unchanged (`tests/authorization.test.ts`). Verified the tests fail when the ownership filter is removed.

## Static analysis

CodeQL (`security-extended`) runs on every push and PR. Its first run on 2026-11-29 reported 5 alerts (log injection, missing CSRF token, 3 missing rate limits); all are fixed as described above. On 2026-11-30 (PR #29) it flagged missing rate limits on the API routes (fixed: 300/min per IP on every `/api` route) and the missing CSRF token again (fixed with the token above instead of being dismissed).

## Known gaps

- Rate limits are in memory per serverless instance, so a distributed attacker can exceed them. A shared store (e.g. Upstash Redis) would make them global.
- Without `DATABASE_CA_CERT` the DB connection is encrypted but the server certificate is not verified.
- The access-token cache means a revoked session keeps working for up to 5 minutes.
- Logout destroys the server session; the Supabase refresh token is discarded with it but is not revoked server-side.
- Supabase Auth's leaked-password protection (HaveIBeenPwned check) is a dashboard setting and is not yet enabled.
- One moderate, dev-only advisory remains: an old esbuild bundled inside drizzle-kit (its dev server is not used).
