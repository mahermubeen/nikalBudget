CREATE TABLE "budgets" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" varchar NOT NULL,
	"year" integer NOT NULL,
	"month" integer NOT NULL,
	"balance_used" numeric(12, 2) DEFAULT '0' NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "card_statements" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"card_id" varchar NOT NULL,
	"year" integer NOT NULL,
	"month" integer NOT NULL,
	"statement_date" date NOT NULL,
	"due_date" date NOT NULL,
	"total_due" numeric(12, 2) NOT NULL,
	"minimum_due" numeric(12, 2) NOT NULL,
	"available_limit" numeric(12, 2) NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"paid_date" date,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "credit_cards" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" varchar NOT NULL,
	"nickname" varchar(100) NOT NULL,
	"issuer" varchar(100),
	"last4" varchar(4),
	"statement_day" integer NOT NULL,
	"due_day" integer NOT NULL,
	"day_difference" integer NOT NULL,
	"first_statement_date" date,
	"billing_cycle_days" integer DEFAULT 30,
	"total_limit" numeric(12, 2),
	"available_limit" numeric(12, 2),
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"budget_id" varchar NOT NULL,
	"label" varchar(200) NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"recurring" boolean DEFAULT false NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"paid_date" date,
	"kind" varchar(20) DEFAULT 'REGULAR' NOT NULL,
	"linked_card_statement_id" varchar,
	"linked_loan_id" varchar,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "incomes" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"budget_id" varchar NOT NULL,
	"source" varchar(200) NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"recurring" boolean DEFAULT false NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"paid_date" date,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "loans" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" varchar NOT NULL,
	"name" varchar(100) NOT NULL,
	"installment_amount" numeric(12, 2) NOT NULL,
	"next_due_date" date NOT NULL,
	"recurring" boolean DEFAULT true NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"sid" varchar PRIMARY KEY NOT NULL,
	"sess" jsonb NOT NULL,
	"expire" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" varchar PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar,
	"first_name" varchar,
	"last_name" varchar,
	"phone_number" varchar(20),
	"profile_image_url" varchar,
	"currency_code" varchar(3) DEFAULT 'PKR' NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_statements" ADD CONSTRAINT "card_statements_card_id_credit_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."credit_cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_cards" ADD CONSTRAINT "credit_cards_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_budget_id_budgets_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."budgets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_linked_card_statement_id_card_statements_id_fk" FOREIGN KEY ("linked_card_statement_id") REFERENCES "public"."card_statements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_linked_loan_id_loans_id_fk" FOREIGN KEY ("linked_loan_id") REFERENCES "public"."loans"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incomes" ADD CONSTRAINT "incomes_budget_id_budgets_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."budgets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loans" ADD CONSTRAINT "loans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_budgets_user_id" ON "budgets" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_budgets_user_year_month" ON "budgets" USING btree ("user_id","year","month");--> statement-breakpoint
CREATE INDEX "idx_card_statements_card_id" ON "card_statements" USING btree ("card_id");--> statement-breakpoint
CREATE INDEX "idx_card_statements_card_year_month" ON "card_statements" USING btree ("card_id","year","month");--> statement-breakpoint
CREATE INDEX "idx_card_statements_status" ON "card_statements" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_card_statements_due_date" ON "card_statements" USING btree ("due_date");--> statement-breakpoint
CREATE INDEX "idx_credit_cards_user_id" ON "credit_cards" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_credit_cards_user_display" ON "credit_cards" USING btree ("user_id","display_order");--> statement-breakpoint
CREATE INDEX "idx_expenses_budget_id" ON "expenses" USING btree ("budget_id");--> statement-breakpoint
CREATE INDEX "idx_expenses_budget_display" ON "expenses" USING btree ("budget_id","display_order");--> statement-breakpoint
CREATE INDEX "idx_expenses_status" ON "expenses" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_expenses_kind" ON "expenses" USING btree ("kind");--> statement-breakpoint
CREATE INDEX "idx_expenses_linked_statement" ON "expenses" USING btree ("linked_card_statement_id");--> statement-breakpoint
CREATE INDEX "idx_expenses_linked_loan" ON "expenses" USING btree ("linked_loan_id");--> statement-breakpoint
CREATE INDEX "idx_incomes_budget_id" ON "incomes" USING btree ("budget_id");--> statement-breakpoint
CREATE INDEX "idx_incomes_budget_display" ON "incomes" USING btree ("budget_id","display_order");--> statement-breakpoint
CREATE INDEX "idx_incomes_status" ON "incomes" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_loans_user_id" ON "loans" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_loans_user_display" ON "loans" USING btree ("user_id","display_order");--> statement-breakpoint
CREATE INDEX "IDX_session_expire" ON "sessions" USING btree ("expire");