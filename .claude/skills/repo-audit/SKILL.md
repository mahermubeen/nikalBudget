---
name: repo-audit
description: Full audit of this repository, line by line and file by file. Maps the project first, then checks correctness, OOP/design, DSA/complexity, system design, caching, database, API, frontend/backend performance, UX, security and public/production readiness, and writes a numbered findings list for /repo-fix. Use when the user asks to audit or review the whole repo, find every issue, check it is efficient, production-ready or safe to make public, or "check everything".
---

# Repo audit

Find every real issue in the repository and write it down so it can be fixed one by one with `/repo-fix`. Every item is PASS, FAIL, WARN or NOT CHECKED, with evidence (command output, `file:line`, a measured number). Never mark something PASS that you did not check. Do not fix anything during the audit.

Work in phases, in order. Understand the project before judging it. Tools help, but **the review is yours**: when a script or tool can't run, you do that check by hand (Phase 1b). A skipped tool never means "nothing found".

## Phase 0: map the project
1. Run `scripts/project-map.sh`. Read `AGENTS.md` (Project section), `README.md`, `ARCHITECTURE.md` if present.
2. Open the entry points, router/route files, schema and migrations, and the frontend API client. Confirm or correct each guess from the script.
3. Write `reports/map-YYYY-MM-DD.md` (create `reports/`; make sure it is gitignored):
   - **App type(s):** web app, PWA, mobile, HTTP API, CLI, library, AI feature, worker. A repo can be several; a repo can be frontend-only or backend-only.
   - **Layers and stack** with their folders; **routes/endpoints** and **tables** with who may access each; **external services** and which side calls them.
   - **Deploy:** platform, regions (app and DB), runtime. **Visibility:** public or private (decides whether Phase 1 runs `public-ready.sh`).
   - **System view** (`SYSTEM_DESIGN.md` Part 4): a Mermaid diagram of the real request path, the stateful parts, single points of failure.
   - **The 3–5 critical user flows.**
4. Pick the standards that apply from the "Which standards apply" table in `AGENTS.md`.

## Phase 1: automated baseline
5. `scripts/check.sh --list`, then `scripts/check.sh --full`. Record the summary verbatim: passed, **failed**, **warnings** (analyzer findings: each one becomes a candidate you confirm in Phase 2) and **skipped**.
6. If the repo is public or may become public: `scripts/public-ready.sh`; record FAIL/WARN lines and judge each WARN. If it is private and will stay private: mark "public repo" N/A, but secrets checks from step 5 still apply.

### Phase 1b: do every skipped check by hand
For each line under "skipped" in the summary, do the manual equivalent and record "done by hand: <result>" or "NOT CHECKED: <reason>":
| Skipped check | Do this instead |
|---|---|
| lint / typecheck / tests (no script, tool missing) | Read for type errors and unhandled cases in Phase 2; list untested flows in Phase 5; say the gate could not run |
| gitleaks | `git grep -nIE` for key patterns (`AKIA`, `sk-`, `ghp_`, `xox`, `-----BEGIN`, `postgres://user:pass@`) in the tree and `git log -p` for history |
| dependency audit | Read the manifest; check the major frameworks' versions against known advisories (GitHub advisory DB / `npm view <pkg> versions`) |
| knip / vulture (dead code) | For each exported symbol in the files you review, search for its uses; list unused exports, files and dependencies (a dependency no file imports) |
| madge (circular imports) | Trace imports from the entry points through the core modules; note any cycle and any layer importing upward (UI → server, repository → handler) |
| jscpd (duplication) | Compare files with similar names/roles (list components, dialogs, handlers, services); flag logic copied in 2+ places |
| lizard (complexity) | While reading, flag functions > 40–60 lines, > 3 nesting levels, > 4–5 params, or many branches (`CODE_QUALITY.md` size guides) |
| semgrep (SAST + kit rules) | Grep for each pattern in `.semgrep/kit.yml` and the injection/secret sinks in `SECURITY_CHECKLIST.md` §4, then read each hit |
| size-limit / Lighthouse | Build, list chunk sizes (gzip) per route; read `index.html` and the router for render-blocking resources and waterfalls |
| hadolint / shellcheck / trivy | Read the Dockerfiles, scripts and IaC against `SECURITY_CHECKLIST.md` §7 |
| RLS check (non-SQL migrations) | Read the ORM migrations/schema for every table and its policies |

## Phase 2: line-by-line, file-by-file review (the ledger)
7. Get the file list with `scripts/project-map.sh --files`. **Every file gets one ledger row**: `| file | layer | lines read | status | findings |`. Status: `reviewed`, `reviewed: no issues`, or `NOT CHECKED (<reason>)`. Generated or vendored code may share one row with a reason. Tests are reviewed too.
8. **Read each file in full** (in chunks if long; record the line ranges) and apply every section of `docs/standards/REVIEW_CHECKLIST.md`: correctness, OOP/design, DSA/complexity, system design, security, performance, UX/accessibility, data/API contract, tests, hygiene. Check how its exports are used (callers) before judging them.
9. Review in flow order so callers come before callees:
   - **Backend:** entry/app setup → middleware → routes/handlers → services → repositories/queries → migrations/SQL → jobs/workers.
   - **Frontend:** app shell/router → pages/screens → components → hooks/stores → API client → service worker/manifest → styles/config.
   - **Shared:** types/schemas, config, scripts, Dockerfiles, CI workflows, tests.
10. Also apply the layer-specific standards:
    | Layer | Standards |
    |---|---|
    | Route / handler / middleware | `API_DESIGN.md`, `SECURITY_CHECKLIST.md` §2–5, `PERFORMANCE.md` §2–3, §7 |
    | Service / domain logic | `CODE_QUALITY.md` (smells), `SYSTEM_DESIGN.md`, `DATABASE.md` §5 |
    | Repository / SQL / migration | `DATABASE.md`, `PERFORMANCE.md` §5 |
    | Page / component / hook / store | `FRONTEND.md` §2–5, §9–11, `CODE_QUALITY.md` (Frontend specifics) |
    | Service worker / manifest | `FRONTEND.md` §7 |
    | Mobile screen | `FRONTEND.md` §8, §10, `SECURITY_CHECKLIST.md` §9 |
    | AI / LLM code | `AI_FEATURES.md`, `SECURITY_CHECKLIST.md` §8 |
    | Config, Docker, CI, infra | `SECURITY_CHECKLIST.md` §7, `PRODUCTION_READINESS.md`, `PERFORMANCE.md` §4 |
11. Each finding gets an ID (`F-001`, ...), `file:line`, checklist section, severity (`REVIEW_CHECKLIST.md`), what happens because of it (a concrete input → wrong result/crash/leak/slowdown), the fix, and the test that would catch it.
12. **Large repos (roughly > 150 source files):** split the file list by folder or layer across subagents. Give each the map, `REVIEW_CHECKLIST.md`, the layer table and the ledger/finding formats; require a ledger row per file with line ranges. Merge, then spot-check 1–2 files per subagent yourself by reading them.
13. **Coverage proof:** compare the ledger with `scripts/project-map.sh --files`. Any file without a row means the audit is not finished.

## Phase 3: trace the critical flows end to end
14. For each flow, follow one request from the UI event to the database and back across files. Record requests per screen (parallel or waterfall), queries per request (N+1, indexes), authN and object-level authZ at each hop, caching at each layer (`PERFORMANCE.md` §6), timeouts/retries/errors and what the user sees, and anything the client does that only the server should. New problems become findings.
15. Fill the failure-mode table from `SYSTEM_DESIGN.md` Part 4 for each dependency.

## Phase 4: measure (local or staging, or read-only against production)
16. Measure what applies; record numbers or NOT CHECKED with the reason:
    - **Frontend:** Lighthouse (performance, accessibility, best practices, SEO; LCP, INP/TBT, CLS); JS per route (gzip) from the build; request waterfall of the main screen.
    - **API:** p50/p95/p99 and error rate for critical endpoints (`autocannon`/k6) with a test account; TTFB and headers of public URLs (`curl -w`, `curl -I`).
    - **Database:** `EXPLAIN (ANALYZE, BUFFERS)` for the hottest queries; Supabase advisors if Supabase.
    - **PWA:** installability, offline load, update after a new build.
    Never load-test or attack a system the user doesn't own, or production, without explicit permission.

## Phase 5: cross-cutting checks
17. Database: RLS/policies (or the project's documented equivalent), constraints, forward-only migrations, transactions, pooling, timeouts.
18. Tests (`TESTING.md`): coverage per critical flow (unit / integration / e2e); the biggest untested risk.
19. AI features (if any): `EVALS.md` current, output validated, retrieval measured, agent limits, budget caps.
20. `BREAK_IT.md`: items that apply and whether `SECURITY.md` records a pass.
21. Docs: README, ARCHITECTURE.md (numbers, caching, rate limiting, data model, budgets), LICENSE (public), SECURITY.md, `.env.example`, AGENTS.md Project section.

## Phase 6: second pass (catch what the first pass missed)
22. Re-read the files with the most findings and every file on a critical flow, looking only for issues not yet listed: races, time zones, money, authZ on every id, error paths, stale UI state. Also re-check each finding: drop false positives, merge duplicates, fix severities. Record in the report what the second pass added and removed.

## Outputs
Write two files in `reports/`:

**`audit-YYYY-MM-DD.md`**
1. Verdicts: READY / READY WITH WARNINGS / NOT READY for "public repo" (or N/A if private) and "production", plus a one-line performance verdict with key numbers.
2. Summary table: area | status | evidence. Areas: correctness, OOP/design, DSA/complexity, system design/caching, security, authZ/RLS, database, API design, backend performance, frontend performance, UX/accessibility, PWA/mobile (if applicable), tests, AI (if applicable), docs, CI/supply chain, secrets.
3. Gate summary (verbatim) and the Phase 1b table of manual checks.
4. System view (Mermaid diagram, stateful parts, failure-mode table).
5. Flow traces and measurements.
6. The ledger (every source file, with line ranges).
7. What the second pass added/removed.

**`findings-YYYY-MM-DD.md`** (the fix queue `/repo-fix` reads)
```
# Findings YYYY-MM-DD (<repo>, <branch>@<short sha>)
Order: blocking → high → medium → low; within a level: correctness, security, data, system design, performance, OOP/design, UX, hygiene.

- [ ] F-001 | high | correctness | client/src/components/AddExpenseDialog.tsx:49 | stale statements response can link a bill to the wrong card | fetch via useQuery keyed by card id | test: switch cards with delayed responses, assert statements match selected card
- [ ] F-002 | ...
```
One finding per line, each with a fix and a test. Items that need a decision from the user (behaviour change, migration on a shared DB, new dependency) end with `| needs decision: <question>`.

Finish by telling the user the verdicts, the counts per severity, the top 5 findings, what was NOT CHECKED and why, and that `/repo-fix` will work through `findings-YYYY-MM-DD.md` one item at a time.
