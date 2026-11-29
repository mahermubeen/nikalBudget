-- Lock the public schema against the Supabase Data API (PostgREST).
--
-- The browser never talks to the database: every query goes through the Express
-- server, which connects as the table owner (the `postgres` role) and enforces
-- per-user ownership in server/storage.ts. Table owners bypass RLS, so the server
-- keeps working.
--
-- The Supabase anon key is public by design. Without RLS, anyone holding it could
-- read and write every table through https://<ref>.supabase.co/rest/v1/. With RLS
-- enabled and NO policies, the anon and authenticated roles get zero rows.
-- Deliberately no policies: add one only if the client is ever meant to query
-- Supabase directly, and scope it with auth.uid().
--
-- Safe to run on a database created earlier with `drizzle-kit push`.

ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "credit_cards" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "card_statements" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "loans" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "budgets" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "incomes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "expenses" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "sessions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Belt and braces: also remove table privileges from the Data API roles.
-- Guarded so the migration also runs on plain Postgres (tests, local dev).
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', r);
    END IF;
  END LOOP;
END $$;
