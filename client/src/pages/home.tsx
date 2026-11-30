import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { MonthSwitcher } from "@/components/MonthSwitcher";
import { KPICard } from "@/components/KPICard";
import { IncomeList } from "@/components/IncomeList";
import { ExpenseList } from "@/components/ExpenseList";
import { CardsList } from "@/components/CardsList";
import { LoansList } from "@/components/LoansList";
import { AddIncomeDialog } from "@/components/AddIncomeDialog";
import { AddExpenseDialog } from "@/components/AddExpenseDialog";
import { AddCardDialog } from "@/components/AddCardDialog";
import { AddLoanDialog, type LoanFormData } from "@/components/AddLoanDialog";
import { ReceivablesList } from "@/components/ReceivablesList";
import { AddReceivableDialog, type ReceivableFormData } from "@/components/AddReceivableDialog";
import { ReceivePaymentDialog } from "@/components/ReceivePaymentDialog";
import { CashOutPlanner } from "@/components/CashOutPlanner";
import { CashOutHistory } from "@/components/CashOutHistory";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useQuery } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { formatCurrency } from "@/lib/currency";
import { createDateString, localDateString } from "@/lib/dateUtils";
import { Loader2, TrendingDown, Wallet, CreditCard, Calculator, ArrowRight } from "lucide-react";
import { useApiMutation, toggleStatusIn, removeFrom, reorderIn } from "@/hooks/useApiMutation";
import type { Budget, Income, Expense, CreditCard as Card, Loan, Receivable } from "@shared/schema";

// Extended Expense type with dueDate field added by backend
interface ExpenseWithDueDate extends Expense {
  dueDate: string | null;
}

interface BudgetData {
  /** False when no budget row exists for the month yet (GET never creates one). */
  exists: boolean;
  budget: Budget | null;
  incomes: Income[];
  expenses: ExpenseWithDueDate[];
  cardStatements: any[];
  totals: {
    incomeTotal: number;
    cardsTotal: number;
    nonCardExpensesTotal: number;
    totalExpenses: number;
    afterCardPayments: number;
    balanceUsed: number;
    balance: number;
    need: number;
  };
}

interface CardsData {
  cards: Card[];
}

interface LoansData {
  loans: Loan[];
}

export default function Home() {
  const { user, isLoading: authLoading } = useAuth();
  const { toast } = useToast();

  // Current month state
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);

  // Dialog states
  const [showAddIncome, setShowAddIncome] = useState(false);
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [showAddCard, setShowAddCard] = useState(false);
  const [showAddLoan, setShowAddLoan] = useState(false);
  const [showCashOutPlanner, setShowCashOutPlanner] = useState(false);
  const [showCashOutHistory, setShowCashOutHistory] = useState(false);

  // Edit states - track which item is being edited
  const [editingIncome, setEditingIncome] = useState<Income | null>(null);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [editingCard, setEditingCard] = useState<Card | null>(null);
  const [editingLoan, setEditingLoan] = useState<Loan | null>(null);
  const [showAddReceivable, setShowAddReceivable] = useState(false);
  const [editingReceivable, setEditingReceivable] = useState<Receivable | null>(null);
  const [receivingFrom, setReceivingFrom] = useState<Receivable | null>(null);

  // Redirect to login if not authenticated
  useEffect(() => {
    if (!authLoading && !user) {
      toast({
        title: "Unauthorized",
        description: "You are logged out. Logging in again...",
        variant: "destructive",
      });
      setTimeout(() => {
        window.location.href = "/api/login";
      }, 500);
    }
  }, [user, authLoading, toast]);

  const currencyCode = user?.currencyCode || 'PKR';

  // Fetch budget data for current month
  const { data: budgetData, isLoading: budgetLoading } = useQuery<BudgetData>({
    queryKey: ['/api/budgets', year, month],
    enabled: !!user,
  });

  // Fetch credit cards
  const { data: cardsData } = useQuery<CardsData>({
    queryKey: ['/api/cards', year, month],
    queryFn: async () => {
      const res = await fetch(`/api/cards?year=${year}&month=${month}`, {
        credentials: 'include',
      });
      if (!res.ok) {
        throw new Error(`${res.status}: ${res.statusText}`);
      }
      return await res.json();
    },
    enabled: !!user,
  });

  // Fetch loans
  const { data: loansData } = useQuery<LoansData>({
    queryKey: ['/api/loans'],
    enabled: !!user,
  });

  const { data: receivablesData } = useQuery<{ receivables: Receivable[] }>({
    queryKey: ['/api/receivables'],
    enabled: !!user,
  });

  // Check if next month budget exists
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  const { data: nextMonthBudgetData } = useQuery<BudgetData>({
    queryKey: ['/api/budgets', nextYear, nextMonth],
    enabled: !!user,
    retry: false, // Don't retry if next month doesn't exist
  });

  // Warm the cache for the previous month so switching back is instant
  // (next month is already fetched above for the "Create next month" check).
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  useEffect(() => {
    if (user) queryClient.prefetchQuery({ queryKey: ['/api/budgets', prevYear, prevMonth] });
  }, [user, prevYear, prevMonth]);

  const incomes = budgetData?.incomes || [];
  const expenses = budgetData?.expenses || [];
  const totals = budgetData?.totals || {
    incomeTotal: 0,
    cardsTotal: 0,
    nonCardExpensesTotal: 0,
    totalExpenses: 0,
    afterCardPayments: 0,
    balanceUsed: 0,
    balance: 0,
    need: 0,
  };
  const cards = cardsData?.cards || [];
  const loans = loansData?.loans || [];
  const receivables = receivablesData?.receivables || [];

  // Calculate KPIs
  const incomeTotal = totals.incomeTotal;
  const cardsTotal = totals.cardsTotal;
  const nonCardExpensesTotal = totals.nonCardExpensesTotal;
  const totalExpenses = totals.totalExpenses;
  const afterCardPayments = totals.afterCardPayments;
  const balanceUsed = totals.balanceUsed;
  const balance = totals.balance;
  const need = totals.need;

  // Determine what type of expense the "need" is for
  // Mirrors computeTotals() in server/routes.ts
  const pendingCardBills = expenses
    .filter(exp => exp.kind === 'CARD_BILL' && exp.status === 'pending')
    .reduce((sum, exp) => sum + parseFloat(exp.amount || '0'), 0);


  // Determine if need is for card bills or non-card expenses
  const needIsForCards = pendingCardBills > 0 && balance < pendingCardBills;
  const expenseTypeText = needIsForCards ? 'card expenses' : 'non-card expenses';

  // Calculate actual total withdrawn from incomes for accuracy (fixes stale balanceUsed issue)
  const totalWithdrawn = incomes
    .filter(inc => inc.source.startsWith('Cash-out –'))
    .reduce((sum, inc) => sum + parseFloat(inc.amount), 0);

  // Month navigation
  const handlePreviousMonth = () => {
    if (month === 1) {
      setMonth(12);
      setYear(year - 1);
    } else {
      setMonth(month - 1);
    }
  };

  const handleNextMonth = () => {
    if (month === 12) {
      setMonth(1);
      setYear(year + 1);
    } else {
      setMonth(month + 1);
    }
  };

  const handleMonthYearChange = (newYear: number, newMonth: number) => {
    setYear(newYear);
    setMonth(newMonth);
  };

  // ------------------------------------------------------------------ mutations
  // Status toggles, deletes and reorders update the cache first (instant UI) and
  // roll back if the server refuses; the affected queries are then refetched for
  // server-computed totals and card limits.
  const budgetKey = ['/api/budgets', year, month] as const;
  const cardsKey = ['/api/cards', year, month] as const;
  const loansKey = ['/api/loans'] as const;
  const receivablesKey = ['/api/receivables'] as const;
  const order = (items: { id: string }[]) => ({ items: items.map((item, index) => ({ id: item.id, displayOrder: index })) });

  const addIncome = useApiMutation<{ source: string; amount: string; recurring: boolean }>({
    request: (data) => apiRequest('POST', `/api/budgets/${year}/${month}/incomes`, data),
    invalidate: [budgetKey],
    onSuccess: () => setShowAddIncome(false),
    successToast: "Income added successfully",
    errorMessage: "Failed to add income",
  });

  const addExpense = useApiMutation<{ label: string; amount: string; recurring: boolean; statementId?: string; linkedLoanId?: string }>({
    request: (data) => apiRequest('POST', `/api/budgets/${year}/${month}/expenses`, data),
    invalidate: [budgetKey, cardsKey],
    onSuccess: () => setShowAddExpense(false),
    successToast: "Expense added successfully",
    errorMessage: "Failed to add expense",
  });

  const addCard = useApiMutation<any>({
    request: (data) => apiRequest('POST', '/api/cards', data),
    invalidate: [cardsKey],
    onSuccess: () => setShowAddCard(false),
    successToast: "Credit card added successfully",
    errorTitle: "Couldn't save card", // show the server's reason (e.g. due date too far)
    errorMessage: "Failed to add card",
  });

  const addLoan = useApiMutation<LoanFormData>({
    request: (data) => apiRequest('POST', '/api/loans', data),
    invalidate: [loansKey, budgetKey],
    onSuccess: () => setShowAddLoan(false),
    successToast: "Loan added successfully",
    errorMessage: "Failed to add loan",
  });

  const toggleIncomeStatus = useApiMutation<{ id: string; status: string }>({
    request: ({ id, status }) => apiRequest('PATCH', `/api/incomes/${id}/status`, { status: status === 'done' ? 'pending' : 'done', clientDate: localDateString() }),
    optimistic: { key: budgetKey, update: toggleStatusIn('incomes') },
    invalidate: [budgetKey, cardsKey],
    errorMessage: "Failed to update status",
  });

  const updateIncome = useApiMutation<{ id: string; data: { source: string; amount: string; recurring: boolean } }>({
    request: ({ id, data }) => apiRequest('PATCH', `/api/incomes/${id}`, data),
    invalidate: [budgetKey],
    onSuccess: () => {
      setShowAddIncome(false);
      setEditingIncome(null);
    },
    successToast: "Income updated successfully",
    errorMessage: "Failed to update income",
  });

  const deleteIncome = useApiMutation<string>({
    request: (id) => apiRequest('DELETE', `/api/incomes/${id}`),
    optimistic: { key: budgetKey, update: removeFrom('incomes') },
    invalidate: [budgetKey, cardsKey],
    successToast: "Income deleted successfully",
    errorMessage: "Failed to delete income",
  });

  const reorderIncomes = useApiMutation<Income[]>({
    request: (items) => apiRequest('POST', '/api/incomes/reorder', order(items)),
    optimistic: { key: budgetKey, update: reorderIn('incomes') },
    invalidate: [budgetKey],
    errorMessage: "Failed to reorder incomes",
  });

  const toggleExpenseStatus = useApiMutation<{ id: string; status: string }>({
    request: ({ id, status }) => apiRequest('PATCH', `/api/expenses/${id}/status`, { status: status === 'done' ? 'pending' : 'done', clientDate: localDateString() }),
    optimistic: { key: budgetKey, update: toggleStatusIn('expenses') },
    invalidate: [budgetKey, cardsKey, loansKey], // card limits and loan paid totals move too
    errorTitle: "Cannot mark as paid", // e.g. not enough received balance for a card bill
    errorMessage: "Failed to update status",
  });

  const updateExpense = useApiMutation<{ id: string; data: { label: string; amount: string; recurring: boolean } }>({
    request: ({ id, data }) => apiRequest('PATCH', `/api/expenses/${id}`, data),
    invalidate: [budgetKey, cardsKey, loansKey],
    onSuccess: () => {
      setShowAddExpense(false);
      setEditingExpense(null);
    },
    successToast: "Expense updated successfully",
    errorMessage: "Failed to update expense",
  });

  const deleteExpense = useApiMutation<string>({
    request: (id) => apiRequest('DELETE', `/api/expenses/${id}`),
    optimistic: { key: budgetKey, update: removeFrom('expenses') },
    invalidate: [budgetKey, cardsKey, loansKey],
    successToast: "Expense deleted successfully",
    errorMessage: "Failed to delete expense",
  });

  const reorderExpenses = useApiMutation<Expense[]>({
    request: (items) => apiRequest('POST', '/api/expenses/reorder', order(items)),
    optimistic: { key: budgetKey, update: reorderIn('expenses') },
    invalidate: [budgetKey],
    errorMessage: "Failed to reorder expenses",
  });

  const updateCreditCard = useApiMutation<{ id: string; data: any }>({
    request: ({ id, data }) => apiRequest('PATCH', `/api/cards/${id}`, data),
    invalidate: [cardsKey],
    onSuccess: () => {
      setShowAddCard(false);
      setEditingCard(null);
    },
    successToast: "Credit card updated successfully",
    errorTitle: "Couldn't save card",
    errorMessage: "Failed to update card",
  });

  const deleteCreditCard = useApiMutation<string>({
    request: (id) => apiRequest('DELETE', `/api/cards/${id}`),
    optimistic: { key: cardsKey, update: removeFrom('cards') },
    invalidate: [cardsKey],
    successToast: "Credit card deleted successfully",
    errorMessage: "Failed to delete card",
  });

  const reorderCards = useApiMutation<Card[]>({
    request: (items) => apiRequest('POST', '/api/cards/reorder', order(items)),
    optimistic: { key: cardsKey, update: reorderIn('cards') },
    invalidate: [cardsKey],
    errorMessage: "Failed to reorder cards",
  });

  const updateLoan = useApiMutation<{ id: string; data: LoanFormData }>({
    request: ({ id, data }) => apiRequest('PATCH', `/api/loans/${id}`, data),
    invalidate: [loansKey, budgetKey],
    onSuccess: () => {
      setShowAddLoan(false);
      setEditingLoan(null);
    },
    successToast: "Loan updated successfully",
    errorMessage: "Failed to update loan",
  });

  const deleteLoan = useApiMutation<string>({
    request: (id) => apiRequest('DELETE', `/api/loans/${id}`),
    optimistic: { key: loansKey, update: removeFrom('loans') },
    invalidate: [loansKey],
    successToast: "Loan deleted successfully",
    errorMessage: "Failed to delete loan",
  });

  const reorderLoans = useApiMutation<Loan[]>({
    request: (items) => apiRequest('POST', '/api/loans/reorder', order(items)),
    optimistic: { key: loansKey, update: reorderIn('loans') },
    invalidate: [loansKey],
    errorMessage: "Failed to reorder loans",
  });

  const saveReceivable = useApiMutation<{ id?: string; data: ReceivableFormData }>({
    request: ({ id, data }) => (id ? apiRequest('PATCH', `/api/receivables/${id}`, data) : apiRequest('POST', '/api/receivables', data)),
    invalidate: [receivablesKey],
    onSuccess: () => {
      setShowAddReceivable(false);
      setEditingReceivable(null);
    },
    successToast: "Saved",
    errorTitle: "Couldn't save",
    errorMessage: "Failed to save",
  });

  const deleteReceivable = useApiMutation<string>({
    request: (id) => apiRequest('DELETE', `/api/receivables/${id}`),
    optimistic: { key: receivablesKey, update: removeFrom('receivables') },
    invalidate: [receivablesKey],
    successToast: "Deleted",
    errorMessage: "Failed to delete",
  });

  const reorderReceivables = useApiMutation<Receivable[]>({
    request: (items) => apiRequest('POST', '/api/receivables/reorder', order(items)),
    optimistic: { key: receivablesKey, update: reorderIn('receivables') },
    invalidate: [receivablesKey],
    errorMessage: "Failed to reorder",
  });

  const receivePayment = useApiMutation<{ id: string; amount: string; addAsIncome: boolean }>({
    request: ({ id, amount, addAsIncome }) =>
      apiRequest('POST', `/api/receivables/${id}/payments`, { amount, addAsIncome, year, month, clientDate: localDateString() }),
    invalidate: [receivablesKey, budgetKey],
    onSuccess: () => setReceivingFrom(null),
    successToast: "Payment recorded",
    errorTitle: "Couldn't record payment",
    errorMessage: "Failed to record payment",
  });

  const applyCashOutPlan = useApiMutation<{ withdrawals: { cardId: string; amount: number }[]; balance: number }>({
    request: ({ withdrawals }) => apiRequest('POST', `/api/budgets/${year}/${month}/cash-out`, { withdrawals, clientDate: localDateString() }),
    invalidate: [budgetKey, cardsKey],
    onSuccess: () => setShowCashOutPlanner(false),
    successToast: "Cash-out plan applied successfully",
    errorMessage: "Failed to apply cash-out plan",
  });

  const resetCashOutPlan = useApiMutation<void>({
    request: () => apiRequest('DELETE', `/api/budgets/${year}/${month}/cash-out`),
    invalidate: [budgetKey, cardsKey],
    onSuccess: () => setShowCashOutHistory(false),
    successToast: "Cash-out plan reset successfully",
    errorMessage: "Failed to reset cash-out plan",
  });

  const createNextMonth = useApiMutation<void>({
    request: () => apiRequest('POST', `/api/budgets/${year}/${month}/create-next`),
    // The cached next-month query still says "doesn't exist": refetch budgets and statements.
    invalidate: [['/api/budgets'], ['/api/cards']],
    onSuccess: () => handleNextMonth(),
    successToast: "Next month created with recurring items",
    errorMessage: "Failed to create next month",
  });

  const handleLogout = () => {
    window.location.href = '/api/logout';
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) return null;

  // Prepare card options for cash-out planner
  // Use cards directly with their available limits (not from statements)
  const cardOptions = cards
    .filter((card: Card) => card.availableLimit && parseFloat(card.availableLimit) > 0)
    .map((card: Card) => {
      // The card's due date in the viewed month (local date, clamped to short months).
      return {
        id: card.id,
        nickname: card.nickname,
        availableLimit: parseFloat(card.availableLimit || '0'),
        dueDate: createDateString(year, month, card.dueDay),
      };
    });

  return (
    <div className="min-h-screen flex flex-col">
      <Header onLogout={handleLogout} />

      <main className="flex-1 container mx-auto px-4 py-6 max-w-6xl">
        <MonthSwitcher
          year={year}
          month={month}
          onPrevious={handlePreviousMonth}
          onNext={handleNextMonth}
          onMonthYearChange={handleMonthYearChange}
        />

        {budgetLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : (
          <div className="space-y-6">
            {/* KPI Cards */}
            <div className={`grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3 ${
              // Show 6 columns when there are unpaid card expenses, otherwise 5
              expenses.some(exp => exp.kind === 'CARD_BILL' && exp.status === 'pending') ? 'xl:grid-cols-6' : 'xl:grid-cols-5'
              }`}>
              <KPICard
                label="Income"
                amount={formatCurrency(incomeTotal, currencyCode)}
                subtext={`${incomes.length} item${incomes.length !== 1 ? 's' : ''}`}
                icon={Wallet}
                variant="success"
                data-testid="kpi-income"
              />
              <KPICard
                label="Cards Total"
                amount={formatCurrency(cardsTotal, currencyCode)}
                subtext="Due this month"
                icon={CreditCard}
                data-testid="kpi-cards"
              />
              <KPICard
                label="Non-Card Expenses"
                amount={formatCurrency(nonCardExpensesTotal, currencyCode)}
                subtext="Regular expenses"
                icon={TrendingDown}
                data-testid="kpi-non-card"
              />
              <KPICard
                label="Total Expenses"
                amount={formatCurrency(totalExpenses, currencyCode)}
                subtext="Cards + Non-Cards"
                icon={TrendingDown}
                variant="danger"
                data-testid="kpi-total-expenses"
              />
              {/* Show "After Cards" only when there are unpaid card expenses */}
              {expenses.some(exp => exp.kind === 'CARD_BILL' && exp.status === 'pending') && (
                <KPICard
                  label="After Cards"
                  amount={formatCurrency(afterCardPayments, currencyCode)}
                  subtext="Income - Cards"
                  variant={afterCardPayments >= 0 ? 'success' : 'danger'}
                  data-testid="kpi-after-cards"
                />
              )}
              <KPICard
                label="Balance"
                amount={formatCurrency(balance, currencyCode)}
                subtext="Account balance"
                icon={Wallet}
                variant={balance >= 0 ? 'success' : 'danger'}
                data-testid="kpi-balance"
              />
            </div>

            {/* Cash-Out Section - Show when there are cards with available limits */}
            {cardOptions.length > 0 && (
              <div className={`${need > 0 ? 'bg-yellow-500/10 border-yellow-500/30' : balanceUsed > 0 ? 'bg-green-500/10 border-green-500/30' : 'bg-blue-50 dark:bg-blue-950/20 border-blue-200 dark:border-blue-800'} border rounded-lg p-6`}>
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div>
                    {need > 0 ? (
                      <>
                        <h3 className="text-lg font-semibold">Cash-Out Needed</h3>
                        <p className="text-sm text-muted-foreground mt-1">
                          You need <span className="font-mono font-bold text-yellow-600 dark:text-yellow-500" data-testid="text-need-amount">
                            {formatCurrency(need, currencyCode)}
                          </span> to cover {expenseTypeText}
                        </p>
                      </>
                    ) : totalWithdrawn > 0 ? (
                      <>
                        <h3 className="text-lg font-semibold">Cash-Out Plan Active</h3>
                        <p className="text-sm text-muted-foreground mt-1">
                          Total withdrawn: <span className="font-mono font-bold text-green-600 dark:text-green-500">
                            {formatCurrency(totalWithdrawn, currencyCode)}
                          </span> from credit cards
                        </p>
                      </>
                    ) : (
                      <>
                        <h3 className="text-lg font-semibold">Cash-Out Manager</h3>
                        <p className="text-sm text-muted-foreground mt-1">
                          Withdraw cash from your credit cards when needed
                        </p>
                      </>
                    )}
                  </div>
                  <div className="flex gap-2 w-full sm:w-auto">
                    <Button
                      onClick={() => setShowCashOutHistory(true)}
                      variant="outline"
                      className="flex-1 sm:flex-initial h-12"
                      data-testid="button-open-history"
                    >
                      History
                    </Button>
                    <Button
                      onClick={() => setShowCashOutPlanner(true)}
                      className="flex-1 sm:flex-initial h-12"
                      data-testid="button-open-planner"
                    >
                      <Calculator className="mr-2 h-4 w-4" />
                      Plan Cash-Out
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* Income & Expenses */}
            <div className="grid lg:grid-cols-2 gap-6">
              <IncomeList
                incomes={incomes}
                currencyCode={currencyCode}
                onAdd={() => setShowAddIncome(true)}
                onToggleStatus={(id, status) => toggleIncomeStatus.mutate({ id, status })}
                onEdit={(income) => {
                  setEditingIncome(income as Income);
                  setShowAddIncome(true);
                }}
                onDelete={(id) => {
                  if (confirm('Are you sure you want to delete this income?')) {
                    deleteIncome.mutate(id);
                  }
                }}
                onReorder={(items) => reorderIncomes.mutate(items)}
                pendingStatusId={null}
                deletingId={deleteIncome.isPending ? deleteIncome.variables : null}
                isAnyMutationPending={updateIncome.isPending /* toggles, deletes and reorders are optimistic */}
              />

              <ExpenseList
                expenses={expenses}
                currencyCode={currencyCode}
                onAdd={() => setShowAddExpense(true)}
                onToggleStatus={(id, status) => toggleExpenseStatus.mutate({ id, status })}
                onEdit={(expense) => {
                  setEditingExpense(expense as Expense);
                  setShowAddExpense(true);
                }}
                onDelete={(id) => {
                  if (confirm('Are you sure you want to delete this expense?')) {
                    deleteExpense.mutate(id);
                  }
                }}
                onReorder={(items) => reorderExpenses.mutate(items)}
                pendingStatusId={null}
                deletingId={deleteExpense.isPending ? deleteExpense.variables : null}
                isAnyMutationPending={updateExpense.isPending /* toggles, deletes and reorders are optimistic */}
              />
            </div>

            {/* Cards & Loans */}
            <div className="grid lg:grid-cols-2 gap-6">
              <CardsList
                cards={cards}
                currencyCode={currencyCode}
                currentYear={year}
                currentMonth={month}
                onAdd={() => setShowAddCard(true)}
                onEdit={(card) => {
                  setEditingCard(card as Card);
                  setShowAddCard(true);
                }}
                onDelete={(id) => {
                  if (confirm('Are you sure you want to delete this credit card?')) {
                    deleteCreditCard.mutate(id);
                  }
                }}
                onReorder={(items) => reorderCards.mutate(items)}
              />

              <div className="space-y-6">
                <LoansList
                  loans={loans}
                  currencyCode={currencyCode}
                  onAdd={() => setShowAddLoan(true)}
                  onEdit={(loan) => {
                    setEditingLoan(loan);
                    setShowAddLoan(true);
                  }}
                  onDelete={(id) => {
                    if (confirm('Are you sure you want to delete this loan?')) {
                      deleteLoan.mutate(id);
                    }
                  }}
                  onReorder={(items) => reorderLoans.mutate(items)}
                />

                <ReceivablesList
                  receivables={receivables}
                  currencyCode={currencyCode}
                  onAdd={() => setShowAddReceivable(true)}
                  onEdit={(item) => {
                    setEditingReceivable(item);
                    setShowAddReceivable(true);
                  }}
                  onDelete={(id) => {
                    if (confirm('Delete this entry?')) deleteReceivable.mutate(id);
                  }}
                  onReorder={(items) => reorderReceivables.mutate(items)}
                  onReceive={setReceivingFrom}
                />
              </div>
            </div>

            {/* Create Next Month - only show once we know next month doesn't exist */}
            {nextMonthBudgetData?.exists === false && (
              <div className="flex justify-center">
                <Button
                  variant="outline"
                  onClick={() => createNextMonth.mutate()}
                  disabled={createNextMonth.isPending}
                  className="h-12"
                  data-testid="button-create-next-month"
                >
                  {createNextMonth.isPending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowRight className="mr-2 h-4 w-4" />
                  )}
                  Create Next Month
                </Button>
              </div>
            )}
          </div>
        )}
      </main>

      <Footer />

      {/* Dialogs */}
      <AddIncomeDialog
        open={showAddIncome}
        onOpenChange={(open) => {
          setShowAddIncome(open);
          if (!open) setEditingIncome(null);
        }}
        onAdd={(data) => addIncome.mutate(data)}
        onUpdate={(id, data) => updateIncome.mutate({ id, data })}
        initialData={editingIncome}
        isPending={addIncome.isPending || updateIncome.isPending}
      />

      <AddExpenseDialog
        open={showAddExpense}
        onOpenChange={(open) => {
          setShowAddExpense(open);
          if (!open) setEditingExpense(null);
        }}
        onAdd={(data) => addExpense.mutate(data)}
        onUpdate={(id, data) => updateExpense.mutate({ id, data })}
        initialData={editingExpense}
        isPending={addExpense.isPending || updateExpense.isPending}
        cards={cards}
        loans={loans}
        currentYear={year}
        currentMonth={month}
        currencyCode={currencyCode}
      />

      <AddCardDialog
        open={showAddCard}
        onOpenChange={(open) => {
          setShowAddCard(open);
          if (!open) setEditingCard(null);
        }}
        onAdd={(data) => addCard.mutate(data)}
        onUpdate={(id, data) => updateCreditCard.mutate({ id, data })}
        initialData={editingCard}
        isPending={addCard.isPending || updateCreditCard.isPending}
      />

      <AddReceivableDialog
        open={showAddReceivable}
        onOpenChange={(open) => {
          setShowAddReceivable(open);
          if (!open) setEditingReceivable(null);
        }}
        onSave={(data, id) => saveReceivable.mutate({ id, data })}
        initialData={editingReceivable}
        isPending={saveReceivable.isPending}
      />

      <ReceivePaymentDialog
        item={receivingFrom}
        onOpenChange={(open) => !open && setReceivingFrom(null)}
        onReceive={(id, data) => receivePayment.mutate({ id, ...data })}
        currencyCode={currencyCode}
        year={year}
        month={month}
        isPending={receivePayment.isPending}
      />

      <AddLoanDialog
        open={showAddLoan}
        onOpenChange={(open) => {
          setShowAddLoan(open);
          if (!open) setEditingLoan(null);
        }}
        onAdd={(data) => addLoan.mutate(data)}
        onUpdate={(id, data) => updateLoan.mutate({ id, data })}
        initialData={editingLoan}
        isPending={addLoan.isPending || updateLoan.isPending}
      />

      <CashOutPlanner
        open={showCashOutPlanner}
        onOpenChange={setShowCashOutPlanner}
        cards={cardOptions}
        need={need}
        maxBalance={afterCardPayments}
        currencyCode={currencyCode}
        onApply={(withdrawals, balance) => applyCashOutPlan.mutate({ withdrawals, balance })}
        isPending={applyCashOutPlan.isPending}
      />

      <CashOutHistory
        open={showCashOutHistory}
        onOpenChange={setShowCashOutHistory}
        balanceUsed={balanceUsed}
        currencyCode={currencyCode}
        onReset={() => resetCashOutPlan.mutate()}
        isPending={resetCashOutPlan.isPending}
        cards={cards}
        beforeBalance={afterCardPayments}
        incomes={incomes}
      />
    </div>
  );
}
