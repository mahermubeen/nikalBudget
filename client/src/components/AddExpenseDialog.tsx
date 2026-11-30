// Add or edit an expense. A new expense can be a card bill (card + statement period) or a
// loan payment; the pickers are small components below, and the statements come from
// useCardStatements (audit findings F-001, F-027).
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatCurrency, parseAmount, plainAmount } from "@/lib/currency";
import { debtProgress, nextLoanPayment } from "@/lib/debt";
import { statementPeriodLabel, type CardStatement } from "@/lib/statements";
import { useCardStatements } from "@/hooks/useCardStatements";
import type { Expense, CreditCard, Loan } from "@shared/schema";

type NewExpense = { label: string; amount: string; recurring: boolean; statementId?: string; linkedLoanId?: string };

interface AddExpenseDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdd: (data: NewExpense) => void;
  onUpdate?: (id: string, data: { label: string; amount: string; recurring: boolean }) => void;
  initialData?: Expense | null;
  isPending?: boolean;
  cards?: CreditCard[];
  loans?: Loan[];
  currencyCode?: string;
  currentYear?: number;
  currentMonth?: number;
}

const NONE = "none";
const orNone = (id: string | undefined) => id ?? NONE;
const fromSelect = (value: string) => (value === NONE ? undefined : value);

/** The form's state and rules: what it starts with, what a loan fills in, when it can be sent. */
function useExpenseForm({ open, initialData, isPending, currentYear, currentMonth }: Pick<AddExpenseDialogProps, "open" | "initialData" | "isPending" | "currentYear" | "currentMonth">) {
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [recurring, setRecurring] = useState(false);
  const [cardId, setCardId] = useState<string | undefined>(undefined);
  const [loanId, setLoanId] = useState<string | undefined>(undefined);
  const now = new Date();
  const statements = useCardStatements(cardId, currentYear || now.getFullYear(), currentMonth || now.getMonth() + 1);

  // Fill the form when it opens: the expense being edited, or empty for a new one.
  // Card bills and loan links are chosen only when adding.
  useEffect(() => {
    if (!open) return;
    setLabel(initialData?.label ?? "");
    setAmount(initialData ? plainAmount(initialData.amount) : "");
    setRecurring(initialData?.recurring ?? false);
    setCardId(undefined);
    setLoanId(undefined);
  }, [open, initialData]);

  // Picking a loan fills in its next payment: the installment, or what's left if paid in one go.
  const pickLoan = (loan: Loan | undefined) => {
    setLoanId(loan?.id);
    if (!loan) return;
    setLabel(loan.name);
    setAmount(plainAmount(nextLoanPayment(loan)));
    setRecurring(Boolean(loan.installmentAmount)); // installments repeat monthly
  };

  const missingStatement = Boolean(cardId) && !statements.selectedId;
  const canSubmit = !isPending && Boolean(label.trim()) && Boolean(amount) && !missingStatement;
  const values = () => ({ label: label.trim(), amount, recurring });
  const newExpense = (): NewExpense => ({ ...values(), statementId: cardId ? statements.selectedId : undefined, linkedLoanId: loanId });

  return { label, setLabel, amount, setAmount, recurring, setRecurring, cardId, setCardId, loanId, pickLoan, statements, canSubmit, values, newExpense };
}

export function AddExpenseDialog({ open, onOpenChange, onAdd, onUpdate, initialData, isPending, cards = [], loans = [], currentYear, currentMonth, currencyCode = "PKR" }: AddExpenseDialogProps) {
  const form = useExpenseForm({ open, initialData, isPending, currentYear, currentMonth });
  const { label, setLabel, amount, setAmount, recurring, setRecurring, cardId, setCardId, loanId, pickLoan, statements, canSubmit } = form;
  const isEditMode = Boolean(initialData);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    if (initialData && onUpdate) onUpdate(initialData.id, form.values());
    else onAdd(form.newExpense());
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>{isEditMode ? "Edit Expense" : "Add Expense"}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="label">Label</Label>
              <Input id="label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g., Groceries, Rent" className="h-12" data-testid="input-expense-label" required />
            </div>

            <div className="space-y-2">
              <Label htmlFor="amount">Amount</Label>
              <Input
                id="amount"
                type="text"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(parseAmount(e.target.value))}
                placeholder="0"
                className="h-12 font-mono"
                data-testid="input-expense-amount"
                required
              />
            </div>

            {!isEditMode && cards.length > 0 && <CardPicker cards={cards} value={cardId} onChange={setCardId} />}
            {!isEditMode && loans.length > 0 && !cardId && <LoanPicker loans={loans} value={loanId} onChange={pickLoan} currencyCode={currencyCode} />}
            {!isEditMode && cardId && (
              <StatementPicker statements={statements.statements} loading={statements.loading} value={statements.selectedId} onChange={statements.setSelectedId} />
            )}

            <div className="flex items-center space-x-2">
              <Checkbox id="recurring" checked={recurring} onCheckedChange={(checked) => setRecurring(checked === true)} data-testid="checkbox-expense-recurring" />
              <Label htmlFor="recurring" className="font-normal cursor-pointer">
                Recurring (copies to next month)
              </Label>
            </div>
          </div>

          <DialogFooter className="flex flex-row justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isPending} className="h-12" data-testid="button-cancel-expense">
              Cancel
            </Button>
            <Button type="submit" disabled={!canSubmit} className="h-12" data-testid="button-submit-expense">
              {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {isEditMode ? "Update Expense" : "Add Expense"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CardPicker({ cards, value, onChange }: { cards: CreditCard[]; value: string | undefined; onChange: (id: string | undefined) => void }) {
  return (
    <div className="space-y-2">
      <Label htmlFor="card">Credit Card (Optional)</Label>
      <Select value={orNone(value)} onValueChange={(v) => onChange(fromSelect(v))}>
        <SelectTrigger id="card" className="h-12" data-testid="select-expense-card">
          <SelectValue placeholder="Select card if this is a card bill" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>None (Regular Expense)</SelectItem>
          {cards.map((card) => (
            <SelectItem key={card.id} value={card.id}>
              {card.nickname} {card.last4 ? `(••${card.last4})` : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">Select a card if this expense is a credit card bill payment</p>
    </div>
  );
}

function LoanPicker({ loans, value, onChange, currencyCode }: { loans: Loan[]; value: string | undefined; onChange: (loan: Loan | undefined) => void; currencyCode: string }) {
  const open = loans.filter((loan) => !debtProgress(loan.totalAmount, loan.paidAmount)?.isSettled);
  return (
    <div className="space-y-2">
      <Label htmlFor="loan">Loan (Optional)</Label>
      <Select value={orNone(value)} onValueChange={(v) => onChange(loans.find((l) => l.id === fromSelect(v)))}>
        <SelectTrigger id="loan" className="h-12" data-testid="select-expense-loan">
          <SelectValue placeholder="Select loan if this is a loan payment" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>None (Regular Expense)</SelectItem>
          {open.map((loan) => (
            <SelectItem key={loan.id} value={loan.id}>
              {loan.name} ({formatCurrency(nextLoanPayment(loan), currencyCode)})
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">Paying a loan here counts towards it once you mark the expense paid</p>
    </div>
  );
}

function StatementPicker({ statements, loading, value, onChange }: { statements: CardStatement[]; loading: boolean; value: string | undefined; onChange: (id: string) => void }) {
  return (
    <div className="space-y-2">
      <Label htmlFor="statement">
        Statement Period <span className="text-destructive">*</span>
      </Label>
      {loading ? (
        <div className="flex items-center justify-center h-12 border rounded-md" aria-label="Loading statements">
          <Loader2 className="h-4 w-4 animate-spin" />
        </div>
      ) : statements.length > 0 ? (
        <>
          <Select value={value || ""} onValueChange={onChange}>
            <SelectTrigger id="statement" className="h-12" data-testid="select-expense-statement">
              <SelectValue placeholder="Select statement period" />
            </SelectTrigger>
            <SelectContent>
              {statements.map((statement) => (
                <SelectItem key={statement.id} value={statement.id}>
                  {statementPeriodLabel(statement)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">Select which statement period this expense belongs to</p>
        </>
      ) : (
        <p className="text-sm text-muted-foreground p-3 border rounded-md">
          No statements found for this card. Please create a statement first or select a different month.
        </p>
      )}
    </div>
  );
}
