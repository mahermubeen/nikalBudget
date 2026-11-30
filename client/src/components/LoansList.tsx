import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Plus, Landmark, User, Pencil, Trash2 } from "lucide-react";
import { formatCurrency } from "@/lib/currency";
import { formatDate } from "@/lib/dateUtils";
import { debtProgress, nextLoanPayment } from "@/lib/debt";
import { SortableList } from "@/components/SortableList";
import { DebtProgress } from "@/components/DebtProgress";
import type { Loan } from "@shared/schema";

interface LoansListProps {
  loans: Loan[];
  currencyCode: string;
  onAdd: () => void;
  onEdit: (loan: Loan) => void;
  onDelete: (id: string) => void;
  onReorder: (items: Loan[]) => void;
}

/** Money the user owes: bank installment loans and people. */
export function LoansList({ loans, currencyCode, onAdd, onEdit, onDelete, onReorder }: LoansListProps) {
  // What's still owed; older loans without a total count their installment.
  const owed = loans.reduce((sum, loan) => {
    const progress = debtProgress(loan.totalAmount, loan.paidAmount);
    return sum + (progress ? progress.remaining : Number(loan.installmentAmount || 0));
  }, 0);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
        <div>
          <CardTitle className="text-lg leading-7">Loans</CardTitle>
          <p className="text-sm text-muted-foreground mt-1">
            You owe:{" "}
            <span className="font-mono font-semibold" data-testid="text-loans-total">
              {formatCurrency(owed, currencyCode)}
            </span>
          </p>
        </div>
        <Button size="icon" onClick={onAdd} data-testid="button-add-loan" aria-label="Add loan">
          <Plus className="h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent>
        {loans.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">No loans yet.</p>
        ) : (
          <SortableList
            items={loans}
            onReorder={onReorder}
            renderItem={(loan) => (
              <LoanRow loan={loan} currencyCode={currencyCode} onEdit={onEdit} onDelete={onDelete} />
            )}
          />
        )}
      </CardContent>
    </Card>
  );
}

function LoanRow({
  loan,
  currencyCode,
  onEdit,
  onDelete,
}: {
  loan: Loan;
  currencyCode: string;
  onEdit: (loan: Loan) => void;
  onDelete: (id: string) => void;
}) {
  const isPerson = loan.loanType === "PERSON";
  const Icon = isPerson ? User : Landmark;
  const progress = debtProgress(loan.totalAmount, loan.paidAmount);
  const next = nextLoanPayment(loan);

  return (
    <div className="flex items-start gap-3" data-testid={`item-loan-${loan.id}`}>
      <div className="h-9 w-9 rounded-lg bg-yellow-500/10 flex items-center justify-center shrink-0">
        <Icon className="h-4 w-4 text-yellow-600 dark:text-yellow-500" />
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="font-semibold wrap-break-word" data-testid={`text-loan-name-${loan.id}`}>
              {loan.name}
            </div>
            <div className="text-xs text-muted-foreground mt-0.5">
              {isPerson ? "Person I owe" : "Bank loan"}
              {loan.installmentAmount ? " · installments" : " · pay in one go"}
              {loan.nextDueDate && ` · due ${formatDate(loan.nextDueDate)}`}
            </div>
          </div>
          {!progress?.isSettled && (
            <div className="text-right shrink-0">
              <div className="font-mono font-semibold" data-testid={`text-loan-amount-${loan.id}`}>
                {formatCurrency(next, currencyCode)}
              </div>
              <div className="text-xs text-muted-foreground">{loan.installmentAmount ? "per installment" : "to pay"}</div>
            </div>
          )}
        </div>

        {progress && <DebtProgress progress={progress} verb="Paid" currencyCode={currencyCode} />}

        <div className="flex items-center gap-1 justify-end mt-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9"
            onClick={() => onEdit(loan)}
            data-testid={`button-edit-loan-${loan.id}`}
            aria-label={`Edit ${loan.name}`}
          >
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 text-destructive hover:text-destructive"
            onClick={() => onDelete(loan.id)}
            data-testid={`button-delete-loan-${loan.id}`}
            aria-label={`Delete ${loan.name}`}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
