-- Loans: a type (BANK installment loan or a PERSON the user owes), an optional
-- total and paid-so-far, and an optional installment (null = paid in one go).
-- Existing loans keep their installment and get total NULL, paid 0, type BANK.
--
-- Receivables ("To Receive"): money the user gave to someone and expects back.
-- RLS on with no policies, like every other table (see 0001_enable_rls.sql).
--
-- Additive: safe to apply before the code that uses it. Production: apply by
-- hand in the Supabase SQL editor (never drizzle-kit migrate; see AGENTS.md).

CREATE TABLE "receivables" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" varchar NOT NULL,
	"name" varchar(100) NOT NULL,
	"total_amount" numeric(12, 2) NOT NULL,
	"received_amount" numeric(12, 2) DEFAULT '0' NOT NULL,
	"promised_date" date,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "loans" ALTER COLUMN "installment_amount" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "loans" ALTER COLUMN "next_due_date" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "loans" ADD COLUMN "loan_type" varchar(20) DEFAULT 'BANK' NOT NULL;--> statement-breakpoint
ALTER TABLE "loans" ADD COLUMN "total_amount" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "loans" ADD COLUMN "paid_amount" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "receivables" ADD CONSTRAINT "receivables_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_receivables_user_display" ON "receivables" USING btree ("user_id","display_order");--> statement-breakpoint
ALTER TABLE "loans" ADD CONSTRAINT "loans_total_or_installment" CHECK ("loans"."total_amount" IS NOT NULL OR "loans"."installment_amount" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "receivables" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON TABLE public.receivables FROM %I', r);
    END IF;
  END LOOP;
END $$;
