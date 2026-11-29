# Architecture

## Overview
<!-- 3-5 sentences: what the system does and its main parts. -->

```mermaid
flowchart LR
  user[User] --> web[Web / mobile app]
  web -->|own API only| api[Backend: auth, validation, rate limits, budget caps]
  api --> db[(Database, RLS on)]
  api --> cache[(Redis: cache, rate limits)]
  api --> queue[[Job queue]]
  api --> ext[Paid / secret-keyed services: LLM, S3, email]
```

## Numbers
<!-- From docs/standards/SYSTEM_DESIGN.md section 0. -->
| | Value |
|---|---|
| Expected users / peak req/s | |
| Data size now / in a year | |
| Latency target (p95, main action) | |
| Monthly cost ceiling | |

## Components
| Part | Responsibility | Code |
|---|---|---|
| | | |

## Data flow for the main use case
1.

## Data model and access control
<!-- Main tables and relationships; how RLS / tenant scoping works; which role the app connects as. -->

## Caching
<!-- What is cached, key, TTL, invalidation, what happens when the cache is down. "Nothing yet" is a fine answer. -->

## Rate limiting and quotas
<!-- Which routes, keyed by what, algorithm, where the counter lives, fail-open or fail-closed. -->

## Cost and budget caps
<!-- Each paid service: provider-side cap, per-user quota, kill switch. -->

## Scaling and bottlenecks
<!-- What breaks first at 10x load, and what you'd change. Load-test results. -->

## Decisions and trade-offs
<!-- The short version; full records in docs/decisions/. This is the answer to "why did you choose this approach?" -->
| Decision | Why | Alternative rejected |
|---|---|---|
| | | |
