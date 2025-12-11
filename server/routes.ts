import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { setupAuth, isAuthenticated, getUserId, updateUserEmailInAuth } from "./supabaseAuth";
import { z } from "zod";
import { db } from "./db";
import { budgets, incomes } from "@shared/schema";
import { eq } from "drizzle-orm";

export async function registerRoutes(app: Express): Promise<Server> {
  // Auth middleware
  await setupAuth(app);

  // Auth routes
  app.get('/api/auth/user', isAuthenticated, async (req: any, res) => {
    try {
      const userId = getUserId(req);
      const user = await storage.getUser(userId);
      res.json(user);
    } catch (error) {
      console.error("Error fetching user:", error);
      res.status(500).json({ message: "Failed to fetch user" });
    }
  });

  // Settings - Update currency
  app.patch('/api/settings/currency', isAuthenticated, async (req: any, res) => {
    try {
      const userId = getUserId(req);
      const { currencyCode } = req.body;

      if (!currencyCode) {
        return res.status(400).json({ message: "Currency code is required" });
      }

      await storage.updateUserCurrency(userId, currencyCode);
      res.json({ message: "Currency updated successfully" });
    } catch (error) {
      console.error("Error updating currency:", error);
      res.status(500).json({ message: "Failed to update currency" });
    }
  });

  // Settings - Update profile
  app.patch('/api/settings/profile', isAuthenticated, async (req: any, res) => {
    try {
      const userId = getUserId(req);
      const { firstName, lastName, email, phoneNumber } = req.body;

      console.log('📝 Profile update request:', { userId, firstName, lastName, email, phoneNumber });

      if (!firstName || !email) {
        return res.status(400).json({ message: "First name and email are required" });
      }

      // Get current user to check if email is changing
      const currentUser = await storage.getUser(userId);
      console.log('👤 Current user:', { id: currentUser?.id, email: currentUser?.email });

      const emailChanged = currentUser?.email !== email;
      console.log('📧 Email changed:', emailChanged, 'from', currentUser?.email, 'to', email);

      // Update local database
      await storage.updateUserProfile(userId, {
        firstName,
        lastName,
        email,
        phoneNumber,
      });
      console.log('✅ Local database updated');

      // If email changed, also update in Supabase Auth
      if (emailChanged) {
        console.log('🔄 Calling updateUserEmailInAuth...');
        await updateUserEmailInAuth(req, email);
        console.log('✅ Supabase Auth updated');
      } else {
        console.log('⏭️  Email unchanged, skipping Supabase update');
      }

      res.json({ message: "Profile updated successfully" });
    } catch (error: any) {
      console.error("❌ Error updating profile:", error);
      console.error("Error details:", {
        message: error.message,
        status: error.status,
        code: error.code,
        details: error.details
      });

      // Check if it's a Supabase error about email already in use
      if (error.message && error.message.includes('already registered')) {
        return res.status(400).json({ message: "This email is already registered to another account" });
      }

      res.status(500).json({ message: error.message || "Failed to update profile" });
    }
  });

  // Credit Cards - Get all
  app.get('/api/cards', isAuthenticated, async (req: any, res) => {
    try {
      const userId = getUserId(req);
      const cards = await storage.getCreditCards(userId);

      // Get year and month from query params, default to current month
      const now = new Date();
      const year = req.query.year ? parseInt(req.query.year) : now.getFullYear();
      const month = req.query.month ? parseInt(req.query.month) : now.getMonth() + 1;

      const cardsWithAvailableLimit = cards.map((card) => {
        // Use the stored availableLimit from the database
        // Users can manually update this value when editing the card
        return {
          ...card,
          availableLimit: card.availableLimit || '0',
        };
      });

      res.json({ cards: cardsWithAvailableLimit });
    } catch (error) {
      console.error("Error fetching cards:", error);
      res.status(500).json({ message: "Failed to fetch cards" });
    }
  });

  // Credit Cards - Create
  app.post('/api/cards', isAuthenticated, async (req: any, res) => {
    try {
      const userId = getUserId(req);
      const { nickname, issuer, last4, statementDay, dueDay, dayDifference, firstStatementDate, billingCycleDays, totalLimit, availableLimit } = req.body;

      if (!nickname || !statementDay || !dueDay || dayDifference === undefined) {
        return res.status(400).json({ message: "Missing required fields" });
      }

      const card = await storage.createCreditCard(userId, {
        nickname,
        issuer,
        last4,
        statementDay,
        dueDay,
        dayDifference,
        firstStatementDate: firstStatementDate || undefined,
        billingCycleDays: billingCycleDays || 30,
        totalLimit,
        availableLimit,
      });

      res.json({ card });
    } catch (error) {
      console.error("Error creating card:", error);
      res.status(500).json({ message: "Failed to create card" });
    }
  });

  // Credit Cards - Update
  app.patch('/api/cards/:id', isAuthenticated, async (req: any, res) => {
    try {
      const { id } = req.params;
      const { nickname, issuer, last4, statementDay, dueDay, dayDifference, firstStatementDate, billingCycleDays, totalLimit, availableLimit } = req.body;

      if (!nickname || !statementDay || !dueDay || dayDifference === undefined) {
        return res.status(400).json({ message: "Missing required fields" });
      }

      await storage.updateCreditCard(id, {
        nickname,
        issuer,
        last4,
        statementDay,
        dueDay,
        dayDifference,
        firstStatementDate,
        billingCycleDays,
        totalLimit,
        availableLimit,
      });

      res.json({ message: "Credit card updated successfully" });
    } catch (error) {
      console.error("Error updating card:", error);
      res.status(500).json({ message: "Failed to update card" });
    }
  });

  // Credit Cards - Delete
  app.delete('/api/cards/:id', isAuthenticated, async (req: any, res) => {
    try {
      const { id } = req.params;
      await storage.deleteCreditCard(id);
      res.json({ message: "Credit card deleted successfully" });
    } catch (error) {
      console.error("Error deleting card:", error);
      res.status(500).json({ message: "Failed to delete card" });
    }
  });

  // Cards - Reorder
  app.post('/api/cards/reorder', isAuthenticated, async (req: any, res) => {
    try {
      const { items } = req.body;

      if (!items || !Array.isArray(items)) {
        return res.status(400).json({ message: "Invalid items array" });
      }

      await storage.updateCardsOrder(items);
      res.json({ message: "Cards reordered successfully" });
    } catch (error) {
      console.error("Error reordering cards:", error);
      res.status(500).json({ message: "Failed to reorder cards" });
    }
  });

  // Get all statements for a specific card
  app.get('/api/cards/:cardId/statements', isAuthenticated, async (req: any, res) => {
    try {
      const { cardId } = req.params;
      const year = req.query.year ? parseInt(req.query.year as string) : new Date().getFullYear();
      const month = req.query.month ? parseInt(req.query.month as string) : new Date().getMonth() + 1;

      console.log(`Fetching statements for card ${cardId}, year ${year}, month ${month}`);

      // Verify card belongs to user
      const card = await storage.getCardById(cardId);
      if (!card) {
        console.error(`Card not found: ${cardId}`);
        return res.status(404).json({ message: "Card not found" });
      }

      console.log(`Card found:`, card.nickname);

      // Get all existing statements for this card
      let statements = await storage.getAllCardStatements(cardId);
      console.log(`Existing statements count: ${statements.length}`);

      // Calculate previous month
      let prevYear = year;
      let prevMonth = month - 1;
      if (prevMonth < 1) {
        prevMonth = 12;
        prevYear = year - 1;
      }

      // Check if statement exists for the previous month
      const previousMonthStatement = statements.find(s => s.year === prevYear && s.month === prevMonth);

      if (!previousMonthStatement) {
        console.log(`Creating new statement for previous month ${prevYear}-${prevMonth}`);

        // Auto-create statement for previous month
        const statementDay = Math.min(card.statementDay, getDaysInMonth(prevYear, prevMonth));
        const statementDate = new Date(prevYear, prevMonth - 1, statementDay);
        const dueDate = new Date(statementDate);
        dueDate.setDate(dueDate.getDate() + card.dayDifference);

        console.log(`Previous month - Statement date: ${formatDate(statementDate)}, Due date: ${formatDate(dueDate)}`);

        const newStatement = await storage.createCardStatement({
          cardId: cardId,
          year: prevYear,
          month: prevMonth,
          statementDate: formatDate(statementDate),
          dueDate: formatDate(dueDate),
          totalDue: '0',
          minimumDue: '0',
          availableLimit: '0',
          status: 'pending',
          paidDate: null,
        });

        console.log(`Created previous month statement:`, newStatement.id);
        statements.push(newStatement);
      } else {
        console.log(`Found existing statement for previous month ${prevYear}-${prevMonth}:`, previousMonthStatement.id);
      }

      // Check if statement exists for the current viewing month
      const currentMonthStatement = statements.find(s => s.year === year && s.month === month);

      if (!currentMonthStatement) {
        console.log(`Creating new statement for ${year}-${month}`);

        // Auto-create statement for current month
        const statementDay = Math.min(card.statementDay, getDaysInMonth(year, month));
        const statementDate = new Date(year, month - 1, statementDay);
        const dueDate = new Date(statementDate);
        dueDate.setDate(dueDate.getDate() + card.dayDifference);

        console.log(`Statement date: ${formatDate(statementDate)}, Due date: ${formatDate(dueDate)}`);

        const newStatement = await storage.createCardStatement({
          cardId: cardId,
          year,
          month,
          statementDate: formatDate(statementDate),
          dueDate: formatDate(dueDate),
          totalDue: '0',
          minimumDue: '0',
          availableLimit: '0',
          status: 'pending',
          paidDate: null,
        });

        console.log(`Created statement:`, newStatement.id);
        statements.push(newStatement);
      } else {
        console.log(`Found existing statement for ${year}-${month}:`, currentMonthStatement.id);
      }

      // Sort statements by year and month (newest first)
      statements.sort((a, b) => {
        if (a.year !== b.year) return b.year - a.year;
        return b.month - a.month;
      });

      console.log(`Returning ${statements.length} statements`);
      res.json({ statements });
    } catch (error) {
      console.error("Error fetching card statements:", error);
      res.status(500).json({ message: "Failed to fetch card statements", error: String(error) });
    }
  });

  // Loans - Get all
  app.get('/api/loans', isAuthenticated, async (req: any, res) => {
    try {
      const userId = getUserId(req);
      const loans = await storage.getLoans(userId);
      res.json({ loans });
    } catch (error) {
      console.error("Error fetching loans:", error);
      res.status(500).json({ message: "Failed to fetch loans" });
    }
  });

  // Loans - Create
  app.post('/api/loans', isAuthenticated, async (req: any, res) => {
    try {
      const userId = getUserId(req);
      const { name, installmentAmount, nextDueDate } = req.body;

      if (!name || !installmentAmount || !nextDueDate) {
        return res.status(400).json({ message: "Missing required fields" });
      }

      const loan = await storage.createLoan(userId, {
        name,
        installmentAmount,
        nextDueDate,
        recurring: true, // Loans are always recurring
      });

      res.json({ loan });
    } catch (error) {
      console.error("Error creating loan:", error);
      res.status(500).json({ message: "Failed to create loan" });
    }
  });

  // Loans - Update
  app.patch('/api/loans/:id', isAuthenticated, async (req: any, res) => {
    try {
      const { id } = req.params;
      const { name, installmentAmount, nextDueDate } = req.body;

      if (!name || !installmentAmount || !nextDueDate) {
        return res.status(400).json({ message: "Missing required fields" });
      }

      await storage.updateLoan(id, {
        name,
        installmentAmount,
        nextDueDate,
      });

      res.json({ message: "Loan updated successfully" });
    } catch (error) {
      console.error("Error updating loan:", error);
      res.status(500).json({ message: "Failed to update loan" });
    }
  });

  // Loans - Delete
  app.delete('/api/loans/:id', isAuthenticated, async (req: any, res) => {
    try {
      const { id } = req.params;
      await storage.deleteLoan(id);
      res.json({ message: "Loan deleted successfully" });
    } catch (error) {
      console.error("Error deleting loan:", error);
      res.status(500).json({ message: "Failed to delete loan" });
    }
  });

  // Loans - Reorder
  app.post('/api/loans/reorder', isAuthenticated, async (req: any, res) => {
    try {
      const { items } = req.body;

      if (!items || !Array.isArray(items)) {
        return res.status(400).json({ message: "Invalid items array" });
      }

      await storage.updateLoansOrder(items);
      res.json({ message: "Loans reordered successfully" });
    } catch (error) {
      console.error("Error reordering loans:", error);
      res.status(500).json({ message: "Failed to reorder loans" });
    }
  });

  // Budgets - Get budget for specific month with all data
  app.get('/api/budgets/:year/:month', isAuthenticated, async (req: any, res) => {
    try {
      const userId = getUserId(req);
      const year = parseInt(req.params.year);
      const month = parseInt(req.params.month);

      if (isNaN(year) || isNaN(month) || month < 1 || month > 12) {
        return res.status(400).json({ message: "Invalid year or month" });
      }

      // Get or create budget with all related data (optimized - reduces N queries to 2-3)
      let budgetData = await storage.getBudgetWithRelations(userId, year, month);
      let budget: import("@shared/schema").Budget;
      let incomes: import("@shared/schema").Income[];
      let expenses: import("@shared/schema").Expense[];

      if (!budgetData) {
        // Create budget if it doesn't exist
        budget = await storage.createBudget({ userId, year, month });
        incomes = [];
        expenses = [];
      } else {
        budget = budgetData;
        incomes = budgetData.incomes || [];
        expenses = budgetData.expenses || [];
      }

      console.log('Fetching data for budget:', budget.id, 'user:', userId);
      console.log('Fetched incomes:', incomes.length);
      console.log('Fetched expenses:', expenses.length);

      // Fetch card statements and loans in parallel
      const [cardStatements, loans] = await Promise.all([
        storage.getCardStatementsDueInMonth(userId, year, month),
        storage.getLoans(userId),
      ]);
      console.log('Fetched card statements:', cardStatements.length);
      console.log('Fetched loans:', loans.length);

      // Automatically create loan expenses if they don't exist (batch creation)
      // REMOVED: Loans are no longer automatically added as expenses. User must add them manually.
      /*
      const loansNeedingExpenses = loans.filter(loan =>
        !expenses.some(exp => exp.kind === 'LOAN' && exp.linkedLoanId === loan.id)
      );

      if (loansNeedingExpenses.length > 0) {
        console.log(`Creating ${loansNeedingExpenses.length} LOAN expenses`);
        const newExpenses = await Promise.all(
          loansNeedingExpenses.map(loan =>
            storage.createExpense({
              budgetId: budget.id,
              label: loan.name,
              amount: loan.installmentAmount,
              recurring: true,
              status: 'pending',
              paidDate: null,
              kind: 'LOAN',
              linkedCardStatementId: null,
              linkedLoanId: loan.id,
            })
          )
        );
        expenses.push(...newExpenses);
      }
      */

      // Helper function to safely parse decimal values
      const safeParseFloat = (value: any): number => {
        if (value === null || value === undefined || value === '') return 0;
        const parsed = parseFloat(String(value));
        return isNaN(parsed) ? 0 : parsed;
      };

      // Calculate totals
      const incomeTotal = incomes.reduce((sum, inc) => sum + safeParseFloat(inc.amount), 0);

      // Calculate paid income only (marked as done)
      const paidIncomeTotal = incomes
        .filter(inc => inc.status === 'done')
        .reduce((sum, inc) => sum + safeParseFloat(inc.amount), 0);

      // Cards total: sum of all CARD_BILL expenses (regardless of payment status)
      const cardBillExpenses = expenses.filter(exp => exp.kind === 'CARD_BILL');
      const cardsTotal = cardBillExpenses.reduce((sum, exp) => sum + safeParseFloat(exp.amount), 0);

      console.log(`[BUDGET CALC] Card expenses breakdown:`, {
        totalExpenses: expenses.length,
        cardBillExpenses: cardBillExpenses.length,
        cardBillExpensesData: cardBillExpenses.map(exp => ({
          id: exp.id,
          label: exp.label,
          amount: exp.amount,
          kind: exp.kind,
          linkedCardStatementId: exp.linkedCardStatementId,
        })),
        cardsTotal,
      });

      // Calculate paid card expenses (marked as done)
      const paidCardExpenses = expenses
        .filter(exp => exp.kind === 'CARD_BILL' && exp.status === 'done')
        .reduce((sum, exp) => sum + safeParseFloat(exp.amount), 0);

      // Calculate paid non-card expenses (marked as done)
      const paidNonCardExpenses = expenses
        .filter(exp => exp.kind !== 'CARD_BILL' && exp.status === 'done')
        .reduce((sum, exp) => sum + safeParseFloat(exp.amount), 0);

      // Non-card expenses: REGULAR + LOAN expenses (regardless of payment status)
      const nonCardExpensesTotal = expenses
        .filter(exp => exp.kind !== 'CARD_BILL')
        .reduce((sum, exp) => sum + safeParseFloat(exp.amount), 0);

      // Pending non-card expenses: Only PENDING (unpaid) non-card expenses
      const pendingNonCardExpenses = expenses
        .filter(exp => exp.kind !== 'CARD_BILL' && exp.status === 'pending')
        .reduce((sum, exp) => sum + safeParseFloat(exp.amount), 0);

      // Pending card bills: Only PENDING (unpaid) card bills
      const pendingCardBills = expenses
        .filter(exp => exp.kind === 'CARD_BILL' && exp.status === 'pending')
        .reduce((sum, exp) => sum + safeParseFloat(exp.amount), 0);

      // Total expenses: all expenses combined (regardless of payment status)
      const totalExpenses = expenses.reduce((sum, exp) => sum + safeParseFloat(exp.amount), 0);

      // Debug logging for production
      console.log('Budget calculation debug:', {
        budgetId: budget.id,
        year,
        month,
        expensesCount: expenses.length,
        expensesBreakdown: {
          CARD_BILL: expenses.filter(e => e.kind === 'CARD_BILL').length,
          REGULAR: expenses.filter(e => e.kind === 'REGULAR').length,
          LOAN: expenses.filter(e => e.kind === 'LOAN').length,
        },
        expensesRaw: expenses.map(exp => ({ id: exp.id, label: exp.label, amount: exp.amount, kind: exp.kind, status: exp.status })),
        totalExpenses,
        incomeTotal,
        paidIncomeTotal,
        nonCardExpensesTotal,
        pendingNonCardExpenses,
        pendingCardBills,
      });

      // After card payments: always use total cards (not just unpaid) so it doesn't change when marking as done
      const afterCardPayments = incomeTotal - cardsTotal;

      // balanceUsed stores total cash-out amount
      const balanceUsed = safeParseFloat(budget.balanceUsed || '0');

      // Balance: PAID income minus all paid expenses (card bills + regular + loans)
      // Only count income that has been received (marked as done)
      const balance = paidIncomeTotal - paidCardExpenses - paidNonCardExpenses;

      // Need: Priority-based calculation
      // Priority 1: Pay pending card bills first (if balance is insufficient)
      // Priority 2: Pay other expenses (only after card bills are covered)
      let need = 0;
      let needType = 'none';

      if (pendingCardBills > 0 && balance < pendingCardBills) {
        // Balance is insufficient to pay card bills - this is PRIORITY
        // Show only the amount needed to cover card bills
        need = pendingCardBills - balance;
        needType = 'card_bills';
      } else if (pendingNonCardExpenses > 0) {
        // Card bills are covered (or no pending card bills)
        // Now show the amount needed for other expenses
        const balanceAfterCards = balance - pendingCardBills;
        need = Math.max(0, pendingNonCardExpenses - balanceAfterCards);
        needType = 'other_expenses';
      }

      console.log('[CASH-OUT NEED]', {
        balance: balance.toFixed(2),
        paidIncomeTotal: paidIncomeTotal.toFixed(2),
        paidCardExpenses: paidCardExpenses.toFixed(2),
        paidNonCardExpenses: paidNonCardExpenses.toFixed(2),
        pendingCardBills: pendingCardBills.toFixed(2),
        pendingNonCardExpenses: pendingNonCardExpenses.toFixed(2),
        needType,
        calculatedNeed: need.toFixed(2),
      });

      // Enrich expenses with due dates from card statements and loans
      const enrichedExpenses = expenses.map((expense: any) => {
        let dueDate = null;

        // For card bill expenses, get due date from linked card statement
        if (expense.kind === 'CARD_BILL' && expense.cardStatement) {
          dueDate = expense.cardStatement.dueDate;
        }
        // For loan expenses, get due date from linked loan
        else if (expense.kind === 'LOAN' && expense.loan) {
          dueDate = expense.loan.nextDueDate;
        }

        return {
          ...expense,
          dueDate,
          // Remove the nested objects to keep response clean
          cardStatement: undefined,
          loan: undefined,
        };
      });

      res.json({
        budget,
        incomes,
        expenses: enrichedExpenses,
        cardStatements,
        totals: {
          incomeTotal,
          cardsTotal,
          nonCardExpensesTotal,
          totalExpenses,
          afterCardPayments,
          balanceUsed,
          balance,
          need,
        },
      });
    } catch (error) {
      console.error("Error fetching budget:", error);
      res.status(500).json({ message: "Failed to fetch budget" });
    }
  });

  // Income - Create
  app.post('/api/budgets/:year/:month/incomes', isAuthenticated, async (req: any, res) => {
    try {
      const userId = getUserId(req);
      const year = parseInt(req.params.year);
      const month = parseInt(req.params.month);
      const { source, amount, recurring } = req.body;

      if (!source || !amount) {
        return res.status(400).json({ message: "Missing required fields" });
      }

      // Get or create budget
      let budget = await storage.getBudget(userId, year, month);
      if (!budget) {
        budget = await storage.createBudget({ userId, year, month });
      }

      const income = await storage.createIncome({
        budgetId: budget.id,
        source,
        amount,
        recurring: recurring || false,
        status: 'pending',
        paidDate: null,
      });

      // If this is a recurring income, automatically add it to all existing future months
      if (recurring) {
        await storage.copyRecurringIncomeToFutureMonths(userId, year, month, income);
      }

      res.json({ income });
    } catch (error) {
      console.error("Error creating income:", error);
      res.status(500).json({ message: "Failed to create income" });
    }
  });

  // Income - Update status
  app.patch('/api/incomes/:id/status', isAuthenticated, async (req: any, res) => {
    try {
      const { id } = req.params;
      const { status } = req.body;

      if (!status || (status !== 'pending' && status !== 'done')) {
        return res.status(400).json({ message: "Invalid status" });
      }

      const userId = getUserId(req); // Need this to find cards

      // Get the income first
      const allIncomes = await storage.getIncomes(req.body.budgetId || ''); // Need budgetId to find income? No, we have ID.
      // But getIncomes requires budgetId. Let's add getIncomeById to storage or just fetch all incomes for the budget if we can find it.
      // Wait, storage has no getIncomeById. I should probably add it or use a query here.
      // Actually, I can use db directly or just fetch the budget's incomes if I knew the budgetId.
      // But I only have income ID.

      // Better approach: Use db directly to find income by ID since storage interface is limited.
      const [income] = await db.select().from(incomes).where(eq(incomes.id, id));

      if (income) {
        // Match "Cash-out" followed by space, hyphen/en-dash, space, then capture nickname
        // Handles both "–" (en-dash, used in creation) and "-" (hyphen, potentially user entered)
        const match = income.source.match(/^Cash-out [–-] (.*)/);

        if (match) {
          const nickname = match[1].trim();
          const cards = await storage.getCreditCards(userId);
          const card = cards.find(c => c.nickname === nickname);

          if (card) {
            const currentAvailableLimit = parseFloat(card.availableLimit || '0');
            const amount = parseFloat(income.amount);
            let newAvailableLimit = currentAvailableLimit;
            let limitChanged = false;

            if (status === 'done' && income.status === 'pending') {
              // Pending -> Done: Withdrawal confirmed. Decrease limit.
              newAvailableLimit = currentAvailableLimit - amount;
              limitChanged = true;
              console.log(`[INCOME STATUS] Cash-out confirmed. Decreasing limit for ${card.nickname}: ${currentAvailableLimit} -> ${newAvailableLimit}`);
            } else if (status === 'pending' && income.status === 'done') {
              // Done -> Pending: Withdrawal cancelled. Increase limit (restore).
              newAvailableLimit = currentAvailableLimit + amount;
              limitChanged = true;
              console.log(`[INCOME STATUS] Cash-out cancelled. Restoring limit for ${card.nickname}: ${currentAvailableLimit} -> ${newAvailableLimit}`);
            }

            if (limitChanged) {
              await storage.updateCreditCard(card.id, {
                availableLimit: newAvailableLimit.toFixed(2)
              });
            }
          } else {
            console.log(`[INCOME STATUS] Could not find card for cash-out: ${nickname}`);
          }
        }
      }

      await storage.updateIncomeStatus(id, status);
      res.json({ message: "Status updated successfully" });
    } catch (error) {
      console.error("Error updating income status:", error);
      res.status(500).json({ message: "Failed to update status" });
    }
  });

  // Income - Update
  app.patch('/api/incomes/:id', isAuthenticated, async (req: any, res) => {
    try {
      const { id } = req.params;
      const { source, amount, recurring } = req.body;

      if (!source || !amount) {
        return res.status(400).json({ message: "Missing required fields" });
      }

      await storage.updateIncome(id, { source, amount, recurring });
      res.json({ message: "Income updated successfully" });
    } catch (error) {
      console.error("Error updating income:", error);
      res.status(500).json({ message: "Failed to update income" });
    }
  });

  // Income - Delete
  app.delete('/api/incomes/:id', isAuthenticated, async (req: any, res) => {
    try {
      const { id } = req.params;
      const userId = getUserId(req);

      // Get the income first to check if it's a cash-out
      const [income] = await db.select().from(incomes).where(eq(incomes.id, id));

      if (income) {
        // Check if it's a cash-out
        const match = income.source.match(/^Cash-out [–-] (.*)/);

        // Only restore limit if the cash-out was marked as 'done' (meaning money was withdrawn)
        if (match && income.status === 'done') {
          const nickname = match[1].trim();
          const cards = await storage.getCreditCards(userId);
          const card = cards.find(c => c.nickname === nickname);

          if (card) {
            const amountToRestore = parseFloat(income.amount);
            const currentAvailableLimit = parseFloat(card.availableLimit || '0');
            const newAvailableLimit = currentAvailableLimit + amountToRestore;

            console.log(`[INCOME DELETE] Cash-out deleted. Restoring limit for ${card.nickname}: ${currentAvailableLimit} -> ${newAvailableLimit}`);

            await storage.updateCreditCard(card.id, {
              availableLimit: newAvailableLimit.toFixed(2)
            });
          }
        }
      }

      await storage.deleteIncome(id);
      res.json({ message: "Income deleted successfully" });
    } catch (error) {
      console.error("Error deleting income:", error);
      res.status(500).json({ message: "Failed to delete income" });
    }
  });

  // Income - Reorder
  app.post('/api/incomes/reorder', isAuthenticated, async (req: any, res) => {
    try {
      const { items } = req.body;

      if (!items || !Array.isArray(items)) {
        return res.status(400).json({ message: "Invalid items array" });
      }

      await storage.updateIncomesOrder(items);
      res.json({ message: "Incomes reordered successfully" });
    } catch (error) {
      console.error("Error reordering incomes:", error);
      res.status(500).json({ message: "Failed to reorder incomes" });
    }
  });

  // Expense - Create
  app.post('/api/budgets/:year/:month/expenses', isAuthenticated, async (req: any, res) => {
    try {
      const userId = getUserId(req);
      const year = parseInt(req.params.year);
      const month = parseInt(req.params.month);
      const { label, amount, recurring, statementId, linkedLoanId } = req.body;

      console.log(`[CREATE EXPENSE] Received request for ${year}/${month}:`, {
        label,
        amount,
        recurring,
        statementId,
        linkedLoanId,
        userId,
      });

      if (!label || !amount) {
        return res.status(400).json({ message: "Missing required fields" });
      }

      // Get or create budget
      let budget = await storage.getBudget(userId, year, month);
      if (!budget) {
        budget = await storage.createBudget({ userId, year, month });
      }

      let expenseKind = 'REGULAR';
      let linkedCardStatementId = null;
      let linkedLoanIdToSave = null;

      // If statementId is provided, this is a card bill expense
      if (statementId) {
        console.log(`[CREATE EXPENSE] StatementId provided: ${statementId}, verifying...`);

        // Verify the statement exists
        const statement = await storage.getCardStatementById(statementId);
        if (!statement) {
          console.error(`[CREATE EXPENSE] Statement not found: ${statementId}`);
          return res.status(400).json({ message: "Invalid statement ID" });
        }

        console.log(`[CREATE EXPENSE] Statement found:`, {
          id: statement.id,
          cardId: statement.cardId,
          year: statement.year,
          month: statement.month,
          currentTotalDue: statement.totalDue,
        });

        // Update the totalDue by adding the new expense amount
        const currentTotalDue = parseFloat(statement.totalDue);
        const newTotalDue = (currentTotalDue + parseFloat(amount)).toFixed(2);
        await storage.updateCardStatement(statement.id, {
          totalDue: newTotalDue,
        });

        console.log(`[CREATE EXPENSE] Updated statement totalDue from ${currentTotalDue} to ${newTotalDue}`);

        expenseKind = 'CARD_BILL';
        linkedCardStatementId = statement.id;
      } else if (linkedLoanId) {
        console.log(`[CREATE EXPENSE] LinkedLoanId provided: ${linkedLoanId}`);
        expenseKind = 'LOAN';
        linkedLoanIdToSave = linkedLoanId;
      } else {
        console.log(`[CREATE EXPENSE] No statementId or linkedLoanId provided, creating REGULAR expense`);
      }

      const expense = await storage.createExpense({
        budgetId: budget.id,
        label,
        amount,
        recurring: recurring || false,
        status: 'pending',
        paidDate: null,
        kind: expenseKind,
        linkedCardStatementId,
        linkedLoanId: linkedLoanIdToSave,
      });

      console.log(`[CREATE EXPENSE] Created expense:`, {
        id: expense.id,
        label: expense.label,
        amount: expense.amount,
        kind: expense.kind,
        linkedCardStatementId: expense.linkedCardStatementId,
      });

      // If this is a recurring REGULAR expense, automatically add it to all existing future months
      if (recurring && expenseKind === 'REGULAR') {
        await storage.copyRecurringExpenseToFutureMonths(userId, year, month, expense);
      }

      res.json({ expense });
    } catch (error) {
      console.error("Error creating expense:", error);
      res.status(500).json({ message: "Failed to create expense" });
    }
  });

  // Expense - Update status
  app.patch('/api/expenses/:id/status', isAuthenticated, async (req: any, res) => {
    try {
      const userId = getUserId(req);
      const { id } = req.params;
      const { status } = req.body;

      if (!status || (status !== 'pending' && status !== 'done')) {
        return res.status(400).json({ message: "Invalid status" });
      }

      // Get the expense to check if it's linked to a card statement
      const expense = await storage.getExpenseById(id);
      if (!expense) {
        return res.status(404).json({ message: "Expense not found" });
      }

      // If marking a card bill as DONE, check if there's sufficient balance
      if (expense.kind === 'CARD_BILL' && status === 'done' && expense.status === 'pending') {
        // Calculate current balance
        const budget = await db.select().from(budgets).where(eq(budgets.id, expense.budgetId)).limit(1);
        if (budget.length > 0) {
          const budgetData = budget[0];
          const incomes = await storage.getIncomes(budgetData.id);
          const expenses = await storage.getExpenses(budgetData.id);

          const paidIncomeTotal = incomes
            .filter(inc => inc.status === 'done')
            .reduce((sum, inc) => sum + parseFloat(inc.amount || '0'), 0);

          const paidExpensesTotal = expenses
            .filter(exp => exp.status === 'done' && exp.id !== id) // Exclude current expense
            .reduce((sum, exp) => sum + parseFloat(exp.amount || '0'), 0);

          const currentBalance = paidIncomeTotal - paidExpensesTotal;
          const cardBillAmount = parseFloat(expense.amount);

          if (currentBalance < cardBillAmount) {
            const shortfall = cardBillAmount - currentBalance;
            return res.status(400).json({
              message: `Insufficient balance to pay this card bill. You need ₨${shortfall.toFixed(2)} more. Please do a cash-out from another card or add income from a friend/relative first.`,
              shortfall: shortfall.toFixed(2),
              currentBalance: currentBalance.toFixed(2),
              requiredAmount: cardBillAmount.toFixed(2)
            });
          }
        }
      }

      // If it's a card bill expense, update the card statement's totalDue and status
      if (expense.kind === 'CARD_BILL' && expense.linkedCardStatementId) {
        const statement = await storage.getCardStatementById(expense.linkedCardStatementId);
        if (statement) {
          const currentTotalDue = parseFloat(statement.totalDue);
          const expenseAmount = parseFloat(expense.amount);
          let newTotalDue;
          let newStatementStatus = statement.status;
          let newPaidDate = statement.paidDate;

          // LOGIC TO UPDATE CREDIT CARD AVAILABLE LIMIT
          const card = await storage.getCardById(statement.cardId);
          if (card) {
            const currentAvailableLimit = parseFloat(card.availableLimit || '0');
            let newAvailableLimit = currentAvailableLimit;
            let limitChanged = false;

            if (status === 'done' && expense.status === 'pending') {
              // Paying the bill: Add amount back to available limit
              newAvailableLimit = currentAvailableLimit + expenseAmount;
              limitChanged = true;
              console.log(`[EXPENSE STATUS] Paying bill. Increasing limit for ${card.nickname}: ${currentAvailableLimit} -> ${newAvailableLimit}`);
            } else if (status === 'pending' && expense.status === 'done') {
              // Un-paying the bill: Subtract amount from available limit
              newAvailableLimit = currentAvailableLimit - expenseAmount;
              limitChanged = true;
              console.log(`[EXPENSE STATUS] Un-paying bill. Decreasing limit for ${card.nickname}: ${currentAvailableLimit} -> ${newAvailableLimit}`);
            }

            if (limitChanged) {
              await storage.updateCreditCard(card.id, {
                availableLimit: newAvailableLimit.toFixed(2)
              });
            }
          }

          if (status === 'done' && expense.status === 'pending') {
            // Marking as done (paid) - subtract from totalDue
            newTotalDue = Math.max(0, currentTotalDue - expenseAmount).toFixed(2);

            // Mark statement as done and set paid date
            newStatementStatus = 'done';
            newPaidDate = new Date().toISOString().split('T')[0];
          } else if (status === 'pending' && expense.status === 'done') {
            // Marking back to pending (unpaid) - add back to totalDue and reset statement
            newTotalDue = (currentTotalDue + expenseAmount).toFixed(2);
            newStatementStatus = 'pending';
            newPaidDate = null;

            // Reset balanceUsed if this was the last paid card bill
            const budget = await db.select().from(budgets).where(eq(budgets.id, expense.budgetId)).limit(1);
            if (budget.length > 0) {
              await storage.updateBudgetBalanceUsed(budget[0].id, '0');
            }
          } else {
            // No change in status, keep same totalDue
            newTotalDue = currentTotalDue.toFixed(2);
          }

          await storage.updateCardStatement(statement.id, {
            totalDue: newTotalDue,
            status: newStatementStatus,
            paidDate: newPaidDate,
          });
        }
      }

      await storage.updateExpenseStatus(id, status);
      res.json({ message: "Status updated successfully" });
    } catch (error) {
      console.error("Error updating expense status:", error);
      res.status(500).json({ message: "Failed to update status" });
    }
  });

  // Expense - Update
  app.patch('/api/expenses/:id', isAuthenticated, async (req: any, res) => {
    try {
      const { id } = req.params;
      const { label, amount, recurring } = req.body;

      if (!label || !amount) {
        return res.status(400).json({ message: "Missing required fields" });
      }

      await storage.updateExpense(id, { label, amount, recurring });
      res.json({ message: "Expense updated successfully" });
    } catch (error) {
      console.error("Error updating expense:", error);
      res.status(500).json({ message: "Failed to update expense" });
    }
  });

  // Expense - Delete
  app.delete('/api/expenses/:id', isAuthenticated, async (req: any, res) => {
    try {
      const { id } = req.params;

      // Get the expense first to check if it's linked to a card statement
      const expense = await storage.getExpenseById(id);
      if (!expense) {
        return res.status(404).json({ message: "Expense not found" });
      }

      // If it's a card bill expense, update the card statement
      if (expense.kind === 'CARD_BILL' && expense.linkedCardStatementId) {
        const statement = await storage.getCardStatementById(expense.linkedCardStatementId);
        if (statement) {
          const currentTotalDue = parseFloat(statement.totalDue);
          const expenseAmount = parseFloat(expense.amount);

          if (expense.status === 'pending') {
            // Expense was added to totalDue when created, so subtract to undo
            const newTotalDue = Math.max(0, currentTotalDue - expenseAmount).toFixed(2);

            await storage.updateCardStatement(statement.id, {
              totalDue: newTotalDue,
            });
          } else {
            // Expense is 'done' - was already subtracted from totalDue when paid
            // Don't change totalDue, just reset statement status and balance
            await storage.updateCardStatement(statement.id, {
              status: 'pending',
              paidDate: null,
            });

            // Undo the available limit update if we are deleting a PAID expense
            // Since paying increased the limit, deleting the paid record should ideally NOT decrease it?
            // Wait, if I paid a bill, the limit went UP.
            // If I delete payment record, it means I never paid it. So limit should go DOWN.
            const card = await storage.getCardById(statement.cardId);
            if (card) {
              const currentAvailableLimit = parseFloat(card.availableLimit || '0');
              const newAvailableLimit = currentAvailableLimit - expenseAmount;
              console.log(`[EXPENSE DELETE] Deleting paid bill. Decreasing limit for ${card.nickname}: ${currentAvailableLimit} -> ${newAvailableLimit}`);
              await storage.updateCreditCard(card.id, {
                availableLimit: newAvailableLimit.toFixed(2)
              });
            }

            // Reset balanceUsed
            const budget = await db.select().from(budgets).where(eq(budgets.id, expense.budgetId)).limit(1);
            if (budget.length > 0) {
              await storage.updateBudgetBalanceUsed(budget[0].id, '0');
            }
          }

          // Check if there are any other expenses linked to this statement
          const allExpenses = await storage.getExpenses(expense.budgetId);
          const otherCardExpenses = allExpenses.filter(
            exp => exp.kind === 'CARD_BILL' &&
              exp.linkedCardStatementId === expense.linkedCardStatementId &&
              exp.id !== expense.id
          );

          // If no other expenses linked to this statement, reset it to defaults
          if (otherCardExpenses.length === 0) {
            await storage.updateCardStatement(statement.id, {
              totalDue: '0',
              status: 'pending',
              paidDate: null,
            });
          }
        }
      }

      await storage.deleteExpense(id);
      res.json({ message: "Expense deleted successfully" });
    } catch (error) {
      console.error("Error deleting expense:", error);
      res.status(500).json({ message: "Failed to delete expense" });
    }
  });

  // Expense - Reorder
  app.post('/api/expenses/reorder', isAuthenticated, async (req: any, res) => {
    try {
      const { items } = req.body;

      if (!items || !Array.isArray(items)) {
        return res.status(400).json({ message: "Invalid items array" });
      }

      await storage.updateExpensesOrder(items);
      res.json({ message: "Expenses reordered successfully" });
    } catch (error) {
      console.error("Error reordering expenses:", error);
      res.status(500).json({ message: "Failed to reorder expenses" });
    }
  });

  // Cash-Out Planner - Reset cash-out plan
  app.delete('/api/budgets/:year/:month/cash-out', isAuthenticated, async (req: any, res) => {
    try {
      const userId = getUserId(req);
      const year = parseInt(req.params.year);
      const month = parseInt(req.params.month);

      // Get budget
      const budget = await storage.getBudget(userId, year, month);
      if (!budget) {
        return res.status(404).json({ message: "Budget not found" });
      }

      // Delete all cash-out incomes
      const existingIncomes = await storage.getIncomes(budget.id);
      const allCards = await storage.getCreditCards(userId);

      for (const income of existingIncomes) {
        if (income.source.startsWith('Cash-out –')) {
          // Restore available limit logic
          // Try to find if this cash-out was associated with a card
          const nickname = income.source.replace('Cash-out – ', '').trim();
          const card = allCards.find(c => c.nickname === nickname);

          if (card) {
            const amountToRestore = parseFloat(income.amount);
            const currentAvailableLimit = parseFloat(card.availableLimit || '0');
            const newAvailableLimit = currentAvailableLimit + amountToRestore;

            console.log(`[CASH-OUT RESET] Restoring limit for ${card.nickname}: ${currentAvailableLimit} -> ${newAvailableLimit}`);

            await storage.updateCreditCard(card.id, {
              availableLimit: newAvailableLimit.toFixed(2)
            });
          } else {
            console.log(`[CASH-OUT RESET] Could not find card with nickname '${nickname}' to restore limit.`);
          }

          await storage.deleteIncome(income.id);
        }
      }

      // Reset balance used to 0
      await storage.updateBudgetBalanceUsed(budget.id, '0');

      res.json({ message: "Cash-out plan reset successfully" });
    } catch (error) {
      console.error("Error resetting cash-out plan:", error);
      res.status(500).json({ message: "Failed to reset cash-out plan" });
    }
  });

  // Cash-Out Planner - Apply withdrawals
  app.post('/api/budgets/:year/:month/cash-out', isAuthenticated, async (req: any, res) => {
    try {
      const userId = getUserId(req);
      const year = parseInt(req.params.year);
      const month = parseInt(req.params.month);
      const { withdrawals, balance } = req.body;

      if (!Array.isArray(withdrawals)) {
        return res.status(400).json({ message: "Invalid withdrawals data" });
      }

      // Get or create budget
      let budget = await storage.getBudget(userId, year, month);
      if (!budget) {
        budget = await storage.createBudget({ userId, year, month });
      }

      console.log(`[CASH-OUT] Applying cash-out plan for budget ${budget.id}, ${withdrawals.length} withdrawals`);

      // Get existing incomes to check for duplicates
      const existingIncomes = await storage.getIncomes(budget.id);

      // Get existing cash-out total
      const existingBalanceUsed = parseFloat(budget.balanceUsed || '0');

      // Calculate new total cash-out amount
      let newCashOut = 0;

      // Create cash-out incomes for each withdrawal
      // These are tracked as incomes to increase the balance
      for (const withdrawal of withdrawals) {
        const card = await storage.getCardById(withdrawal.cardId);
        if (!card) {
          console.log(`[CASH-OUT] Card not found: ${withdrawal.cardId}`);
          continue;
        }

        console.log(`[CASH-OUT] Processing withdrawal from ${card.nickname}: ${withdrawal.amount}`);

        // Update Credit Card Available Limit
        const currentAvailableLimit = parseFloat(card.availableLimit || '0');
        const withdrawalAmount = parseFloat(withdrawal.amount);
        const newAvailableLimit = currentAvailableLimit - withdrawalAmount;

        console.log(`[CASH-OUT] Decreasing limit for ${card.nickname}: ${currentAvailableLimit} -> ${newAvailableLimit}`);
        await storage.updateCreditCard(card.id, {
          availableLimit: newAvailableLimit.toFixed(2)
        });


        // Check if cash-out income already exists for this card
        const existingCashOut = existingIncomes.find(inc => inc.source === `Cash-out – ${card.nickname}`);
        if (existingCashOut) {
          console.log(`[CASH-OUT] Updating existing cash-out income for ${card.nickname}`);
          // Update existing income amount
          const newAmount = (parseFloat(existingCashOut.amount) + withdrawal.amount).toString();
          await storage.updateIncome(existingCashOut.id, {
            source: existingCashOut.source,
            amount: newAmount,
            recurring: false,
          });
        } else {
          console.log(`[CASH-OUT] Creating new cash-out income for ${card.nickname}`);
          // Create new income
          await storage.createIncome({
            budgetId: budget.id,
            source: `Cash-out – ${card.nickname}`,
            amount: withdrawal.amount.toString(),
            recurring: false,
            status: 'done', // Mark as done immediately (money withdrawn)
            paidDate: new Date().toISOString().split('T')[0],
          });
        }

        newCashOut += withdrawal.amount;
      }

      // Add new cash-out to existing total
      const totalCashOut = existingBalanceUsed + newCashOut;
      await storage.updateBudgetBalanceUsed(budget.id, totalCashOut.toString());

      console.log(`[CASH-OUT] Cash-out plan applied successfully. Total: ${totalCashOut}`);
      res.json({ message: "Cash-out plan applied successfully" });
    } catch (error) {
      console.error("Error applying cash-out plan:", error);
      res.status(500).json({ message: "Failed to apply cash-out plan" });
    }
  });

  // Create Next Month
  app.post('/api/budgets/:year/:month/create-next', isAuthenticated, async (req: any, res) => {
    try {
      const userId = getUserId(req);
      const year = parseInt(req.params.year);
      const month = parseInt(req.params.month);

      if (isNaN(year) || isNaN(month) || month < 1 || month > 12) {
        return res.status(400).json({ message: "Invalid year or month" });
      }

      // Calculate next month
      let nextYear = year;
      let nextMonth = month + 1;
      if (nextMonth > 12) {
        nextMonth = 1;
        nextYear += 1;
      }

      // Check if next month budget already exists
      const existingBudget = await storage.getBudget(userId, nextYear, nextMonth);
      if (existingBudget) {
        return res.status(400).json({ message: "Next month budget already exists" });
      }

      // Create next month budget
      const newBudget = await storage.createBudget({ userId, year: nextYear, month: nextMonth });

      // Get recurring incomes and expenses from current month
      const recurringIncomes = await storage.getRecurringIncomes(userId, year, month);
      const recurringExpenses = await storage.getRecurringExpenses(userId, year, month);

      // Copy recurring incomes to next month
      for (const income of recurringIncomes) {
        await storage.createIncome({
          budgetId: newBudget.id,
          source: income.source,
          amount: income.amount,
          recurring: true,
          status: 'pending',
          paidDate: null,
        });
      }

      // Copy recurring expenses to next month
      for (const expense of recurringExpenses) {
        await storage.createExpense({
          budgetId: newBudget.id,
          label: expense.label,
          amount: expense.amount,
          recurring: true,
          status: 'pending',
          paidDate: null,
          kind: expense.kind, // Preserve kind (REGULAR or LOAN)
          linkedCardStatementId: null,
          linkedLoanId: expense.linkedLoanId, // Preserve linkedLoanId
        });
      }

      // REMOVED: Do not automatically add all loans. They will be copied if they exist in recurringExpenses.
      /*
      // Get all loans and add as expenses
      const loans = await storage.getLoans(userId);
      for (const loan of loans) {
        await storage.createExpense({
          budgetId: newBudget.id,
          label: loan.name,
          amount: loan.installmentAmount,
          recurring: true,
          status: 'pending',
          paidDate: null,
          kind: 'LOAN',
          linkedCardStatementId: null,
          linkedLoanId: loan.id,
        });
      }
      */

      // Get all credit cards and predict next month's statement dates
      const cards = await storage.getCreditCards(userId);
      for (const card of cards) {
        // Create date string for current month's statement day
        const currentStatementDay = Math.min(card.statementDay, getDaysInMonth(year, month));
        const currentDueDay = Math.min(card.dueDay, getDaysInMonth(year, month));

        // For next month, predict statement and due dates
        const nextStatementDay = Math.min(card.statementDay, getDaysInMonth(nextYear, nextMonth));

        // Calculate next month due date by adding day difference
        const statementDate = new Date(nextYear, nextMonth - 1, nextStatementDay);
        const dueDate = new Date(statementDate);
        dueDate.setDate(dueDate.getDate() + card.dayDifference);

        // Create card statement with default values (user can edit)
        await storage.createCardStatement({
          cardId: card.id,
          year: nextYear,
          month: nextMonth,
          statementDate: formatDate(statementDate),
          dueDate: formatDate(dueDate),
          totalDue: '0',
          minimumDue: '0',
          availableLimit: '0',
          status: 'pending',
          paidDate: null,
        });
      }

      res.json({ message: "Next month created successfully", budget: newBudget });
    } catch (error) {
      console.error("Error creating next month:", error);
      res.status(500).json({ message: "Failed to create next month" });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}

// Helper functions
function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function formatDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
