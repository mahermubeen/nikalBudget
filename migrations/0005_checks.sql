-- CHECK constraints for the rules the API already validates (audit finding F-014), so
-- the database is the last line of defence: statuses, kinds and loan types from a fixed
-- list, months 1-12, card days 1-31, no negative amounts, received <= total.
-- Not on credit_cards.available_limit: it moves with cash-outs and bill payments.
-- Production data was checked for violations first (none). Apply by hand in Supabase.
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_month_valid" CHECK ("budgets"."month" BETWEEN 1 AND 12);--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_balance_used_nonneg" CHECK ("budgets"."balance_used" >= 0);--> statement-breakpoint
ALTER TABLE "card_statements" ADD CONSTRAINT "card_statements_status_valid" CHECK ("card_statements"."status" IN ('pending', 'done'));--> statement-breakpoint
ALTER TABLE "card_statements" ADD CONSTRAINT "card_statements_month_valid" CHECK ("card_statements"."month" BETWEEN 1 AND 12);--> statement-breakpoint
ALTER TABLE "card_statements" ADD CONSTRAINT "card_statements_amounts_nonneg" CHECK ("card_statements"."total_due" >= 0 AND "card_statements"."minimum_due" >= 0);--> statement-breakpoint
ALTER TABLE "credit_cards" ADD CONSTRAINT "credit_cards_days_valid" CHECK ("credit_cards"."statement_day" BETWEEN 1 AND 31 AND "credit_cards"."due_day" BETWEEN 1 AND 31);--> statement-breakpoint
ALTER TABLE "credit_cards" ADD CONSTRAINT "credit_cards_total_limit_nonneg" CHECK ("credit_cards"."total_limit" IS NULL OR "credit_cards"."total_limit" >= 0);--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_status_valid" CHECK ("expenses"."status" IN ('pending', 'done'));--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_kind_valid" CHECK ("expenses"."kind" IN ('REGULAR', 'CARD_BILL', 'LOAN'));--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_amount_nonneg" CHECK ("expenses"."amount" >= 0);--> statement-breakpoint
ALTER TABLE "incomes" ADD CONSTRAINT "incomes_status_valid" CHECK ("incomes"."status" IN ('pending', 'done'));--> statement-breakpoint
ALTER TABLE "incomes" ADD CONSTRAINT "incomes_amount_nonneg" CHECK ("incomes"."amount" >= 0);--> statement-breakpoint
ALTER TABLE "loans" ADD CONSTRAINT "loans_type_valid" CHECK ("loans"."loan_type" IN ('BANK', 'PERSON'));--> statement-breakpoint
ALTER TABLE "loans" ADD CONSTRAINT "loans_amounts_nonneg" CHECK ("loans"."paid_amount" >= 0 AND ("loans"."total_amount" IS NULL OR "loans"."total_amount" >= 0) AND ("loans"."installment_amount" IS NULL OR "loans"."installment_amount" >= 0));--> statement-breakpoint
ALTER TABLE "receivables" ADD CONSTRAINT "receivables_amounts_valid" CHECK ("receivables"."total_amount" >= 0 AND "receivables"."received_amount" >= 0 AND "receivables"."received_amount" <= "receivables"."total_amount");