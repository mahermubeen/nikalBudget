import type { Express, Request, Response, NextFunction, RequestHandler } from "express";
import { storage } from "./storage";
import { setupAuth, isAuthenticated, getUserId, requestEmailChange } from "./supabaseAuth";
import {
  validate,
  idParam,
  cardIdParam,
  yearMonthParams,
  yearMonthQuery,
  currencyBody,
  profileBody,
  cardBody,
  loanBody,
  incomeBody,
  expenseBody,
  createExpenseBody,
  statusBody,
  reorderBody,
  cashOutBody,
} from "./validation";
import type { Budget, Income, Expense } from "@shared/schema";

/** Forwards async errors to the app's error handler (generic 500, details only in server logs). */
const asyncRoute =
  (fn: (req: any, res: Response) => Promise<unknown>): RequestHandler =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };

const notFound = (res: Response, what: string) => res.status(404).json({ message: `${what} not found` });

const CASH_OUT_PREFIX = /^Cash-out [–-] (.*)/;

export async function registerRoutes(app: Express): Promise<void> {
  await setupAuth(app);

  // ------------------------------------------------------------------ user + settings
  app.get(
    "/api/auth/user",
    isAuthenticated,
    asyncRoute(async (req, res) => {
      res.json(await storage.getUser(getUserId(req)));
    }),
  );

  app.patch(
    "/api/settings/currency",
    isAuthenticated,
    validate("body", currencyBody),
    asyncRoute(async (req, res) => {
      await storage.updateUserCurrency(getUserId(req), req.body.currencyCode);
      res.json({ message: "Currency updated successfully" });
    }),
  );

  app.patch(
    "/api/settings/profile",
    isAuthenticated,
    validate("body", profileBody),
    asyncRoute(async (req, res) => {
      const userId = getUserId(req);
      const { firstName, lastName, email, phoneNumber } = req.body;

      await storage.updateUserProfile(userId, { firstName, lastName, phoneNumber });

      const currentUser = await storage.getUser(userId);
      if (currentUser?.email?.toLowerCase() === email) {
        return res.json({ message: "Profile updated successfully" });
      }

      // Email changes go through Supabase's confirmation flow. The local copy
      // is synced from Supabase on the next sign-in, once the new address is confirmed.
      try {
        await requestEmailChange(req, email);
      } catch (error: any) {
        if (/already (been )?registered/i.test(String(error?.message))) {
          return res.status(400).json({ message: "This email is already registered to another account" });
        }
        throw error;
      }
      res.json({
        message: "Profile updated. Check your new email inbox to confirm the address change.",
        emailChangePending: true,
      });
    }),
  );

  // ------------------------------------------------------------------ credit cards
  app.get(
    "/api/cards",
    isAuthenticated,
    asyncRoute(async (req, res) => {
      const cards = await storage.getCreditCards(getUserId(req));
      res.json({ cards: cards.map((card) => ({ ...card, availableLimit: card.availableLimit || "0" })) });
    }),
  );

  app.post(
    "/api/cards",
    isAuthenticated,
    validate("body", cardBody),
    asyncRoute(async (req, res) => {
      const card = await storage.createCreditCard(getUserId(req), {
        ...req.body,
        firstStatementDate: req.body.firstStatementDate || undefined,
      });
      res.json({ card });
    }),
  );

  app.patch(
    "/api/cards/:id",
    isAuthenticated,
    validate("params", idParam),
    validate("body", cardBody),
    asyncRoute(async (req, res) => {
      const ok = await storage.updateCreditCard(getUserId(req), req.params.id, req.body);
      if (!ok) return notFound(res, "Card");
      res.json({ message: "Credit card updated successfully" });
    }),
  );

  app.delete(
    "/api/cards/:id",
    isAuthenticated,
    validate("params", idParam),
    asyncRoute(async (req, res) => {
      const ok = await storage.deleteCreditCard(getUserId(req), req.params.id);
      if (!ok) return notFound(res, "Card");
      res.json({ message: "Credit card deleted successfully" });
    }),
  );

  app.post(
    "/api/cards/reorder",
    isAuthenticated,
    validate("body", reorderBody),
    asyncRoute(async (req, res) => {
      await storage.updateCardsOrder(getUserId(req), req.body.items);
      res.json({ message: "Cards reordered successfully" });
    }),
  );

  // Statements for one card; creates the previous and viewed month's statement if missing.
  app.get(
    "/api/cards/:cardId/statements",
    isAuthenticated,
    validate("params", cardIdParam),
    validate("query", yearMonthQuery),
    asyncRoute(async (req, res) => {
      const userId = getUserId(req);
      const { cardId } = req.params;
      const now = new Date();
      const year: number = req.query.year ?? now.getFullYear();
      const month: number = req.query.month ?? now.getMonth() + 1;

      const card = await storage.getCardById(userId, cardId);
      if (!card) return notFound(res, "Card");

      const statements = await storage.getAllCardStatements(userId, cardId);

      const prev = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
      for (const target of [prev, { year, month }]) {
        if (statements.some((s) => s.year === target.year && s.month === target.month)) continue;
        const statementDay = Math.min(card.statementDay, getDaysInMonth(target.year, target.month));
        const statementDate = new Date(target.year, target.month - 1, statementDay);
        const dueDate = new Date(statementDate);
        dueDate.setDate(dueDate.getDate() + card.dayDifference);
        statements.push(
          await storage.createCardStatement({
            cardId,
            year: target.year,
            month: target.month,
            statementDate: formatDate(statementDate),
            dueDate: formatDate(dueDate),
            totalDue: "0",
            minimumDue: "0",
            availableLimit: "0",
            status: "pending",
            paidDate: null,
          }),
        );
      }

      statements.sort((a, b) => (a.year !== b.year ? b.year - a.year : b.month - a.month));
      res.json({ statements });
    }),
  );

  // ------------------------------------------------------------------ loans
  app.get(
    "/api/loans",
    isAuthenticated,
    asyncRoute(async (req, res) => {
      res.json({ loans: await storage.getLoans(getUserId(req)) });
    }),
  );

  app.post(
    "/api/loans",
    isAuthenticated,
    validate("body", loanBody),
    asyncRoute(async (req, res) => {
      const loan = await storage.createLoan(getUserId(req), { ...req.body, recurring: true });
      res.json({ loan });
    }),
  );

  app.patch(
    "/api/loans/:id",
    isAuthenticated,
    validate("params", idParam),
    validate("body", loanBody),
    asyncRoute(async (req, res) => {
      const ok = await storage.updateLoan(getUserId(req), req.params.id, req.body);
      if (!ok) return notFound(res, "Loan");
      res.json({ message: "Loan updated successfully" });
    }),
  );

  app.delete(
    "/api/loans/:id",
    isAuthenticated,
    validate("params", idParam),
    asyncRoute(async (req, res) => {
      const ok = await storage.deleteLoan(getUserId(req), req.params.id);
      if (!ok) return notFound(res, "Loan");
      res.json({ message: "Loan deleted successfully" });
    }),
  );

  app.post(
    "/api/loans/reorder",
    isAuthenticated,
    validate("body", reorderBody),
    asyncRoute(async (req, res) => {
      await storage.updateLoansOrder(getUserId(req), req.body.items);
      res.json({ message: "Loans reordered successfully" });
    }),
  );

  // ------------------------------------------------------------------ budget for a month
  app.get(
    "/api/budgets/:year/:month",
    isAuthenticated,
    validate("params", yearMonthParams),
    asyncRoute(async (req, res) => {
      const userId = getUserId(req);
      const { year, month } = req.params as { year: number; month: number };

      const budgetData = await storage.getBudgetWithRelations(userId, year, month);
      let budget: Budget;
      let incomes: Income[];
      let expenses: any[];
      if (!budgetData) {
        budget = await storage.createBudget({ userId, year, month });
        incomes = [];
        expenses = [];
      } else {
        budget = budgetData;
        incomes = budgetData.incomes || [];
        expenses = budgetData.expenses || [];
      }

      const cardStatements = await storage.getCardStatementsDueInMonth(userId, year, month);
      const totals = computeTotals(incomes, expenses, budget);

      // Due date for card bills comes from the linked statement, for loans from the loan.
      const enrichedExpenses = expenses.map((expense) => {
        let dueDate = null;
        if (expense.kind === "CARD_BILL" && expense.cardStatement) dueDate = expense.cardStatement.dueDate;
        else if (expense.kind === "LOAN" && expense.loan) dueDate = expense.loan.nextDueDate;
        return { ...expense, dueDate, cardStatement: undefined, loan: undefined };
      });

      res.json({ budget, incomes, expenses: enrichedExpenses, cardStatements, totals });
    }),
  );

  // ------------------------------------------------------------------ incomes
  app.post(
    "/api/budgets/:year/:month/incomes",
    isAuthenticated,
    validate("params", yearMonthParams),
    validate("body", incomeBody),
    asyncRoute(async (req, res) => {
      const userId = getUserId(req);
      const { year, month } = req.params as { year: number; month: number };
      const { source, amount, recurring } = req.body;

      const budget = await storage.getOrCreateBudget(userId, year, month);
      const income = await storage.createIncome({
        budgetId: budget.id,
        source,
        amount,
        recurring,
        status: "pending",
        paidDate: null,
      });

      if (recurring) await storage.copyRecurringIncomeToFutureMonths(userId, year, month, income);
      res.json({ income });
    }),
  );

  app.patch(
    "/api/incomes/:id/status",
    isAuthenticated,
    validate("params", idParam),
    validate("body", statusBody),
    asyncRoute(async (req, res) => {
      const userId = getUserId(req);
      const { id } = req.params;
      const { status } = req.body;

      const income = await storage.getIncomeById(userId, id);
      if (!income) return notFound(res, "Income");

      // A cash-out income moves money off a card: confirming it lowers the card's
      // available limit, un-confirming restores it.
      const cashOutCard = await findCashOutCard(userId, income.source);
      if (cashOutCard) {
        const amount = parseFloat(income.amount);
        const current = parseFloat(cashOutCard.availableLimit || "0");
        let next: number | null = null;
        if (status === "done" && income.status === "pending") next = current - amount;
        else if (status === "pending" && income.status === "done") next = current + amount;
        if (next !== null) {
          await storage.updateCreditCard(userId, cashOutCard.id, { availableLimit: next.toFixed(2) });
        }
      }

      await storage.updateIncomeStatus(userId, id, status);
      res.json({ message: "Status updated successfully" });
    }),
  );

  app.patch(
    "/api/incomes/:id",
    isAuthenticated,
    validate("params", idParam),
    validate("body", incomeBody),
    asyncRoute(async (req, res) => {
      const ok = await storage.updateIncome(getUserId(req), req.params.id, req.body);
      if (!ok) return notFound(res, "Income");
      res.json({ message: "Income updated successfully" });
    }),
  );

  app.delete(
    "/api/incomes/:id",
    isAuthenticated,
    validate("params", idParam),
    asyncRoute(async (req, res) => {
      const userId = getUserId(req);
      const { id } = req.params;

      const income = await storage.getIncomeById(userId, id);
      if (!income) return notFound(res, "Income");

      // Deleting a confirmed cash-out gives the withdrawn amount back to the card.
      if (income.status === "done") {
        const card = await findCashOutCard(userId, income.source);
        if (card) {
          const restored = parseFloat(card.availableLimit || "0") + parseFloat(income.amount);
          await storage.updateCreditCard(userId, card.id, { availableLimit: restored.toFixed(2) });
        }
      }

      await storage.deleteIncome(userId, id);
      res.json({ message: "Income deleted successfully" });
    }),
  );

  app.post(
    "/api/incomes/reorder",
    isAuthenticated,
    validate("body", reorderBody),
    asyncRoute(async (req, res) => {
      await storage.updateIncomesOrder(getUserId(req), req.body.items);
      res.json({ message: "Incomes reordered successfully" });
    }),
  );

  // ------------------------------------------------------------------ expenses
  app.post(
    "/api/budgets/:year/:month/expenses",
    isAuthenticated,
    validate("params", yearMonthParams),
    validate("body", createExpenseBody),
    asyncRoute(async (req, res) => {
      const userId = getUserId(req);
      const { year, month } = req.params as { year: number; month: number };
      const { label, amount, recurring, statementId, linkedLoanId } = req.body;

      let kind = "REGULAR";
      let linkedCardStatementId: string | null = null;
      let linkedLoan: string | null = null;

      // Linked records must belong to the caller.
      if (statementId) {
        const statement = await storage.getCardStatementById(userId, statementId);
        if (!statement) return res.status(400).json({ message: "Invalid statement ID" });
        kind = "CARD_BILL";
        linkedCardStatementId = statement.id;
      } else if (linkedLoanId) {
        const loan = await storage.getLoanById(userId, linkedLoanId);
        if (!loan) return res.status(400).json({ message: "Invalid loan ID" });
        kind = "LOAN";
        linkedLoan = loan.id;
      }

      const budget = await storage.getOrCreateBudget(userId, year, month);

      if (linkedCardStatementId) {
        const statement = (await storage.getCardStatementById(userId, linkedCardStatementId))!;
        const newTotalDue = (parseFloat(statement.totalDue) + parseFloat(amount)).toFixed(2);
        await storage.updateCardStatement(userId, statement.id, { totalDue: newTotalDue });
      }

      const expense = await storage.createExpense({
        budgetId: budget.id,
        label,
        amount,
        recurring,
        status: "pending",
        paidDate: null,
        kind,
        linkedCardStatementId,
        linkedLoanId: linkedLoan,
      });

      if (recurring && kind === "REGULAR") {
        await storage.copyRecurringExpenseToFutureMonths(userId, year, month, expense);
      }
      res.json({ expense });
    }),
  );

  app.patch(
    "/api/expenses/:id/status",
    isAuthenticated,
    validate("params", idParam),
    validate("body", statusBody),
    asyncRoute(async (req, res) => {
      const userId = getUserId(req);
      const { id } = req.params;
      const { status } = req.body;

      const expense = await storage.getExpenseById(userId, id);
      if (!expense) return notFound(res, "Expense");

      const budget = await storage.getBudgetById(userId, expense.budgetId);

      // Paying a card bill needs enough received balance.
      if (budget && expense.kind === "CARD_BILL" && status === "done" && expense.status === "pending") {
        const [incomes, expenses] = await Promise.all([
          storage.getIncomes(userId, budget.id),
          storage.getExpenses(userId, budget.id),
        ]);
        const paidIncome = sumAmounts(incomes.filter((i) => i.status === "done"));
        const paidExpenses = sumAmounts(expenses.filter((e) => e.status === "done" && e.id !== id));
        const currentBalance = paidIncome - paidExpenses;
        const billAmount = parseFloat(expense.amount);
        if (currentBalance < billAmount) {
          const shortfall = billAmount - currentBalance;
          return res.status(400).json({
            message: `Insufficient balance to pay this card bill. You need ₨${shortfall.toFixed(2)} more. Please do a cash-out from another card or add income from a friend/relative first.`,
            shortfall: shortfall.toFixed(2),
            currentBalance: currentBalance.toFixed(2),
            requiredAmount: billAmount.toFixed(2),
          });
        }
      }

      if (expense.kind === "CARD_BILL" && expense.linkedCardStatementId) {
        const statement = await storage.getCardStatementById(userId, expense.linkedCardStatementId);
        if (statement) {
          const currentTotalDue = parseFloat(statement.totalDue);
          const expenseAmount = parseFloat(expense.amount);
          const paying = status === "done" && expense.status === "pending";
          const unpaying = status === "pending" && expense.status === "done";

          // Paying a bill frees that much of the card's limit; un-paying takes it back.
          const card = await storage.getCardById(userId, statement.cardId);
          if (card && (paying || unpaying)) {
            const current = parseFloat(card.availableLimit || "0");
            const next = paying ? current + expenseAmount : current - expenseAmount;
            await storage.updateCreditCard(userId, card.id, { availableLimit: next.toFixed(2) });
          }

          let newTotalDue = currentTotalDue.toFixed(2);
          let newStatus = statement.status;
          let newPaidDate = statement.paidDate;
          if (paying) {
            newTotalDue = Math.max(0, currentTotalDue - expenseAmount).toFixed(2);
            newStatus = "done";
            newPaidDate = new Date().toISOString().split("T")[0];
          } else if (unpaying) {
            newTotalDue = (currentTotalDue + expenseAmount).toFixed(2);
            newStatus = "pending";
            newPaidDate = null;
            if (budget) await storage.updateBudgetBalanceUsed(userId, budget.id, "0");
          }

          await storage.updateCardStatement(userId, statement.id, {
            totalDue: newTotalDue,
            status: newStatus,
            paidDate: newPaidDate,
          });
        }
      }

      await storage.updateExpenseStatus(userId, id, status);
      res.json({ message: "Status updated successfully" });
    }),
  );

  app.patch(
    "/api/expenses/:id",
    isAuthenticated,
    validate("params", idParam),
    validate("body", expenseBody),
    asyncRoute(async (req, res) => {
      const ok = await storage.updateExpense(getUserId(req), req.params.id, req.body);
      if (!ok) return notFound(res, "Expense");
      res.json({ message: "Expense updated successfully" });
    }),
  );

  app.delete(
    "/api/expenses/:id",
    isAuthenticated,
    validate("params", idParam),
    asyncRoute(async (req, res) => {
      const userId = getUserId(req);
      const { id } = req.params;

      const expense = await storage.getExpenseById(userId, id);
      if (!expense) return notFound(res, "Expense");

      if (expense.kind === "CARD_BILL" && expense.linkedCardStatementId) {
        const statement = await storage.getCardStatementById(userId, expense.linkedCardStatementId);
        if (statement) {
          const currentTotalDue = parseFloat(statement.totalDue);
          const expenseAmount = parseFloat(expense.amount);

          if (expense.status === "pending") {
            // A pending bill was added to totalDue when created: undo that.
            await storage.updateCardStatement(userId, statement.id, {
              totalDue: Math.max(0, currentTotalDue - expenseAmount).toFixed(2),
            });
          } else {
            // A paid bill raised the card's limit; deleting the payment takes that back.
            await storage.updateCardStatement(userId, statement.id, { status: "pending", paidDate: null });
            const card = await storage.getCardById(userId, statement.cardId);
            if (card) {
              const next = parseFloat(card.availableLimit || "0") - expenseAmount;
              await storage.updateCreditCard(userId, card.id, { availableLimit: next.toFixed(2) });
            }
            await storage.updateBudgetBalanceUsed(userId, expense.budgetId, "0");
          }

          // Last bill on this statement: reset the statement.
          const others = (await storage.getExpenses(userId, expense.budgetId)).filter(
            (e: Expense) =>
              e.kind === "CARD_BILL" && e.linkedCardStatementId === expense.linkedCardStatementId && e.id !== expense.id,
          );
          if (others.length === 0) {
            await storage.updateCardStatement(userId, statement.id, { totalDue: "0", status: "pending", paidDate: null });
          }
        }
      }

      await storage.deleteExpense(userId, id);
      res.json({ message: "Expense deleted successfully" });
    }),
  );

  app.post(
    "/api/expenses/reorder",
    isAuthenticated,
    validate("body", reorderBody),
    asyncRoute(async (req, res) => {
      await storage.updateExpensesOrder(getUserId(req), req.body.items);
      res.json({ message: "Expenses reordered successfully" });
    }),
  );

  // ------------------------------------------------------------------ cash-out planner
  app.delete(
    "/api/budgets/:year/:month/cash-out",
    isAuthenticated,
    validate("params", yearMonthParams),
    asyncRoute(async (req, res) => {
      const userId = getUserId(req);
      const { year, month } = req.params as { year: number; month: number };

      const budget = await storage.getBudget(userId, year, month);
      if (!budget) return notFound(res, "Budget");

      const [existingIncomes, allCards] = await Promise.all([
        storage.getIncomes(userId, budget.id),
        storage.getCreditCards(userId),
      ]);

      for (const income of existingIncomes) {
        const match = income.source.match(CASH_OUT_PREFIX);
        if (!match) continue;
        const card = allCards.find((c) => c.nickname === match[1].trim());
        if (card) {
          const restored = parseFloat(card.availableLimit || "0") + parseFloat(income.amount);
          card.availableLimit = restored.toFixed(2); // keep in sync if a card has several cash-outs
          await storage.updateCreditCard(userId, card.id, { availableLimit: card.availableLimit });
        }
        await storage.deleteIncome(userId, income.id);
      }

      await storage.updateBudgetBalanceUsed(userId, budget.id, "0");
      res.json({ message: "Cash-out plan reset successfully" });
    }),
  );

  app.post(
    "/api/budgets/:year/:month/cash-out",
    isAuthenticated,
    validate("params", yearMonthParams),
    validate("body", cashOutBody),
    asyncRoute(async (req, res) => {
      const userId = getUserId(req);
      const { year, month } = req.params as { year: number; month: number };
      const withdrawals: { cardId: string; amount: number }[] = req.body.withdrawals;

      const budget = await storage.getOrCreateBudget(userId, year, month);
      const existingIncomes = await storage.getIncomes(userId, budget.id);
      let newCashOut = 0;

      for (const withdrawal of withdrawals) {
        const card = await storage.getCardById(userId, withdrawal.cardId);
        if (!card) continue; // not the caller's card

        const newLimit = parseFloat(card.availableLimit || "0") - withdrawal.amount;
        await storage.updateCreditCard(userId, card.id, { availableLimit: newLimit.toFixed(2) });

        const source = `Cash-out – ${card.nickname}`;
        const existing = existingIncomes.find((inc) => inc.source === source);
        if (existing) {
          existing.amount = (parseFloat(existing.amount) + withdrawal.amount).toFixed(2);
          await storage.updateIncome(userId, existing.id, { source, amount: existing.amount, recurring: false });
        } else {
          existingIncomes.push(
            await storage.createIncome({
              budgetId: budget.id,
              source,
              amount: withdrawal.amount.toFixed(2),
              recurring: false,
              status: "done", // money already withdrawn
              paidDate: new Date().toISOString().split("T")[0],
            }),
          );
        }
        newCashOut += withdrawal.amount;
      }

      const totalCashOut = parseFloat(budget.balanceUsed || "0") + newCashOut;
      await storage.updateBudgetBalanceUsed(userId, budget.id, totalCashOut.toFixed(2));
      res.json({ message: "Cash-out plan applied successfully" });
    }),
  );

  // ------------------------------------------------------------------ next month
  app.post(
    "/api/budgets/:year/:month/create-next",
    isAuthenticated,
    validate("params", yearMonthParams),
    asyncRoute(async (req, res) => {
      const userId = getUserId(req);
      const { year, month } = req.params as { year: number; month: number };
      const nextYear = month === 12 ? year + 1 : year;
      const nextMonth = month === 12 ? 1 : month + 1;

      if (await storage.getBudget(userId, nextYear, nextMonth)) {
        return res.status(400).json({ message: "Next month budget already exists" });
      }

      const newBudget = await storage.createBudget({ userId, year: nextYear, month: nextMonth });
      const [recurringIncomes, recurringExpenses, cards] = await Promise.all([
        storage.getRecurringIncomes(userId, year, month),
        storage.getRecurringExpenses(userId, year, month),
        storage.getCreditCards(userId),
      ]);

      for (const income of recurringIncomes) {
        await storage.createIncome({
          budgetId: newBudget.id,
          source: income.source,
          amount: income.amount,
          recurring: true,
          status: "pending",
          paidDate: null,
        });
      }

      for (const expense of recurringExpenses) {
        await storage.createExpense({
          budgetId: newBudget.id,
          label: expense.label,
          amount: expense.amount,
          recurring: true,
          status: "pending",
          paidDate: null,
          kind: expense.kind, // REGULAR or LOAN
          linkedCardStatementId: null,
          linkedLoanId: expense.linkedLoanId,
        });
      }

      // Predict next month's statement for each card (user can edit it).
      for (const card of cards) {
        const statementDay = Math.min(card.statementDay, getDaysInMonth(nextYear, nextMonth));
        const statementDate = new Date(nextYear, nextMonth - 1, statementDay);
        const dueDate = new Date(statementDate);
        dueDate.setDate(dueDate.getDate() + card.dayDifference);
        await storage.createCardStatement({
          cardId: card.id,
          year: nextYear,
          month: nextMonth,
          statementDate: formatDate(statementDate),
          dueDate: formatDate(dueDate),
          totalDue: "0",
          minimumDue: "0",
          availableLimit: "0",
          status: "pending",
          paidDate: null,
        });
      }

      res.json({ message: "Next month created successfully", budget: newBudget });
    }),
  );
}

// -------------------------------------------------------------------- helpers

async function findCashOutCard(userId: string, source: string) {
  const match = source.match(CASH_OUT_PREFIX);
  if (!match) return undefined;
  const nickname = match[1].trim();
  return (await storage.getCreditCards(userId)).find((c) => c.nickname === nickname);
}

function toNumber(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  const parsed = parseFloat(String(value));
  return isNaN(parsed) ? 0 : parsed;
}

function sumAmounts(items: { amount: unknown }[]): number {
  return items.reduce((sum, item) => sum + toNumber(item.amount), 0);
}

/** Dashboard KPIs. Exported for unit tests. */
export function computeTotals(
  incomes: { amount: unknown; status: string }[],
  expenses: { amount: unknown; status: string; kind: string }[],
  budget: { balanceUsed: unknown },
) {
  const isCard = (e: { kind: string }) => e.kind === "CARD_BILL";
  const incomeTotal = sumAmounts(incomes);
  const paidIncomeTotal = sumAmounts(incomes.filter((i) => i.status === "done"));
  const cardsTotal = sumAmounts(expenses.filter(isCard));
  const paidCardExpenses = sumAmounts(expenses.filter((e) => isCard(e) && e.status === "done"));
  const paidNonCardExpenses = sumAmounts(expenses.filter((e) => !isCard(e) && e.status === "done"));
  const nonCardExpensesTotal = sumAmounts(expenses.filter((e) => !isCard(e)));
  const pendingNonCardExpenses = sumAmounts(expenses.filter((e) => !isCard(e) && e.status === "pending"));
  const pendingCardBills = sumAmounts(expenses.filter((e) => isCard(e) && e.status === "pending"));
  const totalExpenses = sumAmounts(expenses);

  // Uses all card bills (paid or not) so the figure doesn't move when bills are marked paid.
  const afterCardPayments = incomeTotal - cardsTotal;
  const balanceUsed = toNumber(budget.balanceUsed);
  // Balance: income actually received minus everything actually paid.
  const balance = paidIncomeTotal - paidCardExpenses - paidNonCardExpenses;

  // Need: cover pending card bills first, then other pending expenses.
  let need = 0;
  if (pendingCardBills > 0 && balance < pendingCardBills) {
    need = pendingCardBills - balance;
  } else if (pendingNonCardExpenses > 0) {
    need = Math.max(0, pendingNonCardExpenses - (balance - pendingCardBills));
  }

  return { incomeTotal, cardsTotal, nonCardExpensesTotal, totalExpenses, afterCardPayments, balanceUsed, balance, need };
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function formatDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
