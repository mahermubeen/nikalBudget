-- Cash-out incomes record the card they were drawn from (audit finding F-003).
-- They used to be linked to the card only through their text ("Cash-out – <nickname>"),
-- so renaming a card broke restoring its limit on reset, delete or un-confirm.
--
-- Additive and safe to apply before the code that uses it. Production: apply by hand
-- in Supabase (never drizzle-kit migrate; see AGENTS.md).
ALTER TABLE "incomes" ADD COLUMN "cash_out_card_id" varchar;--> statement-breakpoint
ALTER TABLE "incomes" ADD CONSTRAINT "incomes_cash_out_card_id_credit_cards_id_fk" FOREIGN KEY ("cash_out_card_id") REFERENCES "public"."credit_cards"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_incomes_cash_out_card" ON "incomes" USING btree ("cash_out_card_id");
--> statement-breakpoint
-- Back-fill existing cash-outs by the card nickname in their text (one card per
-- nickname per user; checked before applying).
UPDATE "incomes" AS i
SET "cash_out_card_id" = c."id"
FROM "budgets" AS b, "credit_cards" AS c
WHERE i."budget_id" = b."id"
  AND c."user_id" = b."user_id"
  AND i."cash_out_card_id" IS NULL
  AND i."source" ~ '^Cash-out [–-] '
  AND c."nickname" = btrim(regexp_replace(i."source", '^Cash-out [–-] ', ''));
