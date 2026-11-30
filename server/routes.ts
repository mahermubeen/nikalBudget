import type { Express, Request, Response, NextFunction, RequestHandler } from "express";
import { storage } from "./storage";
import { setupAuth, isAuthenticated, getUserId, requestEmailChange } from "./supabaseAuth";
import {
  validate,
  idParam,
  cardIdParam,
  yearMonthParams,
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
  receivableBody,
  receivePaymentBody,
} from "./validation";
import { budgetService } from "./services/budgetService";
import type { YearMonth } from "./dates";

/** Forwards async errors to the app's error handler (generic 500, details only in server logs). */
const asyncRoute =
  (fn: (req: any, res: Response) => Promise<unknown>): RequestHandler =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };

const notFound = (res: Response, what: string) => res.status(404).json({ message: `${what} not found` });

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
      res.status(201).json({ card });
    }),
  );

  app.patch(
    "/api/cards/:id",
    isAuthenticated,
    validate("params", idParam),
    validate("body", cardBody),
    asyncRoute(async (req, res) => {
      await budgetService.updateCard(getUserId(req), req.params.id, req.body);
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

  // Statements for one card, newest first. Read-only (GET never creates rows).
  app.get(
    "/api/cards/:cardId/statements",
    isAuthenticated,
    validate("params", cardIdParam),
    asyncRoute(async (req, res) => {
      res.json({ statements: await budgetService.listCardStatements(getUserId(req), req.params.cardId) });
    }),
  );

  // Makes sure the previous and given month's statements exist (idempotent), then lists them.
  app.post(
    "/api/cards/:cardId/statements",
    isAuthenticated,
    validate("params", cardIdParam),
    validate("body", yearMonthParams),
    asyncRoute(async (req, res) => {
      res.json({ statements: await budgetService.ensureCardStatements(getUserId(req), req.params.cardId, req.body as YearMonth) });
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
      res.status(201).json({ loan });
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

  // ------------------------------------------------------------------ to receive (money others owe the user)
  app.get(
    "/api/receivables",
    isAuthenticated,
    asyncRoute(async (req, res) => {
      res.json({ receivables: await storage.getReceivables(getUserId(req)) });
    }),
  );

  app.post(
    "/api/receivables",
    isAuthenticated,
    validate("body", receivableBody),
    asyncRoute(async (req, res) => {
      res.status(201).json({ receivable: await storage.createReceivable(getUserId(req), req.body) });
    }),
  );

  app.patch(
    "/api/receivables/:id",
    isAuthenticated,
    validate("params", idParam),
    validate("body", receivableBody),
    asyncRoute(async (req, res) => {
      const ok = await storage.updateReceivable(getUserId(req), req.params.id, req.body);
      if (!ok) return notFound(res, "Entry");
      res.json({ message: "Updated successfully" });
    }),
  );

  app.delete(
    "/api/receivables/:id",
    isAuthenticated,
    validate("params", idParam),
    asyncRoute(async (req, res) => {
      const ok = await storage.deleteReceivable(getUserId(req), req.params.id);
      if (!ok) return notFound(res, "Entry");
      res.json({ message: "Deleted successfully" });
    }),
  );

  app.post(
    "/api/receivables/reorder",
    isAuthenticated,
    validate("body", reorderBody),
    asyncRoute(async (req, res) => {
      await storage.updateReceivablesOrder(getUserId(req), req.body.items);
      res.json({ message: "Reordered successfully" });
    }),
  );

  app.post(
    "/api/receivables/:id/payments",
    isAuthenticated,
    validate("params", idParam),
    validate("body", receivePaymentBody),
    asyncRoute(async (req, res) => {
      const receivable = await budgetService.receivePayment(getUserId(req), req.params.id, req.body);
      res.json({ receivable });
    }),
  );

  // ------------------------------------------------------------------ budget for a month
  // Read-only: a month with no budget yet returns `exists: false`.
  app.get(
    "/api/budgets/:year/:month",
    isAuthenticated,
    validate("params", yearMonthParams),
    asyncRoute(async (req, res) => {
      const { year, month } = req.params as YearMonth;
      res.json(await budgetService.getMonth(getUserId(req), year, month));
    }),
  );

  // ------------------------------------------------------------------ dashboard
  // One request for the whole month screen (read-only).
  app.get(
    "/api/dashboard/:year/:month",
    isAuthenticated,
    validate("params", yearMonthParams),
    asyncRoute(async (req, res) => {
      const { year, month } = req.params as YearMonth;
      res.json(await budgetService.getDashboard(getUserId(req), year, month));
    }),
  );

  // ------------------------------------------------------------------ incomes
  app.post(
    "/api/budgets/:year/:month/incomes",
    isAuthenticated,
    validate("params", yearMonthParams),
    validate("body", incomeBody),
    asyncRoute(async (req, res) => {
      const { source, amount, recurring } = req.body;
      const income = await budgetService.createIncome(getUserId(req), req.params as YearMonth, { source, amount, recurring });
      res.status(201).json({ income });
    }),
  );

  app.patch(
    "/api/incomes/:id/status",
    isAuthenticated,
    validate("params", idParam),
    validate("body", statusBody),
    asyncRoute(async (req, res) => {
      await budgetService.setIncomeStatus(getUserId(req), req.params.id, req.body.status, req.body.clientDate);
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
      await budgetService.deleteIncome(getUserId(req), req.params.id);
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
      const { label, amount, recurring, statementId, linkedLoanId } = req.body;
      const expense = await budgetService.createExpense(getUserId(req), req.params as YearMonth, {
        label,
        amount,
        recurring,
        statementId,
        linkedLoanId,
      });
      res.status(201).json({ expense });
    }),
  );

  app.patch(
    "/api/expenses/:id/status",
    isAuthenticated,
    validate("params", idParam),
    validate("body", statusBody),
    asyncRoute(async (req, res) => {
      await budgetService.setExpenseStatus(getUserId(req), req.params.id, req.body.status, req.body.clientDate);
      res.json({ message: "Status updated successfully" });
    }),
  );

  app.patch(
    "/api/expenses/:id",
    isAuthenticated,
    validate("params", idParam),
    validate("body", expenseBody),
    asyncRoute(async (req, res) => {
      await budgetService.updateExpense(getUserId(req), req.params.id, req.body);
      res.json({ message: "Expense updated successfully" });
    }),
  );

  app.delete(
    "/api/expenses/:id",
    isAuthenticated,
    validate("params", idParam),
    asyncRoute(async (req, res) => {
      await budgetService.deleteExpense(getUserId(req), req.params.id);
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
      await budgetService.resetCashOut(getUserId(req), req.params as YearMonth);
      res.json({ message: "Cash-out plan reset successfully" });
    }),
  );

  app.post(
    "/api/budgets/:year/:month/cash-out",
    isAuthenticated,
    validate("params", yearMonthParams),
    validate("body", cashOutBody),
    asyncRoute(async (req, res) => {
      await budgetService.applyCashOut(getUserId(req), req.params as YearMonth, req.body.withdrawals, req.body.clientDate);
      res.json({ message: "Cash-out plan applied successfully" });
    }),
  );

  // ------------------------------------------------------------------ next month
  app.post(
    "/api/budgets/:year/:month/create-next",
    isAuthenticated,
    validate("params", yearMonthParams),
    asyncRoute(async (req, res) => {
      const budget = await budgetService.createNextMonth(getUserId(req), req.params as YearMonth);
      res.status(201).json({ message: "Next month created successfully", budget });
    }),
  );
}
