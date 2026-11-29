-- One budget per user per month and one statement per card per month.
-- The server creates these rows on demand (INSERT ... ON CONFLICT DO NOTHING),
-- so the unique indexes are what stop two concurrent requests from making a
-- duplicate. They also replace the plain composite and user_id/card_id indexes.
--
-- Also drops indexes the planner never uses: low-selectivity status/kind
-- columns, and single-column indexes already covered by a composite that
-- starts with the same column.
--
-- Production: apply by hand in the Supabase SQL editor (never drizzle-kit
-- migrate; see AGENTS.md). Check for duplicates first; the CREATE fails if any exist:
--   SELECT user_id, year, month FROM budgets GROUP BY 1,2,3 HAVING count(*) > 1;
--   SELECT card_id, year, month FROM card_statements GROUP BY 1,2,3 HAVING count(*) > 1;

CREATE UNIQUE INDEX IF NOT EXISTS "uq_budgets_user_year_month" ON "budgets" USING btree ("user_id","year","month");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_card_statements_card_year_month" ON "card_statements" USING btree ("card_id","year","month");--> statement-breakpoint
DROP INDEX IF EXISTS "idx_budgets_user_id";--> statement-breakpoint
DROP INDEX IF EXISTS "idx_budgets_user_year_month";--> statement-breakpoint
DROP INDEX IF EXISTS "idx_card_statements_card_id";--> statement-breakpoint
DROP INDEX IF EXISTS "idx_card_statements_card_year_month";--> statement-breakpoint
DROP INDEX IF EXISTS "idx_card_statements_status";--> statement-breakpoint
DROP INDEX IF EXISTS "idx_credit_cards_user_id";--> statement-breakpoint
DROP INDEX IF EXISTS "idx_expenses_budget_id";--> statement-breakpoint
DROP INDEX IF EXISTS "idx_expenses_status";--> statement-breakpoint
DROP INDEX IF EXISTS "idx_expenses_kind";--> statement-breakpoint
DROP INDEX IF EXISTS "idx_incomes_budget_id";--> statement-breakpoint
DROP INDEX IF EXISTS "idx_incomes_status";--> statement-breakpoint
DROP INDEX IF EXISTS "idx_loans_user_id";
