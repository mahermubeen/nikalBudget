// The month dashboard. Data, mutations and dialog state live in hooks
// (useDashboard, useDashboardMutations, useEditor); this file only composes them
// (audit finding F-013).
import { useState } from "react";
import { ArrowRight, Loader2 } from "lucide-react";
import { logout } from "@/lib/authUtils";
import { useRequireSignIn } from "@/hooks/useAuth";
import { useMonth } from "@/hooks/useMonth";
import { useDashboard, type ExpenseWithDueDate } from "@/hooks/useDashboard";
import { useDashboardMutations } from "@/hooks/useDashboardMutations";
import { useEditor } from "@/hooks/useEditor";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { MonthSwitcher } from "@/components/MonthSwitcher";
import { KpiGrid } from "@/components/dashboard/KpiGrid";
import { CashOutBanner } from "@/components/dashboard/CashOutBanner";
import { IncomeList } from "@/components/IncomeList";
import { ExpenseList } from "@/components/ExpenseList";
import { CardsList } from "@/components/CardsList";
import { LoansList } from "@/components/LoansList";
import { ReceivablesList } from "@/components/ReceivablesList";
import { AddIncomeDialog } from "@/components/AddIncomeDialog";
import { AddExpenseDialog } from "@/components/AddExpenseDialog";
import { AddCardDialog } from "@/components/AddCardDialog";
import { AddLoanDialog } from "@/components/AddLoanDialog";
import { AddReceivableDialog } from "@/components/AddReceivableDialog";
import { ReceivePaymentDialog } from "@/components/ReceivePaymentDialog";
import { CashOutPlanner } from "@/components/CashOutPlanner";
import { CashOutHistory } from "@/components/CashOutHistory";
import { Button } from "@/components/ui/button";
import type { Income, CreditCard as Card, Loan, Receivable } from "@shared/schema";

const confirmed = (question: string) => confirm(question);

export default function Home() {
  const { user, isLoading: authLoading } = useRequireSignIn();
  const month = useMonth();
  const dashboard = useDashboard(month.year, month.month, Boolean(user));
  const currencyCode = user?.currencyCode || "PKR";

  const incomeEditor = useEditor<Income>();
  const expenseEditor = useEditor<ExpenseWithDueDate>();
  const cardEditor = useEditor<Card>();
  const loanEditor = useEditor<Loan>();
  const receivableEditor = useEditor<Receivable>();
  const [receivingFrom, setReceivingFrom] = useState<Receivable | null>(null);
  const [plannerOpen, setPlannerOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const m = useDashboardMutations(month.year, month.month, {
    income: incomeEditor.close,
    expense: expenseEditor.close,
    card: cardEditor.close,
    loan: loanEditor.close,
    receivable: receivableEditor.close,
    receive: () => setReceivingFrom(null),
    cashOutPlanner: () => setPlannerOpen(false),
    cashOutHistory: () => setHistoryOpen(false),
    nextMonth: month.next,
  });

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }
  if (!user) return null;

  const { totals, incomes, expenses, cards, loans, receivables } = dashboard;

  return (
    <div className="min-h-screen flex flex-col">
      <Header onLogout={() => void logout()} />

      <main className="flex-1 container mx-auto px-4 py-6 max-w-6xl">
        <MonthSwitcher year={month.year} month={month.month} onPrevious={month.previous} onNext={month.next} onMonthYearChange={month.set} />

        {dashboard.isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : (
          <div className="space-y-6">
            <KpiGrid totals={totals} incomeCount={incomes.length} hasPendingCardBills={dashboard.hasPendingCardBills} currencyCode={currencyCode} />

            {dashboard.cashOutCards.length > 0 && (
              <CashOutBanner
                need={totals.need}
                needIsForCards={dashboard.needIsForCards}
                totalWithdrawn={dashboard.totalWithdrawn}
                balanceUsed={totals.balanceUsed}
                currencyCode={currencyCode}
                onOpenHistory={() => setHistoryOpen(true)}
                onOpenPlanner={() => setPlannerOpen(true)}
              />
            )}

            <div className="grid lg:grid-cols-2 gap-6">
              <IncomeList
                incomes={incomes}
                currencyCode={currencyCode}
                onAdd={incomeEditor.add}
                onToggleStatus={(id, status) => m.toggleIncomeStatus.mutate({ id, status })}
                onEdit={incomeEditor.edit}
                onDelete={(id) => confirmed("Are you sure you want to delete this income?") && m.deleteIncome.mutate(id)}
                onReorder={(items) => m.reorderIncomes.mutate(items)}
                pendingStatusId={null}
                deletingId={m.deleteIncome.isPending ? m.deleteIncome.variables : null}
                isAnyMutationPending={m.updateIncome.isPending /* toggles, deletes and reorders are optimistic */}
              />
              <ExpenseList
                expenses={expenses}
                currencyCode={currencyCode}
                onAdd={expenseEditor.add}
                onToggleStatus={(id, status) => m.toggleExpenseStatus.mutate({ id, status })}
                onEdit={expenseEditor.edit}
                onDelete={(id) => confirmed("Are you sure you want to delete this expense?") && m.deleteExpense.mutate(id)}
                onReorder={(items) => m.reorderExpenses.mutate(items)}
                pendingStatusId={null}
                deletingId={m.deleteExpense.isPending ? m.deleteExpense.variables : null}
                isAnyMutationPending={m.updateExpense.isPending}
              />
            </div>

            <div className="grid lg:grid-cols-2 gap-6">
              <CardsList
                cards={cards}
                currencyCode={currencyCode}
                currentYear={month.year}
                currentMonth={month.month}
                onAdd={cardEditor.add}
                onEdit={cardEditor.edit}
                onDelete={(id) => confirmed("Are you sure you want to delete this credit card?") && m.deleteCreditCard.mutate(id)}
                onReorder={(items) => m.reorderCards.mutate(items)}
              />
              <div className="space-y-6">
                <LoansList
                  loans={loans}
                  currencyCode={currencyCode}
                  onAdd={loanEditor.add}
                  onEdit={loanEditor.edit}
                  onDelete={(id) => confirmed("Are you sure you want to delete this loan?") && m.deleteLoan.mutate(id)}
                  onReorder={(items) => m.reorderLoans.mutate(items)}
                />
                <ReceivablesList
                  receivables={receivables}
                  currencyCode={currencyCode}
                  onAdd={receivableEditor.add}
                  onEdit={receivableEditor.edit}
                  onDelete={(id) => confirmed("Delete this entry?") && m.deleteReceivable.mutate(id)}
                  onReorder={(items) => m.reorderReceivables.mutate(items)}
                  onReceive={setReceivingFrom}
                />
              </div>
            </div>

            {/* Only once we know next month doesn't exist yet. */}
            {dashboard.loaded && !dashboard.nextMonthExists && (
              <div className="flex justify-center">
                <Button
                  variant="outline"
                  onClick={() => m.createNextMonth.mutate()}
                  disabled={m.createNextMonth.isPending}
                  className="h-12"
                  data-testid="button-create-next-month"
                >
                  {m.createNextMonth.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ArrowRight className="mr-2 h-4 w-4" />}
                  Create Next Month
                </Button>
              </div>
            )}
          </div>
        )}
      </main>

      <Footer />

      <AddIncomeDialog
        open={incomeEditor.open}
        onOpenChange={incomeEditor.onOpenChange}
        onAdd={(data) => m.addIncome.mutate(data)}
        onUpdate={(id, data) => m.updateIncome.mutate({ id, data })}
        initialData={incomeEditor.editing}
        isPending={m.addIncome.isPending || m.updateIncome.isPending}
      />
      <AddExpenseDialog
        open={expenseEditor.open}
        onOpenChange={expenseEditor.onOpenChange}
        onAdd={(data) => m.addExpense.mutate(data)}
        onUpdate={(id, data) => m.updateExpense.mutate({ id, data })}
        initialData={expenseEditor.editing}
        isPending={m.addExpense.isPending || m.updateExpense.isPending}
        cards={cards}
        loans={loans}
        currentYear={month.year}
        currentMonth={month.month}
        currencyCode={currencyCode}
      />
      <AddCardDialog
        open={cardEditor.open}
        onOpenChange={cardEditor.onOpenChange}
        onAdd={(data) => m.addCard.mutate(data)}
        onUpdate={(id, data) => m.updateCreditCard.mutate({ id, data })}
        initialData={cardEditor.editing}
        isPending={m.addCard.isPending || m.updateCreditCard.isPending}
      />
      <AddReceivableDialog
        open={receivableEditor.open}
        onOpenChange={receivableEditor.onOpenChange}
        onSave={(data, id) => m.saveReceivable.mutate({ id, data })}
        initialData={receivableEditor.editing}
        isPending={m.saveReceivable.isPending}
      />
      <ReceivePaymentDialog
        item={receivingFrom}
        onOpenChange={(open) => !open && setReceivingFrom(null)}
        onReceive={(id, data) => m.receivePayment.mutate({ id, ...data })}
        currencyCode={currencyCode}
        year={month.year}
        month={month.month}
        isPending={m.receivePayment.isPending}
      />
      <AddLoanDialog
        open={loanEditor.open}
        onOpenChange={loanEditor.onOpenChange}
        onAdd={(data) => m.addLoan.mutate(data)}
        onUpdate={(id, data) => m.updateLoan.mutate({ id, data })}
        initialData={loanEditor.editing}
        isPending={m.addLoan.isPending || m.updateLoan.isPending}
      />
      <CashOutPlanner
        open={plannerOpen}
        onOpenChange={setPlannerOpen}
        cards={dashboard.cashOutCards}
        need={totals.need}
        maxBalance={totals.afterCardPayments}
        currencyCode={currencyCode}
        onApply={(withdrawals, balance) => m.applyCashOutPlan.mutate({ withdrawals, balance })}
        isPending={m.applyCashOutPlan.isPending}
      />
      <CashOutHistory
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        balanceUsed={totals.balanceUsed}
        currencyCode={currencyCode}
        onReset={() => m.resetCashOutPlan.mutate()}
        isPending={m.resetCashOutPlan.isPending}
        cards={cards}
        beforeBalance={totals.afterCardPayments}
        incomes={incomes}
      />
    </div>
  );
}
