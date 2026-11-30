import { sql } from 'drizzle-orm';
import {
  index,
  uniqueIndex,
  check,
  jsonb,
  pgTable,
  timestamp,
  varchar,
  integer,
  decimal,
  boolean,
  date,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Session storage table (connect-pg-simple)
export const sessions = pgTable(
  "sessions",
  {
    sid: varchar("sid").primaryKey(),
    sess: jsonb("sess").notNull(),
    expire: timestamp("expire").notNull(),
  },
  (table) => [index("IDX_session_expire").on(table.expire)],
);

// App users; id matches the Supabase Auth user id
export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  email: varchar("email").unique(),
  firstName: varchar("first_name"),
  lastName: varchar("last_name"),
  phoneNumber: varchar("phone_number", { length: 20 }),
  profileImageUrl: varchar("profile_image_url"),
  currencyCode: varchar("currency_code", { length: 3 }).default('PKR').notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const usersRelations = relations(users, ({ many }) => ({
  creditCards: many(creditCards),
  loans: many(loans),
  receivables: many(receivables),
  budgets: many(budgets),
}));

export type UpsertUser = typeof users.$inferInsert;
export type User = typeof users.$inferSelect;

// Credit Cards table
export const creditCards = pgTable("credit_cards", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: 'cascade' }),
  nickname: varchar("nickname", { length: 100 }).notNull(),
  issuer: varchar("issuer", { length: 100 }),
  last4: varchar("last4", { length: 4 }),
  statementDay: integer("statement_day").notNull(), // Day of month for statement (1-31) - kept for backward compatibility
  dueDay: integer("due_day").notNull(), // Day of month for due date (1-31) - kept for backward compatibility
  dayDifference: integer("day_difference").notNull(), // Days between statement and due
  firstStatementDate: date("first_statement_date"), // Actual first known statement date (nullable for backward compatibility)
  billingCycleDays: integer("billing_cycle_days").default(30), // Number of days in billing cycle (typically 28-30)
  totalLimit: decimal("total_limit", { precision: 12, scale: 2 }), // Total credit limit
  availableLimit: decimal("available_limit", { precision: 12, scale: 2 }), // Available limit for withdrawal
  displayOrder: integer("display_order").notNull().default(0), // User-defined display order
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
}, (table) => [
  index("idx_credit_cards_user_display").on(table.userId, table.displayOrder),
  check("credit_cards_days_valid", sql`${table.statementDay} BETWEEN 1 AND 31 AND ${table.dueDay} BETWEEN 1 AND 31`),
  check("credit_cards_total_limit_nonneg", sql`${table.totalLimit} IS NULL OR ${table.totalLimit} >= 0`),
]);

export const creditCardsRelations = relations(creditCards, ({ one, many }) => ({
  user: one(users, {
    fields: [creditCards.userId],
    references: [users.id],
  }),
  statements: many(cardStatements),
}));

export const insertCreditCardSchema = createInsertSchema(creditCards).omit({
  id: true,
  userId: true,
  createdAt: true,
});

export type InsertCreditCard = z.infer<typeof insertCreditCardSchema>;
export type CreditCard = typeof creditCards.$inferSelect;

// Card Statements table (per month per card)
export const cardStatements = pgTable("card_statements", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  cardId: varchar("card_id").notNull().references(() => creditCards.id, { onDelete: 'cascade' }),
  year: integer("year").notNull(),
  month: integer("month").notNull(), // 1-12
  statementDate: date("statement_date").notNull(),
  dueDate: date("due_date").notNull(),
  totalDue: decimal("total_due", { precision: 12, scale: 2 }).notNull(),
  minimumDue: decimal("minimum_due", { precision: 12, scale: 2 }).notNull(),
  availableLimit: decimal("available_limit", { precision: 12, scale: 2 }).notNull(),
  status: varchar("status", { length: 20 }).notNull().default('pending'), // 'pending' | 'done'
  paidDate: date("paid_date"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
}, (table) => [
  // One statement per card per month; also serves lookups by card_id.
  uniqueIndex("uq_card_statements_card_year_month").on(table.cardId, table.year, table.month),
  index("idx_card_statements_due_date").on(table.dueDate),
  check("card_statements_status_valid", sql`${table.status} IN ('pending', 'done')`),
  check("card_statements_month_valid", sql`${table.month} BETWEEN 1 AND 12`),
  check("card_statements_amounts_nonneg", sql`${table.totalDue} >= 0 AND ${table.minimumDue} >= 0`),
]);

export const cardStatementsRelations = relations(cardStatements, ({ one, many }) => ({
  card: one(creditCards, {
    fields: [cardStatements.cardId],
    references: [creditCards.id],
  }),
  expenses: many(expenses),
}));

export const insertCardStatementSchema = createInsertSchema(cardStatements).omit({
  id: true,
  createdAt: true,
});

export type InsertCardStatement = z.infer<typeof insertCardStatementSchema>;
export type CardStatement = typeof cardStatements.$inferSelect;

// Loans table
export const loans = pgTable("loans", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: varchar("name", { length: 100 }).notNull(),
  loanType: varchar("loan_type", { length: 20 }).notNull().default('BANK'), // 'BANK' | 'PERSON'
  totalAmount: decimal("total_amount", { precision: 12, scale: 2 }), // null for older installment-only loans
  paidAmount: decimal("paid_amount", { precision: 12, scale: 2 }).notNull().default('0'),
  installmentAmount: decimal("installment_amount", { precision: 12, scale: 2 }), // null = paid in one go
  nextDueDate: date("next_due_date"),
  recurring: boolean("recurring").notNull().default(true),
  displayOrder: integer("display_order").notNull().default(0), // User-defined display order
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
}, (table) => [
  index("idx_loans_user_display").on(table.userId, table.displayOrder),
  check("loans_total_or_installment", sql`${table.totalAmount} IS NOT NULL OR ${table.installmentAmount} IS NOT NULL`),
  check("loans_type_valid", sql`${table.loanType} IN ('BANK', 'PERSON')`),
  check("loans_amounts_nonneg", sql`${table.paidAmount} >= 0 AND (${table.totalAmount} IS NULL OR ${table.totalAmount} >= 0) AND (${table.installmentAmount} IS NULL OR ${table.installmentAmount} >= 0)`),
]);

export const loansRelations = relations(loans, ({ one, many }) => ({
  user: one(users, {
    fields: [loans.userId],
    references: [users.id],
  }),
  expenses: many(expenses),
}));

export const insertLoanSchema = createInsertSchema(loans).omit({
  id: true,
  userId: true,
  createdAt: true,
});

export type InsertLoan = z.infer<typeof insertLoanSchema>;
export type Loan = typeof loans.$inferSelect;

// Money the user gave to someone and expects back ("To Receive")
export const receivables = pgTable("receivables", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: varchar("name", { length: 100 }).notNull(),
  totalAmount: decimal("total_amount", { precision: 12, scale: 2 }).notNull(),
  receivedAmount: decimal("received_amount", { precision: 12, scale: 2 }).notNull().default('0'),
  promisedDate: date("promised_date"), // when they said they'd pay back
  displayOrder: integer("display_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
}, (table) => [
  index("idx_receivables_user_display").on(table.userId, table.displayOrder),
  check("receivables_amounts_valid", sql`${table.totalAmount} >= 0 AND ${table.receivedAmount} >= 0 AND ${table.receivedAmount} <= ${table.totalAmount}`),
]);

export const receivablesRelations = relations(receivables, ({ one }) => ({
  user: one(users, { fields: [receivables.userId], references: [users.id] }),
}));

export type Receivable = typeof receivables.$inferSelect;
export type InsertReceivable = typeof receivables.$inferInsert;

// Monthly Budgets table
export const budgets = pgTable("budgets", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: 'cascade' }),
  year: integer("year").notNull(),
  month: integer("month").notNull(), // 1-12
  balanceUsed: decimal("balance_used", { precision: 12, scale: 2 }).default('0').notNull(), // Balance used from afterCardPayments
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
}, (table) => [
  // One budget per user per month; also serves lookups by user_id.
  uniqueIndex("uq_budgets_user_year_month").on(table.userId, table.year, table.month),
  check("budgets_month_valid", sql`${table.month} BETWEEN 1 AND 12`),
  check("budgets_balance_used_nonneg", sql`${table.balanceUsed} >= 0`),
]);

export const budgetsRelations = relations(budgets, ({ one, many }) => ({
  user: one(users, {
    fields: [budgets.userId],
    references: [users.id],
  }),
  incomes: many(incomes),
  expenses: many(expenses),
}));

export const insertBudgetSchema = createInsertSchema(budgets).omit({
  id: true,
  createdAt: true,
});

export type InsertBudget = z.infer<typeof insertBudgetSchema>;
export type Budget = typeof budgets.$inferSelect;

// Income items table
export const incomes = pgTable("incomes", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  budgetId: varchar("budget_id").notNull().references(() => budgets.id, { onDelete: 'cascade' }),
  source: varchar("source", { length: 200 }).notNull(),
  amount: decimal("amount", { precision: 12, scale: 2 }).notNull(),
  recurring: boolean("recurring").notNull().default(false),
  status: varchar("status", { length: 20 }).notNull().default('pending'), // 'pending' | 'done'
  paidDate: date("paid_date"),
  displayOrder: integer("display_order").notNull().default(0), // User-defined display order
  // Set on cash-out incomes: the card the money was drawn from (null for other incomes).
  cashOutCardId: varchar("cash_out_card_id").references(() => creditCards.id, { onDelete: 'set null' }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
}, (table) => [
  index("idx_incomes_budget_display").on(table.budgetId, table.displayOrder),
  index("idx_incomes_cash_out_card").on(table.cashOutCardId),
  check("incomes_status_valid", sql`${table.status} IN ('pending', 'done')`),
  check("incomes_amount_nonneg", sql`${table.amount} >= 0`),
]);

export const incomesRelations = relations(incomes, ({ one }) => ({
  budget: one(budgets, {
    fields: [incomes.budgetId],
    references: [budgets.id],
  }),
}));

export const insertIncomeSchema = createInsertSchema(incomes).omit({
  id: true,
  createdAt: true,
});

export type InsertIncome = z.infer<typeof insertIncomeSchema>;
export type Income = typeof incomes.$inferSelect;

// Expense items table
export const expenses = pgTable("expenses", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  budgetId: varchar("budget_id").notNull().references(() => budgets.id, { onDelete: 'cascade' }),
  label: varchar("label", { length: 200 }).notNull(),
  amount: decimal("amount", { precision: 12, scale: 2 }).notNull(),
  recurring: boolean("recurring").notNull().default(false),
  status: varchar("status", { length: 20 }).notNull().default('pending'), // 'pending' | 'done'
  paidDate: date("paid_date"),
  kind: varchar("kind", { length: 20 }).notNull().default('REGULAR'), // 'REGULAR' | 'CARD_BILL' | 'LOAN'
  linkedCardStatementId: varchar("linked_card_statement_id").references(() => cardStatements.id, { onDelete: 'set null' }),
  linkedLoanId: varchar("linked_loan_id").references(() => loans.id, { onDelete: 'set null' }),
  displayOrder: integer("display_order").notNull().default(0), // User-defined display order
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
}, (table) => [
  index("idx_expenses_budget_display").on(table.budgetId, table.displayOrder),
  index("idx_expenses_linked_statement").on(table.linkedCardStatementId),
  index("idx_expenses_linked_loan").on(table.linkedLoanId),
  check("expenses_status_valid", sql`${table.status} IN ('pending', 'done')`),
  check("expenses_kind_valid", sql`${table.kind} IN ('REGULAR', 'CARD_BILL', 'LOAN')`),
  check("expenses_amount_nonneg", sql`${table.amount} >= 0`),
]);

export const expensesRelations = relations(expenses, ({ one }) => ({
  budget: one(budgets, {
    fields: [expenses.budgetId],
    references: [budgets.id],
  }),
  cardStatement: one(cardStatements, {
    fields: [expenses.linkedCardStatementId],
    references: [cardStatements.id],
  }),
  loan: one(loans, {
    fields: [expenses.linkedLoanId],
    references: [loans.id],
  }),
}));

export const insertExpenseSchema = createInsertSchema(expenses).omit({
  id: true,
  createdAt: true,
});

export type InsertExpense = z.infer<typeof insertExpenseSchema>;
export type Expense = typeof expenses.$inferSelect;
