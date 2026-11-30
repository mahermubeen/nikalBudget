# Line-by-line review checklist

This is what "reviewed" means in an audit (`/repo-audit`) and in a self-review. Read the **whole file**, top to bottom: in chunks for long files, never only grep hits. For every function, component, query and handler, walk the sections below. Grep is for finding *candidates* across the repo; a finding is only real once you've read the code around it.

Each finding records: **file:line**, **section**, **severity**, **what is wrong**, **what happens because of it** (a concrete input → wrong result, crash, leak, slowdown), **the fix**, and **the test** that would catch it.

## Severity
| Level | Meaning | Examples |
|---|---|---|
| blocking | Data loss, security hole, money wrong, or a crash on a main flow. Fix before anything ships. | IDOR, SQL injection, secret in client bundle, double charge, RLS off on an exposed table |
| high | Wrong result or broken flow for some users, or a serious performance/availability problem. | race that links data to the wrong record, timezone bug on due dates, N+1 on the main page, no timeout on a payment call |
| medium | Real defect with limited impact, design flaw that will cause bugs, or a measurable slowdown. | float money totals, god component, GET with side effects, sequential awaits on a hot path |
| low | Maintainability, consistency, minor UX or hygiene. | debug logs, magic numbers, 200 instead of 201, missing `timestamptz` |

Don't inflate: a style preference the formatter or linter owns is not a finding.

## 1. Correctness
- [ ] Every branch handles empty, `null`/`undefined`, zero, negative, very large, duplicate and unicode input.
- [ ] Off-by-one in loops, ranges, pagination, month/day arithmetic (months 0- vs 1-based, last day of month, leap years).
- [ ] **Dates and time zones:** no `toISOString()` for a *local* date, no server `new Date()` for a user's "today", stored instants are UTC, displayed dates use the user's zone.
- [ ] **Money:** integer minor units or decimal type; no float sums (`parseFloat` in `reduce`), rounding happens once at the end.
- [ ] **Async:** every promise is awaited or deliberately fire-and-forget with error handling; no `forEach(async …)`; errors propagate to a handler.
- [ ] **Races:** read-then-write on shared rows is atomic or locked; responses that can arrive out of order are ignored when stale (UI) or rejected (API); double submit is harmless.
- [ ] **State:** no stale closures (effects/callbacks capturing old values), no mutation of shared or cached objects, derived state not duplicated.
- [ ] Return values and error results are checked (e.g. "0 rows updated" → 404, not success).
- [ ] The code does what its name, comment and caller expect. Comments that contradict the code are findings.

## 2. OOP and design (`CODE_QUALITY.md`)
- [ ] **Single responsibility:** the file/class/function has one reason to change. God files (> 400 lines doing several jobs), components with many unrelated states, services that know HTTP.
- [ ] **Layering:** handler → service → repository/client. No SQL in handlers or components, no business rules in UI or SQL strings, no framework objects in domain logic.
- [ ] **Dependencies point inward** and are injected where there's I/O (testable without the network/DB).
- [ ] **Duplication:** search the repo before flagging; the same logic in 2+ places that must change together is a finding (and so is a shared helper that exists but isn't used).
- [ ] **Smells** (see `CODE_QUALITY.md` smells table): feature envy, primitive obsession (ids/money/dates/status as raw strings), long parameter lists (> 4), deep nesting (> 3), flag arguments, magic values, shotgun surgery, data clumps, speculative generality.
- [ ] **Relationships are explicit:** records linked by foreign key/id, not by matching names or labels.
- [ ] **Invariants are encapsulated:** statuses with allowed transitions in one place (state machine); value types that can't be invalid.
- [ ] **Interfaces/contracts:** subtypes honour the parent's contract (Liskov); small, caller-shaped interfaces; no `any`/untyped dicts crossing module boundaries.
- [ ] **Inheritance** depth ≤ 2 and justified; composition otherwise.

## 3. DSA and complexity (`DSA_PERFORMANCE.md`)
- [ ] For each loop: what is n, can it grow, and what's inside? Nested loops over growing collections, `includes`/`find`/`indexOf`/`in list` inside a loop → Map/Set.
- [ ] Work repeated inside loops that could be hoisted (regex, parsing, sorting, queries, network calls).
- [ ] The right structure: Map/Set for lookup and dedupe, heap for top-k, queue/deque for FIFO, sorted + binary search for ranges.
- [ ] Sorting only when needed, and once.
- [ ] Recursion depth and input sizes are bounded; regexes on user input can't backtrack catastrophically.
- [ ] Large data is streamed/paginated, not loaded whole.
- [ ] Cyclomatic complexity: functions over ~10 branches (lizard `CCN`) are hard to test fully; split them or move decisions into a table/strategy. Long JSX markup inflates line counts, so lizard judges code lines (NLOC, default 80) rather than raw length.
- [ ] State the per-request complexity for hot paths in the finding when it matters ("O(cards × statements) per edit").

## 4. System design (`SYSTEM_DESIGN.md`, `PERFORMANCE.md`)
- [ ] **Round trips:** independent awaits run in parallel; no query/API call per item (N+1) in services, loops or clients; screens don't need many chatty calls.
- [ ] **Statelessness:** no per-instance memory that breaks with 2+ instances (rate limits, caches, sessions, locks) unless documented as acceptable.
- [ ] **Caching:** cache keys include everything the value depends on (user/tenant); invalidation after writes; private data never in a shared cache; cache failure falls back.
- [ ] **Transactions and idempotency:** multi-step writes in one transaction; retry-prone writes (payments, webhooks, jobs) idempotent; no network calls inside DB transactions.
- [ ] **Timeouts, retries, fallbacks** on every external call; retries only for idempotent operations.
- [ ] **Failure modes:** what does the user see if the DB, cache, auth provider or a third-party API is slow or down?
- [ ] **Slow work** (email, exports, AI, imports) is queued, not done in the request.
- [ ] **Consistency:** reads after writes see the write where the user expects it.

## 5. Security (`SECURITY_CHECKLIST.md`)
- [ ] AuthN on every non-public route; **object-level authZ** on every id from the client (query scoped by owner/tenant).
- [ ] Input validated with a schema at the boundary (type, length, range, enum); server-owned fields not client-settable.
- [ ] No injection: parameterised SQL, no shell/HTML/path built from input, no `eval`/`dangerouslySetInnerHTML` with user data.
- [ ] No secrets in code or client bundles; secret-keyed/paid services called only from the backend.
- [ ] No account enumeration or sensitive detail in error messages; no tokens, passwords or personal data in logs.
- [ ] CSRF/CORS correct for cookie auth; rate limits on auth and expensive routes; uploads and URLs fetched server-side validated (SSRF).
- [ ] Crypto: random tokens from a CSPRNG (`crypto.randomBytes`/`randomUUID`), never `Math.random`.

## 6. Performance
- [ ] **Backend:** no sync/CPU-heavy work on the request path; clients/pools/schemas created once; DB round trips per request counted; indexes match filters.
- [ ] **Frontend:** no request waterfalls (fetch-on-render chains, auth → chunk → data); server state in a client cache with sensible keys; heavy code lazy-loaded; long lists virtualised; no expensive work in render; effects clean up.
- [ ] **Payloads:** only needed fields; pagination; compression and HTTP caching where public.

## 7. UX and accessibility (`FRONTEND.md` §9–10, `TESTING.md` frontend checklist)
- [ ] Loading, empty, error and success states exist; errors say what to do next and offer retry.
- [ ] Submit disabled while pending; double click harmless; optimistic updates roll back on failure.
- [ ] Destructive actions confirm or can be undone.
- [ ] Forms: labels, inline validation that matches the server rules, sensible input types/`inputMode`, focus moves to the first error.
- [ ] Keyboard reachable, visible focus, dialogs trap and restore focus; tap targets ≥ 44 px; works at 360 px width; no layout shift.

## 8. Data and API contract (`API_DESIGN.md`, `DATABASE.md`)
- [ ] GET never changes state; correct status codes (201 create, 404 not found/not yours, 409 conflict, 422 validation, 429 limits).
- [ ] One error shape; lists paginated; filters and sort fields allow-listed.
- [ ] Database constraints (NOT NULL, UNIQUE, CHECK, FK with explicit `on delete`) back up the rules the code enforces; `timestamptz` for instants; money in `numeric`/integer.
- [ ] Migrations forward-only; new tables have RLS (or the project's documented equivalent).

## 9. Tests (`TESTING.md`)
- [ ] The file's behaviour is covered at the right level (unit / integration / e2e); name the missing edge case or attack if not.
- [ ] Tests assert behaviour, are deterministic (time, randomness, network), and would fail if the code broke.

## 10. Hygiene
- [ ] No dead code, unused exports/deps, commented-out code, debug `console.log`/`print`, leftover TODOs in real paths.
- [ ] No `any`/unsafe casts/`@ts-ignore`/`# type: ignore` without a reason.
- [ ] Names say intent and units (`timeoutMs`, `amountCents`); no magic numbers.
- [ ] Config from validated environment; no hard-coded per-environment values.

## Before marking a file reviewed
- [ ] You read every line (note the line ranges in the ledger for long files).
- [ ] You checked how its exports are called (callers) and what it calls.
- [ ] Every finding has file:line, severity, impact, fix and test.
