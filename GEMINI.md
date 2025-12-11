# Geminie Rules

## Codebase Synchronization
- **CRITICAL**: The files `server/routes.ts` and `api/handler.ts` must be kept in sync. `server/routes.ts` is used for local development, while `api/handler.ts` is used for the production build. Any logic changes made to one implementation MUST be replicated in the other.
