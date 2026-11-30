# Performance: API calls, server, network and the whole stack

Speed problems are almost never in the code you're looking at. They come from the number of round trips, the distance between components, waiting in sequence, and work done on every request that could be done once. Find them by following one request end to end, then prove the fix with a number.

Related: `FRONTEND.md` (client side), `DATABASE.md` §7–8 (queries, indexes, pooling), `SYSTEM_DESIGN.md` (caching, queues, timeouts), `DSA_PERFORMANCE.md` (algorithms).

## 1. Measure first
- [ ] Each critical flow has a target in `ARCHITECTURE.md` (e.g. "dashboard API p95 < 300 ms, page usable < 2 s").
- [ ] **Server timing per request:** total time, plus how much went to the DB, cache and each external call. Use OpenTelemetry spans, `Server-Timing` headers, or structured logs with durations.
- [ ] Baseline numbers recorded before optimising: p50/p95/p99 latency and error rate under load (`autocannon`, `k6`, `hey`, `locust`), and the slowest queries (`pg_stat_statements`, Supabase query performance, `EXPLAIN (ANALYZE, BUFFERS)`).
- [ ] After a fix: the same measurement, and the before/after numbers in the PR.

## 2. API call efficiency
- [ ] **Parallel, not sequential:** independent awaits run together (`Promise.all` / `Promise.allSettled`, `asyncio.gather`, goroutines + `errgroup`). Three 100 ms calls in sequence are 300 ms; in parallel they're 100 ms.
- [ ] **Few round trips per screen:** one request shaped for a screen beats five generic ones, especially on mobile networks (each round trip is 50–300 ms). Use a BFF / aggregate endpoint, GraphQL with DataLoader, or batched endpoints where the client would otherwise loop.
- [ ] **No N+1 across layers:** not in SQL (`DATABASE.md`), not in service code calling another service per item, not in clients calling the API per row.
- [ ] **Return only what's needed:** select the columns the response uses, paginate, no nested blobs the screen doesn't show. Measure payload sizes; anything > 100 KB of JSON for one screen needs a reason.
- [ ] **Compression:** Brotli/gzip for JSON and text responses (usually on by default at the CDN/platform; check the `content-encoding` header).
- [ ] **HTTP caching:** public, same-for-everyone GETs carry `Cache-Control` (`s-maxage`, `stale-while-revalidate`) and are served from the CDN; per-user responses are `private` or `no-store`. `ETag` / `If-None-Match` for large resources that rarely change.
- [ ] **Connection reuse:** HTTP clients are created once and reused (keep-alive); no new client/agent per request. HTTP/2 or HTTP/3 at the edge.
- [ ] **Expensive endpoints** (search, exports, AI, reports) are cached, rate limited, or moved to a background job with `202 Accepted` (`SYSTEM_DESIGN.md`).
- [ ] **Timeouts** on every outbound call, shorter than the caller's; retries only for idempotent calls, with backoff.

## 3. Server runtime
- [ ] **Event loop / async runtime never blocked** (Node, Python async, Deno): no sync file or crypto APIs (`fs.readFileSync`, `bcrypt.hashSync`, `crypto.pbkdf2Sync`) in request handlers, no CPU-heavy loops or big `JSON.parse` on the request path, no blocking calls (`requests`, `time.sleep`, sync DB drivers) inside `async def`. Move CPU work to a worker thread/process or a queue.
- [ ] **Work done once, not per request:** config parsing, regex compilation, schema building, SDK clients, DB pools and templates are created at startup.
- [ ] **Memory:** no unbounded in-process caches or maps keyed by user/request (use an LRU with a size cap, or Redis); event listeners and intervals are removed; large files and result sets are streamed. Watch heap over a load test: a steady climb is a leak.
- [ ] **Concurrency limits:** DB pool, outbound HTTP and worker concurrency are bounded so a slow dependency can't exhaust everything (bulkheads, `SYSTEM_DESIGN.md`).
- [ ] **Logging** is async/buffered and at the right level; no per-request debug logging or logging of large payloads in production.
- [ ] **Startup and shutdown:** the app is ready only after pools are warm (readiness probe), and drains in-flight requests on SIGTERM.

## 4. Serverless and edge (Vercel, Netlify, Cloudflare, Lambda, Cloud Run)
- [ ] **Region:** functions run in the same region as the database (e.g. Vercel function region next to the Supabase/Neon region). Each DB round trip across regions adds 50–150 ms, and one request often makes several.
- [ ] **Connections:** serverless functions connect through a transaction-mode pooler (Supabase pooler port 6543, Neon pooled URL, PgBouncer, RDS Proxy) with a small pool per instance; the client is created at module scope so warm invocations reuse it.
- [ ] **Cold starts:** small function bundles (no unused SDKs), lazy imports for rarely used paths, and no heavy work at module load. Measure the first request after idle; consider provisioned concurrency / min instances only for latency-critical paths.
- [ ] **Edge vs Node runtime:** edge for light, latency-sensitive logic near users (redirects, auth checks, geo, cached reads); Node in the DB region for anything that talks to the DB more than once. Edge far from the DB is slower, not faster.
- [ ] **Limits known:** max duration, memory, payload size and concurrency for the platform; long work goes to a queue / background function.
- [ ] Static and ISR pages are used where data allows, so most traffic never invokes a function.

## 5. Database from the app's side (details in `DATABASE.md`)
- [ ] Hot queries have indexes that match their `WHERE` / `JOIN` / `ORDER BY`; checked with `EXPLAIN ANALYZE` on production-sized data, not an empty dev DB.
- [ ] RLS policies use indexed columns and `(select auth.uid())`, so they don't run a function per row.
- [ ] Aggregates for dashboards (totals, counts, per-month sums) are computed in SQL (`group by`, window functions) or precomputed, not by loading rows into the app and looping.
- [ ] Multi-statement work runs in one round trip where possible (a single query with CTEs, a function, or a batch) instead of many small queries in sequence.
- [ ] `statement_timeout` set; slow-query log or `pg_stat_statements` watched.

## 6. Caching layers, from the user inwards
| Layer | What to cache | Watch out for |
|---|---|---|
| Browser HTTP cache | Hashed static assets (`immutable`), public GETs | Never private data without `private` |
| Service worker (PWA) | App shell, static assets, public data | Per-user data, stale deploys (`FRONTEND.md` §7) |
| Client data cache (TanStack Query/SWR) | Server state per screen | Correct keys and invalidation after mutations |
| CDN / edge | Public pages, ISR, public API GETs | Cache key must include everything that varies (locale, auth) |
| App server (Redis / in-process LRU) | Expensive computed results, third-party responses | Key per tenant/user, TTL, stampede, fallback when down (`SYSTEM_DESIGN.md`) |
| Database | Materialised views, summary tables, indexes | Refresh strategy and staleness |

- [ ] Each cache in use is listed in `ARCHITECTURE.md` with key, TTL, invalidation and hit rate.

## 7. Per-file review checklist (backend)
For each route handler, service, repository and client file:
- [ ] How many DB queries and external calls does one request make? Are independent ones parallel? Any inside a loop?
- [ ] Does any call lack a timeout? Any blocking or CPU-heavy work on the request path?
- [ ] Is anything created per request that should be created once (clients, pools, regexes, schemas)?
- [ ] Is the response paginated and trimmed? Is it cacheable, and if so is it cached correctly (and privately when it's per-user)?
- [ ] Any in-memory state that breaks with two instances or grows without bound?

## 8. Tools
| Goal | Tool |
|---|---|
| API latency and load | `autocannon`, `k6`, `hey`, `locust`, `oha` |
| Tracing a request across services and DB | OpenTelemetry (+ Jaeger/Honeycomb/Grafana Tempo), Sentry Performance, Vercel/Datadog traces |
| Node event-loop and CPU | `clinic doctor` / `clinic flame`, `node --cpu-prof`, `0x` |
| Python | `py-spy`, `pyinstrument`, `scalene` |
| Go | `pprof` (`net/http/pprof`), `go test -bench`, `trace` |
| Queries | `EXPLAIN (ANALYZE, BUFFERS)`, `pg_stat_statements`, Supabase performance advisor, `auto_explain` |
| Bundle and web vitals | see `FRONTEND.md` §1 |
