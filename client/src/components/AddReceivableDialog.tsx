import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2 } from "lucide-react";
import { plainAmount } from "@/lib/currency";
import { MoneyField, DateField } from "@/components/FormFields";
import type { Receivable } from "@shared/schema";

export type ReceivableFormData = { name: string; totalAmount: string; receivedAmount?: string; promisedDate?: string };

interface AddReceivableDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (data: ReceivableFormData, id?: string) => void;
  initialData?: Receivable | null;
  isPending?: boolean;
}

/** Add or edit money the user gave someone and expects back. */
export function AddReceivableDialog({ open, onOpenChange, onSave, initialData, isPending }: AddReceivableDialogProps) {
  const [name, setName] = useState("");
  const [totalAmount, setTotalAmount] = useState("");
  const [receivedAmount, setReceivedAmount] = useState("");
  const [promisedDate, setPromisedDate] = useState("");

  useEffect(() => {
    if (!open) return;
    setName(initialData?.name ?? "");
    setTotalAmount(plainAmount(initialData?.totalAmount));
    setReceivedAmount(Number(initialData?.receivedAmount) ? plainAmount(initialData?.receivedAmount) : "");
    setPromisedDate(initialData?.promisedDate ?? "");
  }, [open, initialData]);

  const tooMuch = Boolean(totalAmount && receivedAmount && Number(receivedAmount) > Number(totalAmount));
  const isValid = name.trim().length > 0 && Number(totalAmount) > 0 && !tooMuch;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) return;
    onSave({ name: name.trim(), totalAmount, receivedAmount, promisedDate }, initialData?.id);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>{initialData ? "Edit" : "Money to receive"}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="receivable-name">Who has your money?</Label>
              <Input
                id="receivable-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Ali"
                className="h-12"
                data-testid="input-receivable-name"
                required
              />
            </div>
            <MoneyField id="receivable-total" label="Amount you gave" value={totalAmount} onChange={setTotalAmount} />
            <DateField
              id="receivable-promised"
              label="Promised to pay back by"
              value={promisedDate}
              onChange={setPromisedDate}
              optional
            />
            <MoneyField
              id="receivable-received"
              label="Already returned"
              value={receivedAmount}
              onChange={setReceivedAmount}
              optional
              hint={tooMuch ? "Can't be more than the amount you gave" : undefined}
            />
          </div>

          <DialogFooter className="flex flex-row justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isPending} className="h-12">
              Cancel
            </Button>
            <Button type="submit" disabled={isPending || !isValid} className="h-12" data-testid="button-submit-receivable">
              {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {initialData ? "Save" : "Add"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
