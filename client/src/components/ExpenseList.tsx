import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Plus, CreditCard, DollarSign, Pencil, Trash2, Loader2 } from "lucide-react";
import { formatCurrency } from "@/lib/currency";
import { formatDate } from "@/lib/dateUtils";
import { sumAmounts } from "@shared/money";
import type { Expense as ExpenseRecord } from "@shared/schema";
import { SortableList } from "./SortableList";
import { StatusBadge } from "./StatusBadge";
import { RecurringBadge } from "./RecurringBadge";

/** An expense as the dashboard returns it: card bills and loan payments carry a due date. */
type Expense = ExpenseRecord & { dueDate: string | null };

interface ExpenseListProps {
  expenses: Expense[];
  currencyCode: string;
  onAdd: () => void;
  onToggleStatus: (id: string, currentStatus: string) => void;
  onEdit: (expense: Expense) => void;
  onDelete: (id: string) => void;
  onReorder: (items: Expense[]) => void;
  pendingStatusId?: string | null;
  deletingId?: string | null;
  isAnyMutationPending?: boolean;
}

type RowProps = Pick<ExpenseListProps, "currencyCode" | "onToggleStatus" | "onEdit" | "onDelete" | "pendingStatusId" | "deletingId"> & {
  expense: Expense;
};

function KindBadge({ kind }: { kind: string }) {
  if (kind === "CARD_BILL") {
    return (
      <Badge variant="outline" className="text-xs gap-1">
        <CreditCard className="h-3 w-3" />
        Card
      </Badge>
    );
  }
  if (kind === "LOAN") {
    return (
      <Badge variant="outline" className="text-xs gap-1">
        <DollarSign className="h-3 w-3" />
        Loan
      </Badge>
    );
  }
  return null;
}

/** One expense: a single responsive row (no separate mobile and desktop copies). */
function ExpenseRow({ expense, currencyCode, pendingStatusId, deletingId, onToggleStatus, onEdit, onDelete }: RowProps) {
  const deleting = deletingId === expense.id;
  const showsDueDate = expense.dueDate && (expense.kind === "CARD_BILL" || expense.kind === "LOAN");

  return (
    <div className="flex items-start gap-2 sm:gap-3">
      <div className="flex items-center justify-center h-5 w-5 mt-1 shrink-0">
        {pendingStatusId === expense.id ? (
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
        ) : (
          <Checkbox
            checked={expense.status === "done"}
            onCheckedChange={() => onToggleStatus(expense.id, expense.status)}
            className="h-5 w-5"
            aria-label={`Mark ${expense.label} as ${expense.status === "done" ? "pending" : "paid"}`}
            data-testid={`checkbox-expense-${expense.id}`}
          />
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-medium break-words" data-testid={`text-expense-label-${expense.id}`}>
            {expense.label}
          </span>
          {expense.recurring && <RecurringBadge />}
          <KindBadge kind={expense.kind} />
        </div>
        <div className="flex items-center gap-2 mt-1 flex-wrap">
          <StatusBadge status={expense.status as "pending" | "done"} />
          {showsDueDate && (
            <span className="text-xs text-muted-foreground" data-testid={`text-expense-due-date-${expense.id}`}>
              Due: {formatDate(expense.dueDate!)}
            </span>
          )}
          {expense.paidDate && (
            <span className="text-xs text-muted-foreground" data-testid={`text-expense-paid-date-${expense.id}`}>
              Paid: {formatDate(expense.paidDate)}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3 shrink-0">
        <div className="font-mono font-semibold text-destructive text-sm sm:text-base whitespace-nowrap" data-testid={`text-expense-amount-${expense.id}`}>
          {formatCurrency(expense.amount, currencyCode)}
        </div>
        <div className="flex items-center gap-1">
          {expense.kind === "REGULAR" && (
            <Button
              variant="ghost"
              size="icon"
              className="h-10 w-10 sm:h-8 sm:w-8"
              onClick={() => onEdit(expense)}
              disabled={deleting}
              aria-label={`Edit ${expense.label}`}
              data-testid={`button-edit-expense-${expense.id}`}
            >
              <Pencil className="h-4 w-4" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-10 w-10 sm:h-8 sm:w-8 text-destructive hover:text-destructive"
            onClick={() => onDelete(expense.id)}
            disabled={deleting}
            aria-label={`Delete ${expense.label}`}
            data-testid={`button-delete-expense-${expense.id}`}
          >
            {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function ExpenseList({ expenses, currencyCode, onAdd, onToggleStatus, onEdit, onDelete, onReorder, pendingStatusId, deletingId, isAnyMutationPending }: ExpenseListProps) {
  const totalPaid = useMemo(() => sumAmounts(expenses.filter((exp) => exp.status === "done")), [expenses]);
  const totalPending = useMemo(() => sumAmounts(expenses.filter((exp) => exp.status !== "done")), [expenses]);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
        <div>
          <CardTitle className="text-lg leading-7">Expenses</CardTitle>
          <div className="text-sm text-muted-foreground mt-1 flex flex-col sm:flex-row sm:gap-4">
            <span>
              Total Paid Expense:{" "}
              <span className="font-mono font-semibold" data-testid="text-expense-total-paid">
                {formatCurrency(totalPaid, currencyCode)}
              </span>
            </span>
            <span className="hidden sm:inline">|</span>
            <span>
              Total Pending Expense:{" "}
              <span className="font-mono font-semibold" data-testid="text-expense-total-pending">
                {formatCurrency(totalPending, currencyCode)}
              </span>
            </span>
          </div>
        </div>
        <Button size="icon" onClick={onAdd} aria-label="Add expense" data-testid="button-add-expense">
          <Plus className="h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent>
        {expenses.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">No expenses yet. Add your first one!</p>
        ) : (
          <div className="relative">
            {isAnyMutationPending && <div className="absolute inset-0 bg-background/50 z-10 rounded-lg" />}
            <SortableList
              items={expenses}
              onReorder={onReorder}
              renderItem={(expense) => (
                <ExpenseRow
                  expense={expense}
                  currencyCode={currencyCode}
                  pendingStatusId={pendingStatusId}
                  deletingId={deletingId}
                  onToggleStatus={onToggleStatus}
                  onEdit={onEdit}
                  onDelete={onDelete}
                />
              )}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
