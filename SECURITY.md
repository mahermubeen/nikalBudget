# Security

## Reporting a vulnerability

Please report privately via GitHub → Security → "Report a vulnerability" (or email `security@<your-domain>`). Don't open a public issue. You'll get a reply within 7 days.

## Risks considered

<!-- One row per real risk in THIS project. Point at the code that handles it. Delete rows that don't apply. -->

| Risk | How it's handled |
|---|---|
| Secrets | Loaded from environment variables (see `.env.example`); `.env*` gitignored; gitleaks in pre-commit and CI. |
| Authentication | <!-- provider / hashing / session settings, file path --> |
| Authorisation (IDOR) | <!-- how every query is scoped to the current user, file path --> |
| Input validation / injection | <!-- schema validation at boundaries, parameterised queries --> |
| XSS / CSRF | <!-- framework escaping, CSP, SameSite cookies / tokens --> |
| Rate limiting / abuse | <!-- per user + per IP, shared store, which routes, trusted proxy for client IP --> |
| Database access (RLS) | <!-- RLS on every user table, policies, app role without BYPASSRLS, policy tests --> |
| Secret-keyed services | <!-- all called from the backend only; no secrets in client bundles --> |
| Cost / budget caps | <!-- provider-side limits, per-user quotas, kill switch --> |
| File uploads | <!-- limits, type checks, storage --> |
| Payments | <!-- Stripe Checkout/Elements, webhook signature verification, server-side amounts --> |
| AI features | <!-- untrusted content delimited, output schema-validated, no tools with side effects without confirmation --> |
| Personal data | <!-- what is stored, where, retention, deletion --> |
| Dependencies | Lockfile committed; dependency audit + Dependabot; CodeQL. |

## Break-it passes
<!-- Date, environment, what was tried, what was found and fixed. See docs/standards/BREAK_IT.md. -->

## Known gaps

<!-- Be honest: what isn't handled yet and why. Reviewers trust this section more than the table. -->
-
