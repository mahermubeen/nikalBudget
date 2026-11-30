import {
  users,
  creditCards,
  cardStatements,
  loans,
  receivables,
  budgets,
  incomes,
  expenses,
  type User,
  type UpsertUser,
  type CreditCard,
  type InsertCreditCard,
  type CardStatement,
  type InsertCardStatement,
  type Loan,
  type InsertLoan,
  type Receivable,
  type InsertReceivable,
  type Budget,
  type Income,
  type InsertIncome,
  type Expense,
  type InsertExpense,
} from "@shared/schema";
import { db as defaultDb } from "./db";
import { utcDate } from "./dates";
import { eq, and, asc, sql, inArray, gte, lte, type SQL } from "drizzle-orm";

// Every method that touches user data takes `userId` and filters on it in SQL,
// so a guessed or leaked id from another account matches nothing.
// Mutations return true when a row owned by the user was changed.
//
// Money changes are applied in SQL (`col = col + $delta`), not read-modify-write
// in JS: concurrent requests cannot lose an update, and `numeric` keeps exact cents.

type Db = typeof defaultDb;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
/** A database handle: the pool, or one open transaction. */
export type Executor = Db | Tx;

type OrderItem = { id: string; displayOrder: number };
/** A signed decimal string such as "150.00" or "-20.50". */
export type Money = string;

const changed = (rows: unknown[]) => rows.length > 0;

/** Next display_order for a new row in `table` scoped by `column = value` (one round trip, inside the INSERT). */
const nextOrder = (table: string, column: string, value: string) =>
  sql<number>`(SELECT COALESCE(MAX(display_order), -1) + 1 FROM ${sql.identifier(table)} WHERE ${sql.identifier(column)} = ${value})`;

export class DatabaseStorage {
  constructor(private readonly db: Executor = defaultDb) {}

  /** Runs `fn` with a storage bound to one transaction: every write commits or none does. */
  transaction<T>(fn: (tx: DatabaseStorage) => Promise<T>): Promise<T> {
    return (this.db as Db).transaction((tx) => fn(new DatabaseStorage(tx)));
  }

  private ownedBudgetIds(userId: string) {
    return this.db.select({ id: budgets.id }).from(budgets).where(eq(budgets.userId, userId));
  }
  private ownedCardIds(userId: string) {
    return this.db.select({ id: creditCards.id }).from(creditCards).where(eq(creditCards.userId, userId));
  }

  // ---------------------------------------------------------------- users
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await this.db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async upsertUser(userData: UpsertUser): Promise<User> {
    const [user] = await this.db
      .insert(users)
      .values(userData)
      .onConflictDoUpdate({ target: users.id, set: { ...userData, updatedAt: new Date() } })
      .returning();
    return user;
  }

  async updateUserCurrency(id: string, currencyCode: string): Promise<void> {
    await this.db.update(users).set({ currencyCode, updatedAt: new Date() }).where(eq(users.id, id));
  }

  async updateUserProfile(
    id: string,
    data: { firstName: string; lastName: string; phoneNumber: string | null },
  ): Promise<void> {
    await this.db
      .update(users)
      .set({ firstName: data.firstName, lastName: data.lastName, phoneNumber: data.phoneNumber, updatedAt: new Date() })
      .where(eq(users.id, id));
  }

  // ---------------------------------------------------------------- credit cards
  async getCreditCards(userId: string): Promise<CreditCard[]> {
    return this.db
      .select()
      .from(creditCards)
      .where(eq(creditCards.userId, userId))
      .orderBy(asc(creditCards.displayOrder), asc(creditCards.createdAt));
  }

  async getCardById(userId: string, cardId: string): Promise<CreditCard | undefined> {
    const [card] = await this.db
      .select()
      .from(creditCards)
      .where(and(eq(creditCards.id, cardId), eq(creditCards.userId, userId)));
    return card;
  }

  async createCreditCard(userId: string, card: InsertCreditCard): Promise<CreditCard> {
    const [newCard] = await this.db
      .insert(creditCards)
      .values({ ...card, userId, displayOrder: nextOrder("credit_cards", "user_id", userId) })
      .returning();
    return newCard;
  }

  async updateCreditCard(userId: string, id: string, card: Partial<InsertCreditCard>): Promise<boolean> {
    const rows = await this.db
      .update(creditCards)
      .set({ ...card })
      .where(and(eq(creditCards.id, id), eq(creditCards.userId, userId)))
      .returning({ id: creditCards.id });
    return changed(rows);
  }

  /** available_limit += delta (a missing limit counts as 0). */
  async adjustCardLimit(userId: string, id: string, delta: Money): Promise<boolean> {
    const rows = await this.db
      .update(creditCards)
      .set({ availableLimit: sql`COALESCE(${creditCards.availableLimit}, 0) + ${delta}::numeric` })
      .where(and(eq(creditCards.id, id), eq(creditCards.userId, userId)))
      .returning({ id: creditCards.id });
    return changed(rows);
  }

  /** available_limit += delta for several cards in one UPDATE (F-017). Ids from other users match nothing. */
  async adjustCardLimits(userId: string, deltas: Map<string, Money>): Promise<void> {
    if (deltas.size === 0) return;
    const values = Array.from(deltas).map(([id, delta]) => sql`(${id}, ${delta}::numeric)`);
    await this.db.execute(sql`
      UPDATE credit_cards AS c
      SET available_limit = COALESCE(c.available_limit, 0) + v.delta
      FROM (VALUES ${sql.join(values, sql.raw(", "))}) AS v(id, delta)
      WHERE c.id = v.id AND c.user_id = ${userId}
    `);
  }

  async deleteCreditCard(userId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(creditCards)
      .where(and(eq(creditCards.id, id), eq(creditCards.userId, userId)))
      .returning({ id: creditCards.id });
    return changed(rows);
  }

  // ---------------------------------------------------------------- card statements
  /** The user's statements whose due date falls in the given month, filtered in SQL. */
  async getCardStatementsDueInMonth(userId: string, year: number, month: number) {
    const mm = String(month).padStart(2, "0");
    const lastDay = String(new Date(year, month, 0).getDate()).padStart(2, "0");
    return this.db
      .select({
        id: cardStatements.id,
        cardId: cardStatements.cardId,
        cardNickname: creditCards.nickname,
        year: cardStatements.year,
        month: cardStatements.month,
        statementDate: cardStatements.statementDate,
        dueDate: cardStatements.dueDate,
        totalDue: cardStatements.totalDue,
        minimumDue: cardStatements.minimumDue,
        availableLimit: cardStatements.availableLimit,
        status: cardStatements.status,
        paidDate: cardStatements.paidDate,
      })
      .from(cardStatements)
      .innerJoin(creditCards, eq(cardStatements.cardId, creditCards.id))
      .where(
        and(
          eq(creditCards.userId, userId),
          gte(cardStatements.dueDate, `${year}-${mm}-01`),
          lte(cardStatements.dueDate, `${year}-${mm}-${lastDay}`),
        ),
      );
  }

  async getAllCardStatements(userId: string, cardId: string): Promise<CardStatement[]> {
    return this.db
      .select()
      .from(cardStatements)
      .where(and(eq(cardStatements.cardId, cardId), inArray(cardStatements.cardId, this.ownedCardIds(userId))));
  }

  async getCardStatementById(userId: string, id: string): Promise<CardStatement | undefined> {
    const [statement] = await this.db
      .select()
      .from(cardStatements)
      .where(and(eq(cardStatements.id, id), inArray(cardStatements.cardId, this.ownedCardIds(userId))));
    return statement;
  }

  /**
   * Inserts statements in one query, skipping any (card, year, month) that already
   * exists. Returns only the rows it created.
   * The caller must have loaded every `cardId` through a userId-scoped lookup.
   */
  async createCardStatements(rows: InsertCardStatement[]): Promise<CardStatement[]> {
    if (rows.length === 0) return [];
    return this.db.insert(cardStatements).values(rows).onConflictDoNothing().returning();
  }

  async updateCardStatement(userId: string, id: string, statement: Partial<InsertCardStatement>): Promise<boolean> {
    const rows = await this.db
      .update(cardStatements)
      .set(statement)
      .where(and(eq(cardStatements.id, id), inArray(cardStatements.cardId, this.ownedCardIds(userId))))
      .returning({ id: cardStatements.id });
    return changed(rows);
  }

  /** Moves several statements to new dates in one UPDATE (F-017); only the user's cards. */
  async updateStatementDates(userId: string, rows: { id: string; statementDate: string; dueDate: string }[]): Promise<void> {
    if (rows.length === 0) return;
    const values = rows.map((r) => sql`(${r.id}, ${r.statementDate}::date, ${r.dueDate}::date)`);
    await this.db.execute(sql`
      UPDATE card_statements AS cs
      SET statement_date = v.statement_date, due_date = v.due_date
      FROM (VALUES ${sql.join(values, sql.raw(", "))}) AS v(id, statement_date, due_date)
      WHERE cs.id = v.id AND cs.card_id IN (SELECT id FROM credit_cards WHERE user_id = ${userId})
    `);
  }

  /** total_due = max(0, total_due + delta), optionally also setting status/paid date. */
  async adjustStatementTotalDue(
    userId: string,
    id: string,
    delta: Money,
    extra: Pick<Partial<InsertCardStatement>, "status" | "paidDate"> = {},
  ): Promise<boolean> {
    const rows = await this.db
      .update(cardStatements)
      .set({ ...extra, totalDue: sql`GREATEST(0, ${cardStatements.totalDue} + ${delta}::numeric)` })
      .where(and(eq(cardStatements.id, id), inArray(cardStatements.cardId, this.ownedCardIds(userId))))
      .returning({ id: cardStatements.id });
    return changed(rows);
  }

  // ---------------------------------------------------------------- loans
  async getLoans(userId: string): Promise<Loan[]> {
    return this.db
      .select()
      .from(loans)
      .where(eq(loans.userId, userId))
      .orderBy(asc(loans.displayOrder), asc(loans.createdAt));
  }

  async getLoanById(userId: string, id: string): Promise<Loan | undefined> {
    const [loan] = await this.db.select().from(loans).where(and(eq(loans.id, id), eq(loans.userId, userId)));
    return loan;
  }

  async createLoan(userId: string, loan: InsertLoan): Promise<Loan> {
    const [newLoan] = await this.db
      .insert(loans)
      .values({ ...loan, userId, displayOrder: nextOrder("loans", "user_id", userId) })
      .returning();
    return newLoan;
  }

  async updateLoan(userId: string, id: string, loan: Partial<InsertLoan>): Promise<boolean> {
    const rows = await this.db
      .update(loans)
      .set({ ...loan })
      .where(and(eq(loans.id, id), eq(loans.userId, userId)))
      .returning({ id: loans.id });
    return changed(rows);
  }

  async deleteLoan(userId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(loans)
      .where(and(eq(loans.id, id), eq(loans.userId, userId)))
      .returning({ id: loans.id });
    return changed(rows);
  }

  /** paid_amount += delta (a payment made through a loan expense, or its reversal), never below 0. */
  async adjustLoanPaid(userId: string, id: string, delta: Money): Promise<boolean> {
    const rows = await this.db
      .update(loans)
      .set({ paidAmount: sql`GREATEST(0, ${loans.paidAmount} + ${delta}::numeric)` })
      .where(and(eq(loans.id, id), eq(loans.userId, userId)))
      .returning({ id: loans.id });
    return changed(rows);
  }

  // ---------------------------------------------------------------- receivables ("To Receive")
  async getReceivables(userId: string): Promise<Receivable[]> {
    return this.db
      .select()
      .from(receivables)
      .where(eq(receivables.userId, userId))
      .orderBy(asc(receivables.displayOrder), asc(receivables.createdAt));
  }

  async getReceivableById(userId: string, id: string): Promise<Receivable | undefined> {
    const [row] = await this.db
      .select()
      .from(receivables)
      .where(and(eq(receivables.id, id), eq(receivables.userId, userId)));
    return row;
  }

  async createReceivable(userId: string, data: Omit<InsertReceivable, "userId">): Promise<Receivable> {
    const [row] = await this.db
      .insert(receivables)
      .values({ ...data, userId, displayOrder: nextOrder("receivables", "user_id", userId) })
      .returning();
    return row;
  }

  async updateReceivable(userId: string, id: string, data: Partial<Omit<InsertReceivable, "userId">>): Promise<boolean> {
    const rows = await this.db
      .update(receivables)
      .set(data)
      .where(and(eq(receivables.id, id), eq(receivables.userId, userId)))
      .returning({ id: receivables.id });
    return changed(rows);
  }

  /** received_amount += delta, only while it stays within the total. Returns the updated row, or undefined. */
  async addToReceived(userId: string, id: string, delta: Money): Promise<Receivable | undefined> {
    const [row] = await this.db
      .update(receivables)
      .set({ receivedAmount: sql`${receivables.receivedAmount} + ${delta}::numeric` })
      .where(
        and(
          eq(receivables.id, id),
          eq(receivables.userId, userId),
          sql`${receivables.receivedAmount} + ${delta}::numeric <= ${receivables.totalAmount}`,
        ),
      )
      .returning();
    return row;
  }

  async deleteReceivable(userId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(receivables)
      .where(and(eq(receivables.id, id), eq(receivables.userId, userId)))
      .returning({ id: receivables.id });
    return changed(rows);
  }

  // ---------------------------------------------------------------- budgets
  async getBudget(userId: string, year: number, month: number): Promise<Budget | undefined> {
    const [budget] = await this.db
      .select()
      .from(budgets)
      .where(and(eq(budgets.userId, userId), eq(budgets.year, year), eq(budgets.month, month)));
    return budget;
  }

  async getBudgetById(userId: string, id: string): Promise<Budget | undefined> {
    const [budget] = await this.db.select().from(budgets).where(and(eq(budgets.id, id), eq(budgets.userId, userId)));
    return budget;
  }

  /** The month's budget with incomes and expenses (and their linked statement/loan) in one query. */
  async getBudgetWithRelations(userId: string, year: number, month: number) {
    return this.db.query.budgets.findFirst({
      where: and(eq(budgets.userId, userId), eq(budgets.year, year), eq(budgets.month, month)),
      with: {
        incomes: { orderBy: [asc(incomes.displayOrder), asc(incomes.createdAt)] },
        expenses: {
          orderBy: [asc(expenses.displayOrder), asc(expenses.createdAt)],
          with: { cardStatement: true, loan: true },
        },
      },
    });
  }

  /** Creates the month's budget; returns undefined if it already exists. */
  async createBudgetIfMissing(userId: string, year: number, month: number): Promise<Budget | undefined> {
    const [created] = await this.db
      .insert(budgets)
      .values({ userId, year, month })
      .onConflictDoNothing({ target: [budgets.userId, budgets.year, budgets.month] })
      .returning();
    return created;
  }

  /** Race-free: concurrent callers all get the same single row. */
  async getOrCreateBudget(userId: string, year: number, month: number): Promise<Budget> {
    return (await this.createBudgetIfMissing(userId, year, month)) ?? (await this.getBudget(userId, year, month))!;
  }

  async setBudgetBalanceUsed(userId: string, budgetId: string, balanceUsed: Money): Promise<void> {
    await this.db
      .update(budgets)
      .set({ balanceUsed })
      .where(and(eq(budgets.id, budgetId), eq(budgets.userId, userId)));
  }

  async addToBudgetBalanceUsed(userId: string, budgetId: string, delta: Money): Promise<void> {
    await this.db
      .update(budgets)
      .set({ balanceUsed: sql`${budgets.balanceUsed} + ${delta}::numeric` })
      .where(and(eq(budgets.id, budgetId), eq(budgets.userId, userId)));
  }

  // ---------------------------------------------------------------- incomes
  async getIncomes(userId: string, budgetId: string): Promise<Income[]> {
    return this.db
      .select()
      .from(incomes)
      .where(and(eq(incomes.budgetId, budgetId), inArray(incomes.budgetId, this.ownedBudgetIds(userId))))
      .orderBy(asc(incomes.displayOrder), asc(incomes.createdAt));
  }

  async getIncomeById(userId: string, id: string): Promise<Income | undefined> {
    const [income] = await this.db
      .select()
      .from(incomes)
      .where(and(eq(incomes.id, id), inArray(incomes.budgetId, this.ownedBudgetIds(userId))));
    return income;
  }

  /** The caller must have loaded `income.budgetId` through a userId-scoped budget lookup. */
  async createIncome(income: InsertIncome): Promise<Income> {
    const [newIncome] = await this.db
      .insert(incomes)
      .values({ ...income, displayOrder: nextOrder("incomes", "budget_id", income.budgetId) })
      .returning();
    return newIncome;
  }

  async updateIncomeStatus(userId: string, id: string, status: string, paidDate?: string): Promise<boolean> {
    const rows = await this.db
      .update(incomes)
      .set({ status, paidDate: status === "done" ? paidDate || today() : null })
      .where(and(eq(incomes.id, id), inArray(incomes.budgetId, this.ownedBudgetIds(userId))))
      .returning({ id: incomes.id });
    return changed(rows);
  }

  async updateIncome(userId: string, id: string, income: Partial<InsertIncome>): Promise<boolean> {
    const rows = await this.db
      .update(incomes)
      .set(income)
      .where(and(eq(incomes.id, id), inArray(incomes.budgetId, this.ownedBudgetIds(userId))))
      .returning({ id: incomes.id });
    return changed(rows);
  }

  /** amount += delta for several incomes in one UPDATE (F-017); only the user's incomes. */
  async addToIncomeAmounts(userId: string, deltas: Map<string, Money>): Promise<void> {
    if (deltas.size === 0) return;
    const values = Array.from(deltas).map(([id, delta]) => sql`(${id}, ${delta}::numeric)`);
    await this.db.execute(sql`
      UPDATE incomes AS i
      SET amount = i.amount + v.delta
      FROM (VALUES ${sql.join(values, sql.raw(", "))}) AS v(id, delta)
      WHERE i.id = v.id AND i.budget_id IN (SELECT id FROM budgets WHERE user_id = ${userId})
    `);
  }

  /** Inserts several incomes into one (already owner-checked) budget, appended in order, in one INSERT. */
  async appendIncomes(budgetId: string, rows: Omit<InsertIncome, "budgetId">[]): Promise<void> {
    if (rows.length === 0) return;
    await this.db
      .insert(incomes)
      .values(rows.map((row, i) => ({ ...row, budgetId, displayOrder: sql`${nextOrder("incomes", "budget_id", budgetId)} + ${i}` })));
  }

  /** Deletes several of the user's incomes in one statement (F-017). */
  async deleteIncomes(userId: string, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.db
      .delete(incomes)
      .where(and(inArray(incomes.id, ids), inArray(incomes.budgetId, this.ownedBudgetIds(userId))));
  }

  async deleteIncome(userId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(incomes)
      .where(and(eq(incomes.id, id), inArray(incomes.budgetId, this.ownedBudgetIds(userId))))
      .returning({ id: incomes.id });
    return changed(rows);
  }

  // ---------------------------------------------------------------- expenses
  async getExpenses(userId: string, budgetId: string): Promise<Expense[]> {
    return this.db
      .select()
      .from(expenses)
      .where(and(eq(expenses.budgetId, budgetId), inArray(expenses.budgetId, this.ownedBudgetIds(userId))))
      .orderBy(asc(expenses.displayOrder), asc(expenses.createdAt));
  }

  async getExpenseById(userId: string, id: string): Promise<Expense | undefined> {
    const [expense] = await this.db
      .select()
      .from(expenses)
      .where(and(eq(expenses.id, id), inArray(expenses.budgetId, this.ownedBudgetIds(userId))));
    return expense;
  }

  /** Number of card-bill expenses linked to a statement, other than `exceptId`. */
  async countOtherBillsOnStatement(userId: string, statementId: string, exceptId: string): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(expenses)
      .where(
        and(
          eq(expenses.linkedCardStatementId, statementId),
          eq(expenses.kind, "CARD_BILL"),
          sql`${expenses.id} <> ${exceptId}`,
          inArray(expenses.budgetId, this.ownedBudgetIds(userId)),
        ),
      );
    return row?.n ?? 0;
  }

  /** The caller must have verified budgetId, linkedCardStatementId and linkedLoanId belong to the user. */
  async createExpense(expense: InsertExpense): Promise<Expense> {
    const [newExpense] = await this.db
      .insert(expenses)
      .values({ ...expense, displayOrder: nextOrder("expenses", "budget_id", expense.budgetId) })
      .returning();
    return newExpense;
  }

  async updateExpenseStatus(userId: string, id: string, status: string, paidDate?: string): Promise<boolean> {
    const rows = await this.db
      .update(expenses)
      .set({ status, paidDate: status === "done" ? paidDate || today() : null })
      .where(and(eq(expenses.id, id), inArray(expenses.budgetId, this.ownedBudgetIds(userId))))
      .returning({ id: expenses.id });
    return changed(rows);
  }

  async updateExpense(userId: string, id: string, expense: Partial<InsertExpense>): Promise<boolean> {
    const rows = await this.db
      .update(expenses)
      .set(expense)
      .where(and(eq(expenses.id, id), inArray(expenses.budgetId, this.ownedBudgetIds(userId))))
      .returning({ id: expenses.id });
    return changed(rows);
  }

  async deleteExpense(userId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(expenses)
      .where(and(eq(expenses.id, id), inArray(expenses.budgetId, this.ownedBudgetIds(userId))))
      .returning({ id: expenses.id });
    return changed(rows);
  }

  // ---------------------------------------------------------------- recurring
  /** Recurring incomes of the user's budget for a month (one query, owner-scoped). */
  async getRecurringIncomes(userId: string, year: number, month: number): Promise<Income[]> {
    return this.db
      .select()
      .from(incomes)
      .where(and(inArray(incomes.budgetId, this.monthBudgetId(userId, year, month)), eq(incomes.recurring, true)))
      .orderBy(asc(incomes.displayOrder), asc(incomes.createdAt));
  }

  /** Recurring REGULAR and LOAN expenses of the user's budget for a month. */
  async getRecurringExpenses(userId: string, year: number, month: number): Promise<Expense[]> {
    return this.db
      .select()
      .from(expenses)
      .where(
        and(
          inArray(expenses.budgetId, this.monthBudgetId(userId, year, month)),
          eq(expenses.recurring, true),
          inArray(expenses.kind, ["REGULAR", "LOAN"]),
        ),
      )
      .orderBy(asc(expenses.displayOrder), asc(expenses.createdAt));
  }

  private monthBudgetId(userId: string, year: number, month: number) {
    return this.db
      .select({ id: budgets.id })
      .from(budgets)
      .where(and(eq(budgets.userId, userId), eq(budgets.year, year), eq(budgets.month, month)));
  }

  /** Bulk insert for a freshly created budget; display order follows the array. */
  async createIncomes(rows: InsertIncome[]): Promise<void> {
    if (rows.length === 0) return;
    await this.db.insert(incomes).values(rows.map((row, i) => ({ ...row, displayOrder: i })));
  }

  async createExpenses(rows: InsertExpense[]): Promise<void> {
    if (rows.length === 0) return;
    await this.db.insert(expenses).values(rows.map((row, i) => ({ ...row, displayOrder: i })));
  }

  /**
   * Adds a recurring income to every later month the user already has, unless that
   * month already has a recurring income with the same source. One INSERT ... SELECT.
   */
  async copyRecurringIncomeToFutureMonths(userId: string, year: number, month: number, income: Income): Promise<void> {
    await this.db.execute(sql`
      INSERT INTO incomes (budget_id, source, amount, recurring, status, display_order)
      SELECT b.id, ${income.source}, ${income.amount}::numeric, true, 'pending',
             COALESCE((SELECT MAX(i.display_order) FROM incomes i WHERE i.budget_id = b.id), -1) + 1
      FROM budgets b
      WHERE b.user_id = ${userId} AND (b.year, b.month) > (${year}::int, ${month}::int)
        AND NOT EXISTS (
          SELECT 1 FROM incomes i WHERE i.budget_id = b.id AND i.source = ${income.source} AND i.recurring
        )
    `);
  }

  /** Same as copyRecurringIncomeToFutureMonths, for a REGULAR expense (matched by label). */
  async copyRecurringExpenseToFutureMonths(userId: string, year: number, month: number, expense: Expense): Promise<void> {
    await this.db.execute(sql`
      INSERT INTO expenses (budget_id, label, amount, recurring, status, kind, display_order)
      SELECT b.id, ${expense.label}, ${expense.amount}::numeric, true, 'pending', 'REGULAR',
             COALESCE((SELECT MAX(e.display_order) FROM expenses e WHERE e.budget_id = b.id), -1) + 1
      FROM budgets b
      WHERE b.user_id = ${userId} AND (b.year, b.month) > (${year}::int, ${month}::int)
        AND NOT EXISTS (
          SELECT 1 FROM expenses e
          WHERE e.budget_id = b.id AND e.label = ${expense.label} AND e.recurring AND e.kind = 'REGULAR'
        )
    `);
  }

  // ---------------------------------------------------------------- reorder
  // One UPDATE per list; the owner filter means ids from other accounts are ignored.
  private async reorder(table: string, items: OrderItem[], ownerFilter: SQL): Promise<void> {
    if (items.length === 0) return;
    const cases = items.map((item) => sql`WHEN id = ${item.id} THEN ${item.displayOrder}`);
    const ids = items.map((item) => sql`${item.id}`);
    await this.db.execute(sql`
      UPDATE ${sql.identifier(table)}
      SET display_order = CASE ${sql.join(cases, sql.raw(" "))} ELSE display_order END
      WHERE id IN (${sql.join(ids, sql.raw(", "))}) AND ${ownerFilter}
    `);
  }

  updateCardsOrder(userId: string, items: OrderItem[]) {
    return this.reorder("credit_cards", items, sql`user_id = ${userId}`);
  }
  updateLoansOrder(userId: string, items: OrderItem[]) {
    return this.reorder("loans", items, sql`user_id = ${userId}`);
  }
  updateReceivablesOrder(userId: string, items: OrderItem[]) {
    return this.reorder("receivables", items, sql`user_id = ${userId}`);
  }
  updateIncomesOrder(userId: string, items: OrderItem[]) {
    return this.reorder("incomes", items, sql`budget_id IN (SELECT id FROM budgets WHERE user_id = ${userId})`);
  }
  updateExpensesOrder(userId: string, items: OrderItem[]) {
    return this.reorder("expenses", items, sql`budget_id IN (SELECT id FROM budgets WHERE user_id = ${userId})`);
  }
}

/** Server-side fallback for paid dates when the client sent none (UTC). */
export function today(): string {
  return utcDate();
}

export const storage = new DatabaseStorage();
