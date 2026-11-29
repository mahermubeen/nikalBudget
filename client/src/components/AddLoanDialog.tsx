import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Loader2, Landmark, User } from "lucide-react";
import { plainAmount } from "@/lib/currency";
import { MoneyField, DateField } from "@/components/FormFields";
import type { Loan } from "@shared/schema";

export type LoanFormData = {
  loanType: "BANK" | "PERSON";
  name: string;
  totalAmount?: string;
  paidAmount?: string;
  installmentAmount?: string;
  nextDueDate?: string;
};

interface AddLoanDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdd: (data: LoanFormData) => void;
  onUpdate?: (id: string, data: LoanFormData) => void;
  initialData?: Loan | null;
  isPending?: boolean;
}

/** Add or edit money the user owes: a bank installment loan, or a person. Everything but the name is optional. */
export function AddLoanDialog({ open, onOpenChange, onAdd, onUpdate, initialData, isPending }: AddLoanDialogProps) {
  const [loanType, setLoanType] = useState<"BANK" | "PERSON">("BANK");
  const [name, setName] = useState("");
  const [totalAmount, setTotalAmount] = useState("");
  const [paidAmount, setPaidAmount] = useState("");
  const [installmentAmount, setInstallmentAmount] = useState("");
  const [nextDueDate, setNextDueDate] = useState("");

  useEffect(() => {
    if (!open) return;
    setLoanType(initialData?.loanType === "PERSON" ? "PERSON" : "BANK");
    setName(initialData?.name ?? "");
    setTotalAmount(plainAmount(initialData?.totalAmount));
    // A paid amount of 0 shows as empty, so the optional field reads as skipped.
    setPaidAmount(Number(initialData?.paidAmount) ? plainAmount(initialData?.paidAmount) : "");
    setInstallmentAmount(plainAmount(initialData?.installmentAmount));
    setNextDueDate(initialData?.nextDueDate ?? "");
  }, [open, initialData]);

  const paidTooMuch = Boolean(totalAmount && paidAmount && Number(paidAmount) > Number(totalAmount));
  const isValid = name.trim().length > 0 && Boolean(totalAmount || installmentAmount) && !paidTooMuch;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) return;
    const data: LoanFormData = {
      loanType,
      name: name.trim(),
      // Empty strings clear a field when editing.
      totalAmount,
      paidAmount,
      installmentAmount,
      nextDueDate,
    };
    if (initialData && onUpdate) onUpdate(initialData.id, data);
    else onAdd(data);
  };

  const isPerson = loanType === "PERSON";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>{initialData ? "Edit Loan" : "Add Loan"}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <ToggleGroup
              type="single"
              value={loanType}
              onValueChange={(v) => v && setLoanType(v as "BANK" | "PERSON")}
              className="grid grid-cols-2 gap-2"
              aria-label="Loan type"
            >
              <ToggleGroupItem value="BANK" className="h-11 gap-2 border data-[state=on]:border-primary" data-testid="toggle-loan-bank">
                <Landmark className="h-4 w-4" /> Bank / installment
              </ToggleGroupItem>
              <ToggleGroupItem value="PERSON" className="h-11 gap-2 border data-[state=on]:border-primary" data-testid="toggle-loan-person">
                <User className="h-4 w-4" /> Person I owe
              </ToggleGroupItem>
            </ToggleGroup>

            <div className="space-y-2">
              <Label htmlFor="loan-name">{isPerson ? "Who do you owe?" : "Loan name"}</Label>
              <Input
                id="loan-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={isPerson ? "e.g., Chand bhai" : "e.g., Car loan, Faysal installment"}
                className="h-12"
                data-testid="input-loan-name"
                required
              />
            </div>

            <MoneyField id="loan-total" label="Total loan" value={totalAmount} onChange={setTotalAmount} optional={Boolean(installmentAmount)} />
            <MoneyField
              id="loan-paid"
              label="Already paid"
              value={paidAmount}
              onChange={setPaidAmount}
              optional
              hint={paidTooMuch ? "Can't be more than the total loan" : undefined}
            />
            <MoneyField
              id="loan-installment"
              label="Installment amount"
              value={installmentAmount}
              onChange={setInstallmentAmount}
              optional
              hint="Leave empty if you'll pay it back in one go"
            />
            <DateField id="loan-due" label="Next due date" value={nextDueDate} onChange={setNextDueDate} optional />

            {!totalAmount && !installmentAmount && (
              <p className="text-xs text-muted-foreground">Enter the total loan or an installment amount.</p>
            )}
          </div>

          <DialogFooter className="flex flex-row justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isPending} className="h-12">
              Cancel
            </Button>
            <Button type="submit" disabled={isPending || !isValid} className="h-12" data-testid="button-submit-loan">
              {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {initialData ? "Update Loan" : "Add Loan"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
