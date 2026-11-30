import { useMemo } from "react";
import type { Income } from "@shared/schema";
import { sumAmounts } from "@shared/money";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Plus, Pencil, Trash2, Loader2 } from "lucide-react";
import { formatCurrency } from "@/lib/currency";
import { formatDate } from "@/lib/dateUtils";
import { SortableList } from "./SortableList";
import { StatusBadge } from "./StatusBadge";
import { RecurringBadge } from "./RecurringBadge";

interface IncomeListProps {
  incomes: Income[];
  currencyCode: string;
  onAdd: () => void;
  onToggleStatus: (id: string, currentStatus: string) => void;
  onEdit: (income: Income) => void;
  onDelete: (id: string) => void;
  onReorder: (items: Income[]) => void;
  pendingStatusId?: string | null;
  deletingId?: string | null;
  isAnyMutationPending?: boolean;
}

type RowProps = Pick<IncomeListProps, "currencyCode" | "onToggleStatus" | "onEdit" | "onDelete" | "pendingStatusId" | "deletingId"> & {
  income: Income;
};

/** One income: a single responsive row (no separate mobile and desktop copies). */
function IncomeRow({ income, currencyCode, pendingStatusId, deletingId, onToggleStatus, onEdit, onDelete }: RowProps) {
  const deleting = deletingId === income.id;
  return (
    <div className="flex items-start gap-2 sm:gap-3" data-testid={`item-income-${income.id}`}>
      <div className="flex items-center justify-center h-5 w-5 mt-1 shrink-0">
        {pendingStatusId === income.id ? (
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
        ) : (
          <Checkbox
            checked={income.status === "done"}
            onCheckedChange={() => onToggleStatus(income.id, income.status)}
            className="h-5 w-5"
            aria-label={`Mark ${income.source} as ${income.status === "done" ? "pending" : "received"}`}
            data-testid={`checkbox-income-${income.id}`}
          />
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-medium break-words" data-testid={`text-income-source-${income.id}`}>
            {income.source}
          </span>
          {income.recurring && <RecurringBadge />}
        </div>
        <div className="flex items-center gap-2 mt-1 flex-wrap">
          <StatusBadge status={income.status as "pending" | "done"} />
          {income.paidDate && (
            <span className="text-xs text-muted-foreground" data-testid={`text-income-paid-date-${income.id}`}>
              Paid: {formatDate(income.paidDate)}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3 shrink-0">
        <div className="font-mono font-semibold text-success text-sm sm:text-base whitespace-nowrap" data-testid={`text-income-amount-${income.id}`}>
          {formatCurrency(income.amount, currencyCode)}
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-10 w-10 sm:h-8 sm:w-8"
            onClick={() => onEdit(income)}
            disabled={deleting}
            aria-label={`Edit ${income.source}`}
            data-testid={`button-edit-income-${income.id}`}
          >
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-10 w-10 sm:h-8 sm:w-8 text-destructive hover:text-destructive"
            onClick={() => onDelete(income.id)}
            disabled={deleting}
            aria-label={`Delete ${income.source}`}
            data-testid={`button-delete-income-${income.id}`}
          >
            {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function IncomeList({ incomes, currencyCode, onAdd, onToggleStatus, onEdit, onDelete, onReorder, pendingStatusId, deletingId, isAnyMutationPending }: IncomeListProps) {
  const total = useMemo(() => sumAmounts(incomes), [incomes]);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
        <div>
          <CardTitle className="text-lg leading-7">Income</CardTitle>
          <p className="text-sm text-muted-foreground mt-1">
            Total:{" "}
            <span className="font-mono font-semibold" data-testid="text-income-total">
              {formatCurrency(total, currencyCode)}
            </span>
          </p>
        </div>
        <Button size="icon" onClick={onAdd} aria-label="Add income" data-testid="button-add-income">
          <Plus className="h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent>
        {incomes.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">No income items yet. Add your first one!</p>
        ) : (
          <div className="relative">
            {isAnyMutationPending && <div className="absolute inset-0 bg-background/50 z-10 rounded-lg" />}
            <SortableList
              items={incomes}
              onReorder={onReorder}
              renderItem={(income) => (
                <IncomeRow
                  income={income}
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
