import {
  users,
  creditCards,
  cardStatements,
  loans,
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
  type Budget,
  type InsertBudget,
  type Income,
  type InsertIncome,
  type Expense,
  type InsertExpense,
} from "@shared/schema";
import { db } from "./db";
import { eq, and, asc, max, sql, or, inArray, type SQL } from "drizzle-orm";

// Every method that touches user data takes `userId` and filters on it in SQL,
// so a guessed or leaked id from another account matches nothing.
// Mutations return true when a row owned by the user was changed.

type OrderItem = { id: string; displayOrder: number };

const ownedBudgetIds = (userId: string) =>
  db.select({ id: budgets.id }).from(budgets).where(eq(budgets.userId, userId));
const ownedCardIds = (userId: string) =>
  db.select({ id: creditCards.id }).from(creditCards).where(eq(creditCards.userId, userId));

const changed = (rows: unknown[]) => rows.length > 0;

export class DatabaseStorage {
  // ---------------------------------------------------------------- users
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async upsertUser(userData: UpsertUser): Promise<User> {
    const [user] = await db
      .insert(users)
      .values(userData)
      .onConflictDoUpdate({ target: users.id, set: { ...userData, updatedAt: new Date() } })
      .returning();
    return user;
  }

  async updateUserCurrency(id: string, currencyCode: string): Promise<void> {
    await db.update(users).set({ currencyCode, updatedAt: new Date() }).where(eq(users.id, id));
  }

  async updateUserProfile(
    id: string,
    data: { firstName: string; lastName: string; phoneNumber: string | null },
  ): Promise<void> {
    await db
      .update(users)
      .set({ firstName: data.firstName, lastName: data.lastName, phoneNumber: data.phoneNumber, updatedAt: new Date() })
      .where(eq(users.id, id));
  }

  // ---------------------------------------------------------------- credit cards
  async getCreditCards(userId: string): Promise<CreditCard[]> {
    return db
      .select()
      .from(creditCards)
      .where(eq(creditCards.userId, userId))
      .orderBy(asc(creditCards.displayOrder), asc(creditCards.createdAt));
  }

  async getCardById(userId: string, cardId: string): Promise<CreditCard | undefined> {
    const [card] = await db
      .select()
      .from(creditCards)
      .where(and(eq(creditCards.id, cardId), eq(creditCards.userId, userId)));
    return card;
  }

  async createCreditCard(userId: string, card: InsertCreditCard): Promise<CreditCard> {
    const result = await db
      .select({ maxOrder: max(creditCards.displayOrder) })
      .from(creditCards)
      .where(eq(creditCards.userId, userId));
    const maxOrder = result[0]?.maxOrder ?? -1;
    const [newCard] = await db
      .insert(creditCards)
      .values({ ...card, userId, displayOrder: maxOrder + 1 })
      .returning();
    return newCard;
  }

  async updateCreditCard(userId: string, id: string, card: Partial<InsertCreditCard>): Promise<boolean> {
    const rows = await db
      .update(creditCards)
      .set({ ...card })
      .where(and(eq(creditCards.id, id), eq(creditCards.userId, userId)))
      .returning({ id: creditCards.id });
    return changed(rows);
  }

  async deleteCreditCard(userId: string, id: string): Promise<boolean> {
    const rows = await db
      .delete(creditCards)
      .where(and(eq(creditCards.id, id), eq(creditCards.userId, userId)))
      .returning({ id: creditCards.id });
    return changed(rows);
  }

  // ---------------------------------------------------------------- card statements
  async getCardStatementsDueInMonth(userId: string, year: number, month: number): Promise<any[]> {
    const allStatements = await db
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
      .where(eq(creditCards.userId, userId));

    const targetMonthStart = new Date(year, month - 1, 1);
    const targetMonthEnd = new Date(year, month, 0, 23, 59, 59, 999);
    return allStatements.filter((stmt) => {
      const dueDate = new Date(stmt.dueDate + "T00:00:00");
      return dueDate >= targetMonthStart && dueDate <= targetMonthEnd;
    });
  }

  async getAllCardStatements(userId: string, cardId: string): Promise<CardStatement[]> {
    return db
      .select()
      .from(cardStatements)
      .where(and(eq(cardStatements.cardId, cardId), inArray(cardStatements.cardId, ownedCardIds(userId))));
  }

  async getCardStatementById(userId: string, id: string): Promise<CardStatement | undefined> {
    const [statement] = await db
      .select()
      .from(cardStatements)
      .where(and(eq(cardStatements.id, id), inArray(cardStatements.cardId, ownedCardIds(userId))));
    return statement;
  }

  /** The caller must have loaded `statement.cardId` through getCardById(userId, ...). */
  async createCardStatement(statement: InsertCardStatement): Promise<CardStatement> {
    const [newStatement] = await db.insert(cardStatements).values(statement).returning();
    return newStatement;
  }

  async updateCardStatement(userId: string, id: string, statement: Partial<InsertCardStatement>): Promise<boolean> {
    const rows = await db
      .update(cardStatements)
      .set(statement)
      .where(and(eq(cardStatements.id, id), inArray(cardStatements.cardId, ownedCardIds(userId))))
      .returning({ id: cardStatements.id });
    return changed(rows);
  }

  // ---------------------------------------------------------------- loans
  async getLoans(userId: string): Promise<Loan[]> {
    return db
      .select()
      .from(loans)
      .where(eq(loans.userId, userId))
      .orderBy(asc(loans.displayOrder), asc(loans.createdAt));
  }

  async getLoanById(userId: string, id: string): Promise<Loan | undefined> {
    const [loan] = await db.select().from(loans).where(and(eq(loans.id, id), eq(loans.userId, userId)));
    return loan;
  }

  async createLoan(userId: string, loan: InsertLoan): Promise<Loan> {
    const result = await db
      .select({ maxOrder: max(loans.displayOrder) })
      .from(loans)
      .where(eq(loans.userId, userId));
    const maxOrder = result[0]?.maxOrder ?? -1;
    const [newLoan] = await db
      .insert(loans)
      .values({ ...loan, userId, displayOrder: maxOrder + 1 })
      .returning();
    return newLoan;
  }

  async updateLoan(userId: string, id: string, loan: Partial<InsertLoan>): Promise<boolean> {
    const rows = await db
      .update(loans)
      .set({ ...loan })
      .where(and(eq(loans.id, id), eq(loans.userId, userId)))
      .returning({ id: loans.id });
    return changed(rows);
  }

  async deleteLoan(userId: string, id: string): Promise<boolean> {
    const rows = await db
      .delete(loans)
      .where(and(eq(loans.id, id), eq(loans.userId, userId)))
      .returning({ id: loans.id });
    return changed(rows);
  }

  // ---------------------------------------------------------------- budgets
  async getBudget(userId: string, year: number, month: number): Promise<Budget | undefined> {
    const [budget] = await db
      .select()
      .from(budgets)
      .where(and(eq(budgets.userId, userId), eq(budgets.year, year), eq(budgets.month, month)));
    return budget;
  }

  async getBudgetById(userId: string, id: string): Promise<Budget | undefined> {
    const [budget] = await db.select().from(budgets).where(and(eq(budgets.id, id), eq(budgets.userId, userId)));
    return budget;
  }

  async getBudgetWithRelations(userId: string, year: number, month: number) {
    return db.query.budgets.findFirst({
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

  async createBudget(budget: InsertBudget): Promise<Budget> {
    const [newBudget] = await db.insert(budgets).values(budget).returning();
    return newBudget;
  }

  async getOrCreateBudget(userId: string, year: number, month: number): Promise<Budget> {
    return (await this.getBudget(userId, year, month)) ?? this.createBudget({ userId, year, month });
  }

  async updateBudgetBalanceUsed(userId: string, budgetId: string, balanceUsed: string): Promise<void> {
    await db
      .update(budgets)
      .set({ balanceUsed })
      .where(and(eq(budgets.id, budgetId), eq(budgets.userId, userId)));
  }

  // ---------------------------------------------------------------- incomes
  async getIncomes(userId: string, budgetId: string): Promise<Income[]> {
    return db
      .select()
      .from(incomes)
      .where(and(eq(incomes.budgetId, budgetId), inArray(incomes.budgetId, ownedBudgetIds(userId))))
      .orderBy(asc(incomes.displayOrder), asc(incomes.createdAt));
  }

  async getIncomeById(userId: string, id: string): Promise<Income | undefined> {
    const [income] = await db
      .select()
      .from(incomes)
      .where(and(eq(incomes.id, id), inArray(incomes.budgetId, ownedBudgetIds(userId))));
    return income;
  }

  /** The caller must have loaded `income.budgetId` through a userId-scoped budget lookup. */
  async createIncome(income: InsertIncome): Promise<Income> {
    const result = await db
      .select({ maxOrder: max(incomes.displayOrder) })
      .from(incomes)
      .where(eq(incomes.budgetId, income.budgetId));
    const maxOrder = result[0]?.maxOrder ?? -1;
    const [newIncome] = await db
      .insert(incomes)
      .values({ ...income, displayOrder: maxOrder + 1 })
      .returning();
    return newIncome;
  }

  async updateIncomeStatus(userId: string, id: string, status: string, paidDate?: string): Promise<boolean> {
    const rows = await db
      .update(incomes)
      .set({ status, paidDate: status === "done" ? paidDate || today() : null })
      .where(and(eq(incomes.id, id), inArray(incomes.budgetId, ownedBudgetIds(userId))))
      .returning({ id: incomes.id });
    return changed(rows);
  }

  async updateIncome(userId: string, id: string, income: Partial<InsertIncome>): Promise<boolean> {
    const rows = await db
      .update(incomes)
      .set(income)
      .where(and(eq(incomes.id, id), inArray(incomes.budgetId, ownedBudgetIds(userId))))
      .returning({ id: incomes.id });
    return changed(rows);
  }

  async deleteIncome(userId: string, id: string): Promise<boolean> {
    const rows = await db
      .delete(incomes)
      .where(and(eq(incomes.id, id), inArray(incomes.budgetId, ownedBudgetIds(userId))))
      .returning({ id: incomes.id });
    return changed(rows);
  }

  // ---------------------------------------------------------------- expenses
  async getExpenses(userId: string, budgetId: string): Promise<Expense[]> {
    return db
      .select()
      .from(expenses)
      .where(and(eq(expenses.budgetId, budgetId), inArray(expenses.budgetId, ownedBudgetIds(userId))))
      .orderBy(asc(expenses.displayOrder), asc(expenses.createdAt));
  }

  async getExpenseById(userId: string, id: string): Promise<Expense | undefined> {
    const [expense] = await db
      .select()
      .from(expenses)
      .where(and(eq(expenses.id, id), inArray(expenses.budgetId, ownedBudgetIds(userId))));
    return expense;
  }

  /** The caller must have verified budgetId, linkedCardStatementId and linkedLoanId belong to the user. */
  async createExpense(expense: InsertExpense): Promise<Expense> {
    const result = await db
      .select({ maxOrder: max(expenses.displayOrder) })
      .from(expenses)
      .where(eq(expenses.budgetId, expense.budgetId));
    const maxOrder = result[0]?.maxOrder ?? -1;
    const [newExpense] = await db
      .insert(expenses)
      .values({ ...expense, displayOrder: maxOrder + 1 })
      .returning();
    return newExpense;
  }

  async updateExpenseStatus(userId: string, id: string, status: string, paidDate?: string): Promise<boolean> {
    const rows = await db
      .update(expenses)
      .set({ status, paidDate: status === "done" ? paidDate || today() : null })
      .where(and(eq(expenses.id, id), inArray(expenses.budgetId, ownedBudgetIds(userId))))
      .returning({ id: expenses.id });
    return changed(rows);
  }

  async updateExpense(userId: string, id: string, expense: Partial<InsertExpense>): Promise<boolean> {
    const rows = await db
      .update(expenses)
      .set(expense)
      .where(and(eq(expenses.id, id), inArray(expenses.budgetId, ownedBudgetIds(userId))))
      .returning({ id: expenses.id });
    return changed(rows);
  }

  async deleteExpense(userId: string, id: string): Promise<boolean> {
    const rows = await db
      .delete(expenses)
      .where(and(eq(expenses.id, id), inArray(expenses.budgetId, ownedBudgetIds(userId))))
      .returning({ id: expenses.id });
    return changed(rows);
  }

  // ---------------------------------------------------------------- recurring
  async getRecurringIncomes(userId: string, year: number, month: number): Promise<Income[]> {
    const budget = await this.getBudget(userId, year, month);
    if (!budget) return [];
    return db
      .select()
      .from(incomes)
      .where(and(eq(incomes.budgetId, budget.id), eq(incomes.recurring, true)));
  }

  async getRecurringExpenses(userId: string, year: number, month: number): Promise<Expense[]> {
    const budget = await this.getBudget(userId, year, month);
    if (!budget) return [];
    return db
      .select()
      .from(expenses)
      .where(
        and(
          eq(expenses.budgetId, budget.id),
          eq(expenses.recurring, true),
          or(eq(expenses.kind, "REGULAR"), eq(expenses.kind, "LOAN")),
        ),
      );
  }

  private async futureBudgets(userId: string, year: number, month: number): Promise<Budget[]> {
    const all = await db
      .select()
      .from(budgets)
      .where(eq(budgets.userId, userId))
      .orderBy(asc(budgets.year), asc(budgets.month));
    return all.filter((b) => b.year > year || (b.year === year && b.month > month));
  }

  async copyRecurringIncomeToFutureMonths(userId: string, year: number, month: number, income: Income): Promise<void> {
    for (const futureBudget of await this.futureBudgets(userId, year, month)) {
      const existing = await db
        .select({ id: incomes.id })
        .from(incomes)
        .where(
          and(eq(incomes.budgetId, futureBudget.id), eq(incomes.source, income.source), eq(incomes.recurring, true)),
        );
      if (existing.length === 0) {
        await this.createIncome({
          budgetId: futureBudget.id,
          source: income.source,
          amount: income.amount,
          recurring: true,
          status: "pending",
          paidDate: null,
        });
      }
    }
  }

  async copyRecurringExpenseToFutureMonths(userId: string, year: number, month: number, expense: Expense): Promise<void> {
    for (const futureBudget of await this.futureBudgets(userId, year, month)) {
      const existing = await db
        .select({ id: expenses.id })
        .from(expenses)
        .where(
          and(
            eq(expenses.budgetId, futureBudget.id),
            eq(expenses.label, expense.label),
            eq(expenses.recurring, true),
            eq(expenses.kind, "REGULAR"),
          ),
        );
      if (existing.length === 0) {
        await this.createExpense({
          budgetId: futureBudget.id,
          label: expense.label,
          amount: expense.amount,
          recurring: true,
          status: "pending",
          paidDate: null,
          kind: "REGULAR",
          linkedCardStatementId: null,
          linkedLoanId: null,
        });
      }
    }
  }

  // ---------------------------------------------------------------- reorder
  // One UPDATE per list; the owner filter means ids from other accounts are ignored.
  private async reorder(table: string, items: OrderItem[], ownerFilter: SQL): Promise<void> {
    if (items.length === 0) return;
    const cases = items.map((item) => sql`WHEN id = ${item.id} THEN ${item.displayOrder}`);
    const ids = items.map((item) => sql`${item.id}`);
    await db.execute(sql`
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
  updateIncomesOrder(userId: string, items: OrderItem[]) {
    return this.reorder("incomes", items, sql`budget_id IN (SELECT id FROM budgets WHERE user_id = ${userId})`);
  }
  updateExpensesOrder(userId: string, items: OrderItem[]) {
    return this.reorder("expenses", items, sql`budget_id IN (SELECT id FROM budgets WHERE user_id = ${userId})`);
  }
}

function today(): string {
  return new Date().toISOString().split("T")[0];
}

export const storage = new DatabaseStorage();
