# AGENTS.md

## Project
- **What it is:** Nikal Budget, a mobile-first PWA for monthly budgeting with credit-card statement cycles, loans and a cash-out planner.
- **Stack:** React 18 + Vite + TanStack Query + shadcn/Tailwind (client), Express + Drizzle ORM on Postgres (server), Supabase Auth, deployed on Vercel (serverless function `api/`).
- **Run:** `npm ci`, `npm run dev` (API + client on :5000), `npm test`, `npm run build`. Seed demo data: `npx tsx server/seed.ts`.
- **Layout:** `client/src/` (pages, components, hooks, lib), `server/` (`app.ts` builds the Express app, `routes.ts` API, `storage.ts` all DB access, `supabaseAuth.ts` auth + sessions), `shared/schema.ts` (Drizzle tables + zod schemas), `api/` (Vercel entry, wraps `server/app.ts`), `migrations/` (SQL, incl. RLS).
- **Never touch:** `client/src/components/ui/` (generated shadcn), applied files in `migrations/`, `api/bundled.js` (build output).
- **Project-specific rules:**
  - There is ONE route implementation (`server/routes.ts`); dev (`server/index.ts`) and Vercel (`api/app.ts`) both use `createApp()` from `server/app.ts`. Never re-add a copy.
  - Every storage read/write of user data takes `userId` and filters on it (directly or via `budgets.user_id`). Never update or delete by `id` alone.
  - Validate every request body and param with zod before it reaches storage.
  - The server connects as the DB owner; RLS is enabled on all tables with no anon/authenticated policies so the public Supabase anon key cannot read data.

<!-- BEGIN:ai-repo-kit -->
## Engineering standards (ai-repo-kit)

These rules apply to every AI agent and human working in this repo. Details live in `docs/standards/`. When this section and a project rule above disagree, the project rule wins.

### The loop for every change
1. **Understand first.** Read the code you will touch and the code that calls it. Trace where the data comes from and where it goes. Do not guess at APIs: read the installed version's source or docs.
2. **Plan in small steps.** One concern per step. If a task touches more than ~5 files or one layer, write the steps down before coding.
3. **Test with the change.** New behaviour gets a test; a bug fix gets a test that failed before the fix. See `docs/standards/TESTING.md`.
4. **Run the gate.** `scripts/check.sh` (fast) after every change; `scripts/check.sh --full` before saying a feature is done or opening a PR.
5. **Review your own diff** against `docs/standards/REVIEW.md` as if a stranger wrote it.
6. **Report with evidence:** what changed, the commands you ran and their real results, what you could not verify, and any risk left.

### Definition of done
- `scripts/check.sh --full` passes, or every failure is reported with its cause and is shown to be pre-existing.
- Nothing in the summary is "SKIPPED" without saying so to the user.
- Tests cover the new behaviour and its edge cases (empty, null, max size, invalid input, unauthorised user, concurrent call).
- No new secret, credential, personal data or absolute local path in the diff.
- Docs updated where behaviour changed: README, `SECURITY.md` (new risk), `EVALS.md` (AI behaviour), ADR in `docs/decisions/` (hard-to-reverse choice).

### Never
- Commit or print secrets, `.env` files, tokens, private keys, or real personal data. Use `.env.example` and fictional data (`@example.com`, `+1 555 01xx`).
- Make a check pass by weakening it: no deleting or skipping tests, `eslint-disable`, `@ts-ignore`, `# type: ignore`, `# noqa`, `--no-verify`, lowered coverage or audit levels, or loosened security config, unless the user explicitly approves it. If you must, add a comment saying why.
- Build SQL, shell commands, HTML or file paths by concatenating user input. Use parameters, escaping and allow-lists.
- Trust model output, request bodies, query strings, headers, files, webhooks or third-party API responses without validating them.
- Add a dependency without saying why, checking it is maintained, and checking its licence. Prefer the platform/stdlib.
- Call a secret-keyed or paid service (Supabase `service_role`, LLM APIs, S3 credentials, Stripe secret, email/SMS) from frontend or mobile code. Route it through the backend, which applies auth, rate limits and budget caps.
- Create a table that holds user or tenant data without enabling Row Level Security and adding policies in the same migration.
- Edit generated files (lockfiles by hand, migrations already applied, codegen output, build output).
- Run destructive or outward-facing commands (force-push, history rewrite, `DROP`, deleting data, deploying, sending email/messages, publishing packages) without the user's explicit go-ahead.
- Say something works without having run it.
- Add AI attribution anywhere: no `Co-Authored-By:` trailer for an AI tool or bot (Claude, Copilot, Cursor, Codex, Gemini, ...), no "Generated with ..." line in commits or PR descriptions, no AI tool email as author or committer, no "written by AI" comments in code. The human who commits is the only author. `.githooks/commit-msg` rejects these trailers and `scripts/public-ready.sh` fails on them in history.

### Where the rules are
| Topic | File |
|---|---|
| Clean code, OOP/SOLID, error handling, typing | `docs/standards/CODE_QUALITY.md` |
| Data structures, algorithm patterns, complexity | `docs/standards/DSA_PERFORMANCE.md` |
| Frontend: bundles, data fetching, rendering, SSR, PWA, mobile performance | `docs/standards/FRONTEND.md` |
| API call speed, server runtime, serverless/regions, caching layers, measuring | `docs/standards/PERFORMANCE.md` |
| Schema, constraints, migrations, transactions, RLS, indexes | `docs/standards/DATABASE.md` |
| Caching, rate limiting, queues, scaling, distributed systems | `docs/standards/SYSTEM_DESIGN.md` |
| REST API design, status codes, errors, client → backend → service | `docs/standards/API_DESIGN.md` |
| What and how to test, per layer and stack | `docs/standards/TESTING.md` |
| Security checklist (OWASP web, API, LLM, mobile) | `docs/standards/SECURITY_CHECKLIST.md` |
| AI/LLM features: evals, RAG, agents, cost caps, prompt injection | `docs/standards/AI_FEATURES.md` |
| Hostile-user pass before release | `docs/standards/BREAK_IT.md` |
| Line-by-line review checklist (what "reviewed" means), severity levels | `docs/standards/REVIEW_CHECKLIST.md` |
| Self-review before "done" | `docs/standards/REVIEW.md` |
| Before making a repo public | `docs/standards/PUBLIC_REPO_CHECKLIST.md` |
| Before shipping to production | `docs/standards/PRODUCTION_READINESS.md` |

### Which standards apply
`REVIEW_CHECKLIST.md`, `CODE_QUALITY.md`, `DSA_PERFORMANCE.md`, `SYSTEM_DESIGN.md` (Part 4 for existing systems), `TESTING.md`, `SECURITY_CHECKLIST.md` and `REVIEW.md` apply to every repo. Add these by app type (a repo is often several):
| App type | Also apply |
|---|---|
| Website / web app (React, Next.js, Vue, Svelte, ...) | `FRONTEND.md` §1–6, §9 (public pages), §10 (UX), `PERFORMANCE.md` §2, §6 |
| PWA | the web row + `FRONTEND.md` §7 |
| Mobile (React Native / Expo / Flutter) | `FRONTEND.md` §3, §8, §10, `SECURITY_CHECKLIST.md` §9 |
| HTTP API / backend | `API_DESIGN.md`, `PERFORMANCE.md`, `SYSTEM_DESIGN.md` |
| Serverless / edge deploy | `PERFORMANCE.md` §4 |
| Database | `DATABASE.md` |
| AI / LLM feature | `AI_FEATURES.md` |
| CLI / library | `CODE_QUALITY.md` (public API, errors), `TESTING.md`; `PERFORMANCE.md` §3 if long-running |
| Going public / to production | `PUBLIC_REPO_CHECKLIST.md` / `PRODUCTION_READINESS.md`, `BREAK_IT.md` |

### Starting a new project from scratch
Set these up in the first commit, before features, so every later change is checked:
1. Language strict mode (TS `strict`, mypy/pyright strict, `-D warnings`), formatter, linter.
2. A test runner with one passing test, and `lint`/`typecheck`/`test`/`build` scripts the gate can find.
3. `.gitignore` (env files, keys, build output), `.env.example`, input validation at every boundary (zod / pydantic / etc.).
4. If there is a database: migrations from the first table, constraints, and RLS with policies on every user/tenant table. If there is a paid API: it's called only from the backend, with a provider-side budget cap and per-user quotas from day one.
5. `README.md` (problem, run, architecture, decisions), `ARCHITECTURE.md` (load numbers, caching, rate limiting, data model), `SECURITY.md`, `LICENSE`, and `EVALS.md` if there is any AI feature.
6. CI running `scripts/check.sh --full` plus secret scanning, then build features in small, tested, reviewed steps.

### Commands
```bash
scripts/check.sh            # fast gate: secrets, format, lint, types, unit tests
scripts/check.sh --full     # + build, e2e, dependency audit, SAST, history secret scan
scripts/public-ready.sh     # is this repo safe to make public?
scripts/project-map.sh      # what is this project? stacks, tree, entry points, routes, tables, services
```
Full audit → fix loop (Claude Code): `/repo-audit` reviews every file line by line against `docs/standards/REVIEW_CHECKLIST.md` and writes `reports/findings-<date>.md`; `/repo-fix` fixes them one by one. Other agents follow the same two skill files in `.claude/skills/`.
Per-project settings for the gate live in `.checkrc`.
<!-- END:ai-repo-kit -->
