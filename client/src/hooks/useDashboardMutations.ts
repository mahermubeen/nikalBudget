// Every create, update, delete and reorder on the dashboard, in one place (audit finding F-013).
//
// Status toggles, deletes and reorders update this month's cached dashboard first (instant
// UI) and roll back if the server refuses; afterwards every cached dashboard is refreshed,
// since cards, loans and receivables appear in every month.
import { apiRequest } from "@/lib/queryClient";
import { localDateString } from "@/lib/dateUtils";
import { useApiMutation, toggleStatusIn, removeFrom, reorderIn } from "@/hooks/useApiMutation";
import type { LoanFormData } from "@/components/AddLoanDialog";
import type { ReceivableFormData } from "@/components/AddReceivableDialog";
import type { Income, Expense, CreditCard as Card, Loan, Receivable } from "@shared/schema";

/** What to do in the UI after a successful save (close a dialog, go to next month). */
export type DashboardCallbacks = Record<
  "income" | "expense" | "card" | "loan" | "receivable" | "receive" | "cashOutPlanner" | "cashOutHistory" | "nextMonth",
  () => void
>;

export function useDashboardMutations(year: number, month: number, done: DashboardCallbacks) {
  const dashboardKey = ["/api/dashboard", year, month] as const;
  const allDashboards = ['/api/dashboard'] as const;
  const order = (items: { id: string }[]) => ({ items: items.map((item, index) => ({ id: item.id, displayOrder: index })) });

  const addIncome = useApiMutation<{ source: string; amount: string; recurring: boolean }>({
    request: (data) => apiRequest('POST', `/api/budgets/${year}/${month}/incomes`, data),
    invalidate: [allDashboards],
    onSuccess: () => done.income(),
    successToast: "Income added successfully",
    errorMessage: "Failed to add income",
  });

  const addExpense = useApiMutation<{ label: string; amount: string; recurring: boolean; statementId?: string; linkedLoanId?: string }>({
    request: (data) => apiRequest('POST', `/api/budgets/${year}/${month}/expenses`, data),
    invalidate: [allDashboards],
    onSuccess: () => done.expense(),
    successToast: "Expense added successfully",
    errorMessage: "Failed to add expense",
  });

  const addCard = useApiMutation<any>({
    request: (data) => apiRequest('POST', '/api/cards', data),
    invalidate: [allDashboards],
    onSuccess: () => done.card(),
    successToast: "Credit card added successfully",
    errorTitle: "Couldn't save card", // show the server's reason (e.g. due date too far)
    errorMessage: "Failed to add card",
  });

  const addLoan = useApiMutation<LoanFormData>({
    request: (data) => apiRequest('POST', '/api/loans', data),
    invalidate: [allDashboards],
    onSuccess: () => done.loan(),
    successToast: "Loan added successfully",
    errorMessage: "Failed to add loan",
  });

  const toggleIncomeStatus = useApiMutation<{ id: string; status: string }>({
    request: ({ id, status }) => apiRequest('PATCH', `/api/incomes/${id}/status`, { status: status === 'done' ? 'pending' : 'done', clientDate: localDateString() }),
    optimistic: { key: dashboardKey, update: toggleStatusIn('incomes') },
    invalidate: [allDashboards],
    errorMessage: "Failed to update status",
  });

  const updateIncome = useApiMutation<{ id: string; data: { source: string; amount: string; recurring: boolean } }>({
    request: ({ id, data }) => apiRequest('PATCH', `/api/incomes/${id}`, data),
    invalidate: [allDashboards],
    onSuccess: () => done.income(),
    successToast: "Income updated successfully",
    errorMessage: "Failed to update income",
  });

  const deleteIncome = useApiMutation<string>({
    request: (id) => apiRequest('DELETE', `/api/incomes/${id}`),
    optimistic: { key: dashboardKey, update: removeFrom('incomes') },
    invalidate: [allDashboards],
    successToast: "Income deleted successfully",
    errorMessage: "Failed to delete income",
  });

  const reorderIncomes = useApiMutation<Income[]>({
    request: (items) => apiRequest('POST', '/api/incomes/reorder', order(items)),
    optimistic: { key: dashboardKey, update: reorderIn('incomes') },
    invalidate: [allDashboards],
    errorMessage: "Failed to reorder incomes",
  });

  const toggleExpenseStatus = useApiMutation<{ id: string; status: string }>({
    request: ({ id, status }) => apiRequest('PATCH', `/api/expenses/${id}/status`, { status: status === 'done' ? 'pending' : 'done', clientDate: localDateString() }),
    optimistic: { key: dashboardKey, update: toggleStatusIn('expenses') },
    invalidate: [allDashboards], // card limits and loan paid totals move too
    errorTitle: "Cannot mark as paid", // e.g. not enough received balance for a card bill
    errorMessage: "Failed to update status",
  });

  const updateExpense = useApiMutation<{ id: string; data: { label: string; amount: string; recurring: boolean } }>({
    request: ({ id, data }) => apiRequest('PATCH', `/api/expenses/${id}`, data),
    invalidate: [allDashboards],
    onSuccess: () => done.expense(),
    successToast: "Expense updated successfully",
    errorMessage: "Failed to update expense",
  });

  const deleteExpense = useApiMutation<string>({
    request: (id) => apiRequest('DELETE', `/api/expenses/${id}`),
    optimistic: { key: dashboardKey, update: removeFrom('expenses') },
    invalidate: [allDashboards],
    successToast: "Expense deleted successfully",
    errorMessage: "Failed to delete expense",
  });

  const reorderExpenses = useApiMutation<Expense[]>({
    request: (items) => apiRequest('POST', '/api/expenses/reorder', order(items)),
    optimistic: { key: dashboardKey, update: reorderIn('expenses') },
    invalidate: [allDashboards],
    errorMessage: "Failed to reorder expenses",
  });

  const updateCreditCard = useApiMutation<{ id: string; data: any }>({
    request: ({ id, data }) => apiRequest('PATCH', `/api/cards/${id}`, data),
    invalidate: [allDashboards],
    onSuccess: () => done.card(),
    successToast: "Credit card updated successfully",
    errorTitle: "Couldn't save card",
    errorMessage: "Failed to update card",
  });

  const deleteCreditCard = useApiMutation<string>({
    request: (id) => apiRequest('DELETE', `/api/cards/${id}`),
    optimistic: { key: dashboardKey, update: removeFrom('cards') },
    invalidate: [allDashboards],
    successToast: "Credit card deleted successfully",
    errorMessage: "Failed to delete card",
  });

  const reorderCards = useApiMutation<Card[]>({
    request: (items) => apiRequest('POST', '/api/cards/reorder', order(items)),
    optimistic: { key: dashboardKey, update: reorderIn('cards') },
    invalidate: [allDashboards],
    errorMessage: "Failed to reorder cards",
  });

  const updateLoan = useApiMutation<{ id: string; data: LoanFormData }>({
    request: ({ id, data }) => apiRequest('PATCH', `/api/loans/${id}`, data),
    invalidate: [allDashboards],
    onSuccess: () => done.loan(),
    successToast: "Loan updated successfully",
    errorMessage: "Failed to update loan",
  });

  const deleteLoan = useApiMutation<string>({
    request: (id) => apiRequest('DELETE', `/api/loans/${id}`),
    optimistic: { key: dashboardKey, update: removeFrom('loans') },
    invalidate: [allDashboards],
    successToast: "Loan deleted successfully",
    errorMessage: "Failed to delete loan",
  });

  const reorderLoans = useApiMutation<Loan[]>({
    request: (items) => apiRequest('POST', '/api/loans/reorder', order(items)),
    optimistic: { key: dashboardKey, update: reorderIn('loans') },
    invalidate: [allDashboards],
    errorMessage: "Failed to reorder loans",
  });

  const saveReceivable = useApiMutation<{ id?: string; data: ReceivableFormData }>({
    request: ({ id, data }) => (id ? apiRequest('PATCH', `/api/receivables/${id}`, data) : apiRequest('POST', '/api/receivables', data)),
    invalidate: [allDashboards],
    onSuccess: () => done.receivable(),
    successToast: "Saved",
    errorTitle: "Couldn't save",
    errorMessage: "Failed to save",
  });

  const deleteReceivable = useApiMutation<string>({
    request: (id) => apiRequest('DELETE', `/api/receivables/${id}`),
    optimistic: { key: dashboardKey, update: removeFrom('receivables') },
    invalidate: [allDashboards],
    successToast: "Deleted",
    errorMessage: "Failed to delete",
  });

  const reorderReceivables = useApiMutation<Receivable[]>({
    request: (items) => apiRequest('POST', '/api/receivables/reorder', order(items)),
    optimistic: { key: dashboardKey, update: reorderIn('receivables') },
    invalidate: [allDashboards],
    errorMessage: "Failed to reorder",
  });

  const receivePayment = useApiMutation<{ id: string; amount: string; addAsIncome: boolean }>({
    request: ({ id, amount, addAsIncome }) =>
      apiRequest('POST', `/api/receivables/${id}/payments`, { amount, addAsIncome, year, month, clientDate: localDateString() }),
    invalidate: [allDashboards],
    onSuccess: () => done.receive(),
    successToast: "Payment recorded",
    errorTitle: "Couldn't record payment",
    errorMessage: "Failed to record payment",
  });

  const applyCashOutPlan = useApiMutation<{ withdrawals: { cardId: string; amount: number }[]; balance: number }>({
    request: ({ withdrawals }) => apiRequest('POST', `/api/budgets/${year}/${month}/cash-out`, { withdrawals, clientDate: localDateString() }),
    invalidate: [allDashboards],
    onSuccess: () => done.cashOutPlanner(),
    successToast: "Cash-out plan applied successfully",
    errorMessage: "Failed to apply cash-out plan",
  });

  const resetCashOutPlan = useApiMutation<void>({
    request: () => apiRequest('DELETE', `/api/budgets/${year}/${month}/cash-out`),
    invalidate: [allDashboards],
    onSuccess: () => done.cashOutHistory(),
    successToast: "Cash-out plan reset successfully",
    errorMessage: "Failed to reset cash-out plan",
  });

  const createNextMonth = useApiMutation<void>({
    request: () => apiRequest('POST', `/api/budgets/${year}/${month}/create-next`),
    // The cached next-month query still says "doesn't exist": refetch budgets and statements.
    invalidate: [allDashboards],
    onSuccess: () => done.nextMonth(),
    successToast: "Next month created with recurring items",
    errorMessage: "Failed to create next month",
  });

  return { addIncome, addExpense, addCard, addLoan, toggleIncomeStatus, updateIncome, deleteIncome, reorderIncomes, toggleExpenseStatus, updateExpense, deleteExpense, reorderExpenses, updateCreditCard, deleteCreditCard, reorderCards, updateLoan, deleteLoan, reorderLoans, saveReceivable, deleteReceivable, reorderReceivables, receivePayment, applyCashOutPlan, resetCashOutPlan, createNextMonth };
}

export type DashboardMutations = ReturnType<typeof useDashboardMutations>;
