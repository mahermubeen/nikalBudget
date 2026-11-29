import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Loader2 } from "lucide-react";
import { formatCurrency, plainAmount } from "@/lib/currency";
import { debtProgress } from "@/lib/debt";
import { formatMonthYear } from "@/lib/dateUtils";
import { MoneyField } from "@/components/FormFields";
import type { Receivable } from "@shared/schema";

interface ReceivePaymentDialogProps {
  item: Receivable | null;
  onOpenChange: (open: boolean) => void;
  onReceive: (id: string, data: { amount: string; addAsIncome: boolean }) => void;
  currencyCode: string;
  year: number;
  month: number;
  isPending?: boolean;
}

/** Record money paid back; by default also adds it as income to the month being viewed. */
export function ReceivePaymentDialog({ item, onOpenChange, onReceive, currencyCode, year, month, isPending }: ReceivePaymentDialogProps) {
  const remaining = item ? (debtProgress(item.totalAmount, item.receivedAmount)?.remaining ?? 0) : 0;
  const [amount, setAmount] = useState("");
  const [addAsIncome, setAddAsIncome] = useState(true);

  useEffect(() => {
    if (!item) return;
    setAmount(plainAmount(remaining));
    setAddAsIncome(true);
  }, [item, remaining]);

  const tooMuch = Number(amount) > remaining;
  const isValid = Number(amount) > 0 && !tooMuch;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (item && isValid) onReceive(item.id, { amount, addAsIncome });
  };

  return (
    <Dialog open={item !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>Money received{item ? ` from ${item.name}` : ""}</DialogTitle>
            <DialogDescription>Still owed: {formatCurrency(remaining, currencyCode)}</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <MoneyField
              id="receive-amount"
              label="Amount received"
              value={amount}
              onChange={setAmount}
              hint={tooMuch ? `Only ${formatCurrency(remaining, currencyCode)} is left` : undefined}
            />
            <div className="flex items-start gap-3">
              <Checkbox
                id="receive-as-income"
                checked={addAsIncome}
                onCheckedChange={(v) => setAddAsIncome(v === true)}
                className="mt-0.5"
                data-testid="checkbox-receive-as-income"
              />
              <Label htmlFor="receive-as-income" className="font-normal leading-snug">
                Add it to {formatMonthYear(year, month)} income
                <span className="block text-xs text-muted-foreground">Your balance for the month goes up by this amount.</span>
              </Label>
            </div>
          </div>

          <DialogFooter className="flex flex-row justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isPending} className="h-12">
              Cancel
            </Button>
            <Button type="submit" disabled={isPending || !isValid} className="h-12" data-testid="button-confirm-receive">
              {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Record
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
