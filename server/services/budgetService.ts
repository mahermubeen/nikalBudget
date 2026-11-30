// Business rules for budgets, card bills and cash-outs.
//
// Routes validate input and call one method here. Every method that writes more
// than one row runs inside a single transaction, so card limits, statement
// totals and item statuses always change together or not at all.
import type { CardStatement, CreditCard, Expense, Income, InsertCreditCard, Receivable } from "@shared/schema";
import { DatabaseStorage, storage as defaultStorage, today, type Money } from "../storage";
import { computeTotals, sumAmounts } from "../budgetMath";
import { nextMonthOf, prevMonthOf, statementDatesFor, type YearMonth } from "../dates";

/** An expected failure the client can act on: becomes a 4xx with this message. */
export class ServiceError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

const notFound = (what: string) => new ServiceError(404, `${what} not found`);

const CASH_OUT_PREFIX = /^Cash-out [–-] (.*)/;
const cashOutSource = (nickname: string) => `Cash-out – ${nickname}`;
/** The card nickname a cash-out income was drawn from, or null for other incomes. */
const looksLikeCashOut = (source: string) => CASH_OUT_PREFIX.test(source);

const negate = (amount: Money): Money => (amount.startsWith("-") ? amount.slice(1) : `-${amount}`);
/** Exact sum of 2-decimal amounts, via integer cents. */
const toCents = (amount: number) => Math.round(amount * 100);
const fromCents = (cents: number): Money => (cents / 100).toFixed(2);
/** For messages people read: no trailing zeros ("75.50" -> "75.5", "100.00" -> "100"). */
const plain = (cents: number) => String(cents / 100);

const emptyStatement = (cardId: string, card: CreditCard, ym: YearMonth) => ({
  cardId,
  year: ym.year,
  month: ym.month,
  ...statementDatesFor(card, ym),
  totalDue: "0",
  minimumDue: "0",
  availableLimit: "0",
  status: "pending",
  paidDate: null,
});

const newestFirst = (statements: CardStatement[]) => statements.sort((a, b) => b.year - a.year || b.month - a.month);

export class BudgetService {
  constructor(private readonly storage: DatabaseStorage = defaultStorage) {}

  // ---------------------------------------------------------------- reads
  /** The month view. Never writes: a month without a budget comes back with `exists: false`. */
  async getMonth(userId: string, year: number, month: number) {
    const [budgetData, cardStatements] = await Promise.all([
      this.storage.getBudgetWithRelations(userId, year, month),
      this.storage.getCardStatementsDueInMonth(userId, year, month),
    ]);
    const incomes = budgetData?.incomes ?? [];
    const expenses = budgetData?.expenses ?? [];
    const { incomes: _i, expenses: _e, ...budget } = budgetData ?? { incomes: [], expenses: [] };

    // Due date for card bills comes from the linked statement, for loans from the loan.
    const enrichedExpenses = expenses.map(({ cardStatement, loan, ...expense }) => ({
      ...expense,
      dueDate:
        expense.kind === "CARD_BILL" ? (cardStatement?.dueDate ?? null) : expense.kind === "LOAN" ? (loan?.nextDueDate ?? null) : null,
    }));

    return {
      exists: Boolean(budgetData),
      budget: budgetData ? budget : null,
      incomes,
      expenses: enrichedExpenses,
      cardStatements,
      totals: computeTotals(incomes, expenses, { balanceUsed: budgetData?.balanceUsed ?? 0 }),
    };
  }

  /**
   * Everything the dashboard shows for a month, in one response (audit finding F-012):
   * the month view plus cards, loans, receivables and whether next month exists.
   * The reads run in parallel next to the database.
   */
  async getDashboard(userId: string, year: number, month: number) {
    const next = nextMonthOf({ year, month });
    const [monthView, cards, loans, receivables, nextBudget] = await Promise.all([
      this.getMonth(userId, year, month),
      this.storage.getCreditCards(userId),
      this.storage.getLoans(userId),
      this.storage.getReceivables(userId),
      this.storage.getBudget(userId, next.year, next.month),
    ]);
    return {
      ...monthView,
      cards: cards.map((card) => ({ ...card, availableLimit: card.availableLimit || "0" })),
      loans,
      receivables,
      nextMonthExists: Boolean(nextBudget),
    };
  }

  /** A card's statements, newest first. Read-only. */
  async listCardStatements(userId: string, cardId: string): Promise<CardStatement[]> {
    const card = await this.storage.getCardById(userId, cardId);
    if (!card) throw notFound("Card");
    return newestFirst(await this.storage.getAllCardStatements(userId, cardId));
  }

  /** A card's statements, newest first, after creating the previous and given month's statement if missing. */
  async ensureCardStatements(userId: string, cardId: string, ym: YearMonth): Promise<CardStatement[]> {
    const card = await this.storage.getCardById(userId, cardId);
    if (!card) throw notFound("Card");

    const statements = await this.storage.getAllCardStatements(userId, cardId);
    const have = new Set(statements.map((s) => `${s.year}-${s.month}`));
    const missing = [prevMonthOf(ym), ym].filter((t) => !have.has(`${t.year}-${t.month}`));
    statements.push(...(await this.storage.createCardStatements(missing.map((t) => emptyStatement(cardId, card, t)))));

    return newestFirst(statements);
  }

  /**
   * Updates a card. If its statement day or day difference changed, its pending
   * statements move to the new dates too (amounts and paid statements untouched),
   * so card-bill due dates follow the card.
   */
  updateCard(userId: string, id: string, changes: Partial<InsertCreditCard>): Promise<void> {
    return this.storage.transaction(async (s) => {
      const before = await s.getCardById(userId, id);
      if (!before) throw notFound("Card");
      await s.updateCreditCard(userId, id, changes);

      const card = { ...before, ...changes } as CreditCard;
      if (card.statementDay === before.statementDay && card.dayDifference === before.dayDifference) return;

      const moved = (await s.getAllCardStatements(userId, id))
        .filter((statement) => statement.status === "pending")
        .map((statement) => ({ id: statement.id, ...statementDatesFor(card, statement), before: statement }))
        .filter((r) => r.statementDate !== r.before.statementDate || r.dueDate !== r.before.dueDate)
        .map(({ id: statementId, statementDate, dueDate }) => ({ id: statementId, statementDate, dueDate }));
      await s.updateStatementDates(userId, moved);
    });
  }

  // ---------------------------------------------------------------- incomes
  createIncome(userId: string, ym: YearMonth, body: { source: string; amount: Money; recurring: boolean }): Promise<Income> {
    return this.storage.transaction(async (s) => {
      const budget = await s.getOrCreateBudget(userId, ym.year, ym.month);
      const income = await s.createIncome({ budgetId: budget.id, ...body, status: "pending", paidDate: null });
      if (body.recurring) await s.copyRecurringIncomeToFutureMonths(userId, ym.year, ym.month, income);
      return income;
    });
  }

  /** Confirming a cash-out income lowers the card's available limit; un-confirming restores it. */
  setIncomeStatus(userId: string, id: string, status: "pending" | "done", paidDate?: string): Promise<void> {
    return this.storage.transaction(async (s) => {
      const income = await s.getIncomeById(userId, id);
      if (!income) throw notFound("Income");

      // The card is the one the cash-out was drawn from (stored id, not the text: F-003).
      if (income.cashOutCardId && status !== income.status) {
        await s.adjustCardLimit(userId, income.cashOutCardId, status === "done" ? negate(income.amount) : income.amount);
      }
      await s.updateIncomeStatus(userId, id, status, paidDate);
    });
  }

  /** Deleting a confirmed cash-out gives the withdrawn amount back to the card. */
  deleteIncome(userId: string, id: string): Promise<void> {
    return this.storage.transaction(async (s) => {
      const income = await s.getIncomeById(userId, id);
      if (!income) throw notFound("Income");

      if (income.status === "done" && income.cashOutCardId) {
        await s.adjustCardLimit(userId, income.cashOutCardId, income.amount);
      }
      await s.deleteIncome(userId, id);
    });
  }

  // ---------------------------------------------------------------- expenses
  createExpense(
    userId: string,
    ym: YearMonth,
    body: { label: string; amount: Money; recurring: boolean; statementId?: string; linkedLoanId?: string },
  ): Promise<Expense> {
    return this.storage.transaction(async (s) => {
      let kind = "REGULAR";
      let linkedCardStatementId: string | null = null;
      let linkedLoanId: string | null = null;

      // Linked records must belong to the caller.
      if (body.statementId) {
        const statement = await s.getCardStatementById(userId, body.statementId);
        if (!statement) throw new ServiceError(400, "Invalid statement ID");
        kind = "CARD_BILL";
        linkedCardStatementId = statement.id;
      } else if (body.linkedLoanId) {
        const loan = await s.getLoanById(userId, body.linkedLoanId);
        if (!loan) throw new ServiceError(400, "Invalid loan ID");
        kind = "LOAN";
        linkedLoanId = loan.id;
      }

      const budget = await s.getOrCreateBudget(userId, ym.year, ym.month);
      if (linkedCardStatementId) await s.adjustStatementTotalDue(userId, linkedCardStatementId, body.amount);

      const expense = await s.createExpense({
        budgetId: budget.id,
        label: body.label,
        amount: body.amount,
        recurring: body.recurring,
        status: "pending",
        paidDate: null,
        kind,
        linkedCardStatementId,
        linkedLoanId,
      });

      if (body.recurring && kind === "REGULAR") {
        await s.copyRecurringExpenseToFutureMonths(userId, ym.year, ym.month, expense);
      }
      return expense;
    });
  }

  /**
   * Paying a card bill needs enough received balance; it lowers the statement's
   * total due, marks it paid and frees that much of the card's limit.
   * Un-paying reverses all three.
   */
  setExpenseStatus(userId: string, id: string, status: "pending" | "done", paidDate: string = today()): Promise<void> {
    return this.storage.transaction(async (s) => {
      const expense = await s.getExpenseById(userId, id);
      if (!expense) throw notFound("Expense");

      if (status === "done" && expense.status === "pending") await this.recordPayment(s, userId, expense, paidDate);
      if (status === "pending" && expense.status === "done") await this.reversePayment(s, userId, expense);
      await s.updateExpenseStatus(userId, id, status, paidDate);
    });
  }

  /** Paying: a card bill needs enough balance, lowers the statement's due and frees card limit; a loan payment counts towards the loan. */
  private async recordPayment(s: DatabaseStorage, userId: string, expense: Expense, paidDate: string): Promise<void> {
    if (expense.kind === "CARD_BILL") {
      await this.assertCanPay(s, userId, expense);
      const statement = expense.linkedCardStatementId && (await s.getCardStatementById(userId, expense.linkedCardStatementId));
      if (statement) {
        await s.adjustCardLimit(userId, statement.cardId, expense.amount);
        await s.adjustStatementTotalDue(userId, statement.id, negate(expense.amount), { status: "done", paidDate });
      }
    }
    if (expense.kind === "LOAN" && expense.linkedLoanId) await s.adjustLoanPaid(userId, expense.linkedLoanId, expense.amount);
  }

  /** Un-paying reverses recordPayment. */
  private async reversePayment(s: DatabaseStorage, userId: string, expense: Expense): Promise<void> {
    if (expense.kind === "CARD_BILL") {
      const statement = expense.linkedCardStatementId && (await s.getCardStatementById(userId, expense.linkedCardStatementId));
      if (statement) {
        await s.adjustCardLimit(userId, statement.cardId, negate(expense.amount));
        await s.adjustStatementTotalDue(userId, statement.id, expense.amount, { status: "pending", paidDate: null });
        await s.setBudgetBalanceUsed(userId, expense.budgetId, "0");
      }
    }
    if (expense.kind === "LOAN" && expense.linkedLoanId) await s.adjustLoanPaid(userId, expense.linkedLoanId, negate(expense.amount));
  }

  /**
   * Edits an expense's label, amount or recurring flag, keeping linked totals right:
   * a pending card bill's statement total and a paid loan payment's loan total
   * move by the change in amount.
   */
  updateExpense(userId: string, id: string, body: { label: string; amount: Money; recurring: boolean }): Promise<void> {
    return this.storage.transaction(async (s) => {
      const expense = await s.getExpenseById(userId, id);
      if (!expense) throw notFound("Expense");

      const diff = fromCents(toCents(parseFloat(body.amount)) - toCents(parseFloat(expense.amount)));
      if (diff !== "0.00") {
        if (expense.kind === "CARD_BILL" && expense.linkedCardStatementId && expense.status === "pending") {
          await s.adjustStatementTotalDue(userId, expense.linkedCardStatementId, diff);
        }
        if (expense.kind === "LOAN" && expense.linkedLoanId && expense.status === "done") {
          await s.adjustLoanPaid(userId, expense.linkedLoanId, diff);
        }
      }
      await s.updateExpense(userId, id, body);
    });
  }

  private async assertCanPay(s: DatabaseStorage, userId: string, expense: Expense): Promise<void> {
    const [incomes, expenses, user] = await Promise.all([
      s.getIncomes(userId, expense.budgetId),
      s.getExpenses(userId, expense.budgetId),
      s.getUser(userId),
    ]);
    const paidIncome = toCents(sumAmounts(incomes.filter((i) => i.status === "done")));
    const paidExpenses = toCents(sumAmounts(expenses.filter((e) => e.status === "done" && e.id !== expense.id)));
    const currentBalance = paidIncome - paidExpenses;
    const billAmount = toCents(parseFloat(expense.amount));
    if (currentBalance >= billAmount) return;

    const shortfall = fromCents(billAmount - currentBalance);
    const currency = user?.currencyCode || "PKR";
    throw new ServiceError(
      400,
      `Insufficient balance to pay this card bill. You need ${currency} ${plain(billAmount - currentBalance)} more. Please do a cash-out from another card or add income from a friend/relative first.`,
      { shortfall, currentBalance: fromCents(currentBalance), requiredAmount: fromCents(billAmount) },
    );
  }

  deleteExpense(userId: string, id: string): Promise<void> {
    return this.storage.transaction(async (s) => {
      const expense = await s.getExpenseById(userId, id);
      if (!expense) throw notFound("Expense");

      const statement =
        expense.kind === "CARD_BILL" && expense.linkedCardStatementId
          ? await s.getCardStatementById(userId, expense.linkedCardStatementId)
          : undefined;

      if (statement) {
        if (expense.status === "pending") {
          // A pending bill was added to totalDue when created: undo that.
          await s.adjustStatementTotalDue(userId, statement.id, negate(expense.amount));
        } else {
          // A paid bill raised the card's limit; deleting the payment takes that back.
          await s.updateCardStatement(userId, statement.id, { status: "pending", paidDate: null });
          await s.adjustCardLimit(userId, statement.cardId, negate(expense.amount));
          await s.setBudgetBalanceUsed(userId, expense.budgetId, "0");
        }

        // Last bill on this statement: reset the statement.
        if ((await s.countOtherBillsOnStatement(userId, statement.id, expense.id)) === 0) {
          await s.updateCardStatement(userId, statement.id, { totalDue: "0", status: "pending", paidDate: null });
        }
      }

      // Deleting a paid loan payment takes it off the loan.
      if (expense.kind === "LOAN" && expense.linkedLoanId && expense.status === "done") {
        await s.adjustLoanPaid(userId, expense.linkedLoanId, negate(expense.amount));
      }

      await s.deleteExpense(userId, id);
    });
  }

  // ---------------------------------------------------------------- to receive
  /**
   * Records money paid back. Refuses more than is still owed. With `addAsIncome`,
   * also adds it as received income to the given month, so the balance goes up.
   */
  receivePayment(
    userId: string,
    id: string,
    {
      amount,
      addAsIncome,
      year,
      month,
      clientDate,
    }: { amount: Money; addAsIncome: boolean; year: number; month: number; clientDate?: string },
  ): Promise<Receivable> {
    return this.storage.transaction(async (s) => {
      const entry = await s.getReceivableById(userId, id);
      if (!entry) throw notFound("Entry");

      const updated = await s.addToReceived(userId, id, amount);
      if (!updated) {
        const left = toCents(parseFloat(entry.totalAmount)) - toCents(parseFloat(entry.receivedAmount));
        throw new ServiceError(400, `Only ${plain(left)} is left to receive from ${entry.name}`, { remaining: fromCents(left) });
      }

      if (addAsIncome) {
        const budget = await s.getOrCreateBudget(userId, year, month);
        await s.createIncome({
          budgetId: budget.id,
          source: `Received – ${entry.name}`,
          amount,
          recurring: false,
          status: "done",
          paidDate: clientDate ?? today(),
        });
      }
      return updated;
    });
  }

  // ---------------------------------------------------------------- cash-out planner
  /** Withdraws from cards: lowers each card's limit and records (or tops up) a confirmed cash-out income. */
  applyCashOut(
    userId: string,
    ym: YearMonth,
    withdrawals: { cardId: string; amount: number }[],
    paidDate: string = today(),
  ): Promise<void> {
    return this.storage.transaction(async (s) => {
      const budget = await s.getOrCreateBudget(userId, ym.year, ym.month);
      const [incomes, cards] = await Promise.all([s.getIncomes(userId, budget.id), s.getCreditCards(userId)]);
      const cardsById = new Map(cards.map((c) => [c.id, c]));
      const cashOutByCard = new Map(incomes.filter((i) => i.cashOutCardId).map((i) => [i.cashOutCardId!, i]));

      // Sum the withdrawals per card (in cents), ignoring cards that aren't the caller's.
      const centsByCard = new Map<string, number>();
      for (const { cardId, amount } of withdrawals) {
        if (!cardsById.has(cardId)) continue;
        centsByCard.set(cardId, (centsByCard.get(cardId) ?? 0) + toCents(amount));
      }

      // One statement each for the card limits, the existing cash-outs and the new ones (F-017).
      const limitDeltas = new Map<string, Money>();
      const topUps = new Map<string, Money>();
      const created: Parameters<DatabaseStorage["appendIncomes"]>[1] = [];
      let totalCents = 0;
      for (const [cardId, cents] of Array.from(centsByCard)) {
        const amount = fromCents(cents);
        limitDeltas.set(cardId, negate(amount));
        const existing = cashOutByCard.get(cardId);
        if (existing) topUps.set(existing.id, amount);
        else
          created.push({
            source: cashOutSource(cardsById.get(cardId)!.nickname),
            amount,
            recurring: false,
            status: "done", // money already withdrawn
            paidDate,
            cashOutCardId: cardId,
          });
        totalCents += cents;
      }
      await s.adjustCardLimits(userId, limitDeltas);
      await s.addToIncomeAmounts(userId, topUps);
      await s.appendIncomes(budget.id, created);

      if (totalCents > 0) await s.addToBudgetBalanceUsed(userId, budget.id, fromCents(totalCents));
    });
  }

  /** Undoes the month's cash-outs: gives each amount back to its card and deletes the incomes. */
  resetCashOut(userId: string, ym: YearMonth): Promise<void> {
    return this.storage.transaction(async (s) => {
      const budget = await s.getBudget(userId, ym.year, ym.month);
      if (!budget) throw notFound("Budget");

      // A cash-out whose card was deleted has no card id left; it is still removed.
      const cashOuts = (await s.getIncomes(userId, budget.id)).filter((i) => i.cashOutCardId || looksLikeCashOut(i.source));
      const giveBack = new Map<string, number>();
      for (const income of cashOuts) {
        if (income.cashOutCardId) giveBack.set(income.cashOutCardId, (giveBack.get(income.cashOutCardId) ?? 0) + toCents(parseFloat(income.amount)));
      }
      await s.adjustCardLimits(userId, new Map(Array.from(giveBack).map(([cardId, cents]) => [cardId, fromCents(cents)])));
      await s.deleteIncomes(userId, cashOuts.map((i) => i.id));

      await s.setBudgetBalanceUsed(userId, budget.id, "0");
    });
  }

  // ---------------------------------------------------------------- next month
  /** Creates next month with this month's recurring items and a predicted statement per card. */
  createNextMonth(userId: string, ym: YearMonth) {
    return this.storage.transaction(async (s) => {
      const next = nextMonthOf(ym);
      const budget = await s.createBudgetIfMissing(userId, next.year, next.month);
      if (!budget) throw new ServiceError(400, "Next month budget already exists");

      const [recurringIncomes, recurringExpenses, cards] = await Promise.all([
        s.getRecurringIncomes(userId, ym.year, ym.month),
        s.getRecurringExpenses(userId, ym.year, ym.month),
        s.getCreditCards(userId),
      ]);

      await s.createIncomes(
        recurringIncomes.map((i) => ({
          budgetId: budget.id,
          source: i.source,
          amount: i.amount,
          recurring: true,
          status: "pending",
          paidDate: null,
        })),
      );
      await s.createExpenses(
        recurringExpenses.map((e) => ({
          budgetId: budget.id,
          label: e.label,
          amount: e.amount,
          recurring: true,
          status: "pending",
          paidDate: null,
          kind: e.kind, // REGULAR or LOAN
          linkedCardStatementId: null,
          linkedLoanId: e.linkedLoanId,
        })),
      );
      // Predict next month's statement for each card (user can edit it).
      await s.createCardStatements(cards.map((card) => emptyStatement(card.id, card, next)));

      return budget;
    });
  }
}

export const budgetService = new BudgetService();
