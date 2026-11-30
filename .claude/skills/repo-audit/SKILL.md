---
name: repo-audit
description: Full audit of this repository, file by file: it maps the project first, then checks code quality (OOP/DSA), system design, caching, database, API and frontend performance, security and public/production readiness. Use when the user asks to audit the repo, review the whole codebase, check it is efficient, production-ready or safe to make public, or "check everything".
---

# Repo audit

Produce an evidence-based audit. Every item is PASS, FAIL, WARN or NOT CHECKED, with the evidence (command output, `file:line`, a measured number). Never mark something PASS that you did not actually check. Do not fix anything during the audit unless the user asks.

Work in phases, in order. Understand the project before judging it.

## Phase 0: map the project (before any checks)
1. Run `scripts/project-map.sh`. Read `AGENTS.md` (Project section), `README.md`, `ARCHITECTURE.md` if present.
2. Open and read the entry points, the router / route files, the schema and migrations, and the API client on the frontend. Confirm or correct each guess from the script.
3. Write `reports/map-YYYY-MM-DD.md` (create `reports/`; make sure it is gitignored):
   - **App type(s):** web app, PWA, mobile, HTTP API, CLI, library, AI feature, background worker. A repo can be several.
   - **Layers and stack:** frontend, backend, database, cache, queue, hosting, with the folders for each.
   - **Data flow:** how one request travels from UI → API → service → DB / external service and back.
   - **Routes / endpoints** and **tables**, with who may access each.
   - **External services** and which side (client or server) calls them.
   - **Deploy:** platform, regions (app and DB), runtime (edge / Node / container).
   - **The 3–5 critical user flows** (sign-up, the main action, payment, ...).
4. Pick the standards that apply, using the profile table in `AGENTS.md` ("Which standards apply").

## Phase 1: automated baseline
5. Run `scripts/check.sh --list`, then `scripts/check.sh --full`. Record the summary block verbatim, including every SKIPPED line.
6. Run `scripts/public-ready.sh`. Record FAIL/WARN lines verbatim. For each WARN, open the hit and decide: real problem, or intentional (say why).

## Phase 2: file-by-file review (the ledger)
7. Get the file list with `scripts/project-map.sh --files`. Every file in it gets one row in the ledger:
   `| file | layer | status | findings |` where status is `reviewed`, `reviewed: no issues` or `NOT CHECKED (<reason>)`. Generated files, fixtures and vendored code may be grouped into one row with a reason.
8. Review in flow order, so you read callers before callees:
   - **Backend:** entry/app setup → middleware → routes/handlers → services → repositories/queries → migrations/SQL.
   - **Frontend:** app shell/router → pages/screens → components → hooks/stores → API client → service worker/manifest.
   - **Shared:** types/schemas, config, scripts, Dockerfiles, CI workflows.
9. Check each file against the standards for its layer:
   | Layer | Standards |
   |---|---|
   | Any code | `CODE_QUALITY.md` (structure, SOLID, patterns, errors, naming), `DSA_PERFORMANCE.md` (complexity, data structures) |
   | Route / handler / middleware | `API_DESIGN.md`, `SECURITY_CHECKLIST.md` §2–5, `PERFORMANCE.md` §2–3, §7 |
   | Service / domain logic | `CODE_QUALITY.md`, `SYSTEM_DESIGN.md` (caching, idempotency, timeouts), `DATABASE.md` §5 (transactions) |
   | Repository / SQL / migration | `DATABASE.md` (constraints, indexes, RLS, N+1), `PERFORMANCE.md` §5 |
   | Page / component / hook / store | `FRONTEND.md` §2–5, §9–10, `CODE_QUALITY.md` (Frontend specifics) |
   | Service worker / manifest | `FRONTEND.md` §7 |
   | Mobile screen | `FRONTEND.md` §8, `SECURITY_CHECKLIST.md` §9 |
   | AI / LLM code | `AI_FEATURES.md`, `SECURITY_CHECKLIST.md` §8 |
   | Config, Docker, CI, infra | `SECURITY_CHECKLIST.md` §7, `PRODUCTION_READINESS.md`, `PERFORMANCE.md` §4 |
10. Each finding names the file and line, what's wrong, why it matters (bug, security, speed, cost, maintainability) and the fix. Report every real finding; skip style nits the formatter or linter owns.
11. **Large repos (roughly > 150 source files):** split the file list by top-level folder or layer and give each part to a subagent with the map, the standards table above and the ledger format. Then merge the ledgers, check that every file from step 7 has a row, and remove duplicate findings.

## Phase 3: trace the critical flows end to end
12. For each flow from the map, follow one request from the UI event to the database and back, across files. Record:
    - requests per screen, and whether independent ones run in parallel (waterfalls)
    - DB queries per request and any N+1, missing index or unbounded query
    - authN and object-level authZ at each hop; RLS on each table touched
    - caching at each layer (`PERFORMANCE.md` §6) and whether it is correct for private data
    - timeouts, retries, error handling and what the user sees on failure
    - anything the client does that only the server should (secret keys, paid APIs, business rules)

## Phase 4: measure (local or staging only)
13. Build and run the app locally (or use a staging URL the user owns). Measure what applies and record the numbers:
    - **Frontend:** Lighthouse on the main pages (performance, accessibility, best practices, SEO; LCP, INP/TBT, CLS), JS per route from the build output or bundle analyzer, and the request count/waterfall for the main screen (DevTools or Playwright HAR).
    - **API:** p50/p95/p99 and error rate for the critical endpoints (`autocannon -c 10 -d 20 <url>` or k6), with a test account.
    - **Database:** `EXPLAIN (ANALYZE, BUFFERS)` for the hottest queries found in Phases 2–3; Supabase advisors if Supabase.
    - **PWA:** Lighthouse installability, offline load, update after a new build.
    Anything you could not run is NOT CHECKED with the reason (no credentials, no staging, tool missing). Never load-test or attack a system the user doesn't own, or production without explicit permission.

## Phase 5: cross-cutting checks
14. Database: every user/tenant table has RLS and policies (with `WITH CHECK` on writes), constraints for core rules, forward-only migrations, transactions around multi-step writes, pooling and timeouts.
15. Tests (`TESTING.md`): for each critical flow, unit / integration / e2e coverage. Name the biggest untested risk.
16. AI features: `EVALS.md` exists and is current, output validated, retrieval measured, agent limits, hard budget caps.
17. `BREAK_IT.md`: which items apply and whether `SECURITY.md` records a pass.
18. Docs: README (problem, run, architecture, decisions), ARCHITECTURE.md (numbers, caching, rate limiting, data model, performance budgets), LICENSE, SECURITY.md, `.env.example`, AGENTS.md Project section filled in.

## Report
Write `reports/audit-YYYY-MM-DD.md` with:
1. **Verdicts:** READY / READY WITH WARNINGS / NOT READY, separately for "public repo" and "production", plus a one-line performance verdict with the key numbers.
2. **Summary table:** area | status | evidence | fix. Areas: secrets, security, authZ/RLS, database, API design, system design/caching, backend performance, frontend performance, PWA/mobile (if applicable), code quality/OOP, DSA/complexity, tests, AI (if applicable), docs, CI/supply chain.
3. **Findings** ranked by severity (blocking → high → medium → low), each with `file:line`, impact and fix.
4. **Flow traces** from Phase 3 and **measurements** from Phase 4.
5. **The ledger** from Phase 2 (every source file).
6. **Fix plan:** blocking items first, in commit-sized steps.

If the user asks for fixes: fix blocking items first, one commit-sized step at a time, re-running `scripts/check.sh` after each, and re-measure anything you changed for performance.
