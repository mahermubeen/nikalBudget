import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Plus, HandCoins, Pencil, Trash2 } from "lucide-react";
import { formatCurrency } from "@/lib/currency";
import { formatDate } from "@/lib/dateUtils";
import { debtProgress } from "@/lib/debt";
import { SortableList } from "@/components/SortableList";
import { DebtProgress } from "@/components/DebtProgress";
import type { Receivable } from "@shared/schema";

interface ReceivablesListProps {
  receivables: Receivable[];
  currencyCode: string;
  onAdd: () => void;
  onEdit: (item: Receivable) => void;
  onDelete: (id: string) => void;
  onReorder: (items: Receivable[]) => void;
  onReceive: (item: Receivable) => void;
}

const today = () => new Date().toISOString().slice(0, 10);

/** Money the user gave to others and expects back. */
export function ReceivablesList({ receivables, currencyCode, onAdd, onEdit, onDelete, onReorder, onReceive }: ReceivablesListProps) {
  const toReceive = receivables.reduce(
    (sum, r) => sum + (debtProgress(r.totalAmount, r.receivedAmount)?.remaining ?? 0),
    0,
  );

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
        <div>
          <CardTitle className="text-lg leading-7">To Receive</CardTitle>
          <p className="text-sm text-muted-foreground mt-1">
            Others owe you:{" "}
            <span className="font-mono font-semibold" data-testid="text-receivables-total">
              {formatCurrency(toReceive, currencyCode)}
            </span>
          </p>
        </div>
        <Button size="icon" onClick={onAdd} data-testid="button-add-receivable" aria-label="Add money to receive">
          <Plus className="h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent>
        {receivables.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">
            Nobody owes you money. Add someone when you lend them money.
          </p>
        ) : (
          <SortableList
            items={receivables}
            onReorder={onReorder}
            renderItem={(item) => (
              <ReceivableRow
                item={item}
                currencyCode={currencyCode}
                onEdit={onEdit}
                onDelete={onDelete}
                onReceive={onReceive}
              />
            )}
          />
        )}
      </CardContent>
    </Card>
  );
}

function ReceivableRow({
  item,
  currencyCode,
  onEdit,
  onDelete,
  onReceive,
}: {
  item: Receivable;
  currencyCode: string;
  onEdit: (item: Receivable) => void;
  onDelete: (id: string) => void;
  onReceive: (item: Receivable) => void;
}) {
  const progress = debtProgress(item.totalAmount, item.receivedAmount)!;
  const overdue = !progress.isSettled && item.promisedDate !== null && item.promisedDate < today();

  return (
    <div className="flex items-start gap-3" data-testid={`item-receivable-${item.id}`}>
      <div className="h-9 w-9 rounded-lg bg-green-500/10 flex items-center justify-center shrink-0">
        <HandCoins className="h-4 w-4 text-green-600 dark:text-green-500" />
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="font-semibold wrap-break-word">{item.name}</div>
            {item.promisedDate && (
              <div className={`text-xs mt-0.5 ${overdue ? "text-destructive font-medium" : "text-muted-foreground"}`}>
                {overdue ? "Was promised by" : "Promised by"} {formatDate(item.promisedDate)}
              </div>
            )}
          </div>
          <div className="font-mono font-semibold text-right shrink-0">{formatCurrency(item.totalAmount, currencyCode)}</div>
        </div>

        <DebtProgress progress={progress} verb="Returned" currencyCode={currencyCode} />

        <div className="flex items-center gap-1 justify-end mt-1">
          {!progress.isSettled && (
            <Button variant="outline" size="sm" className="h-9 mr-auto" onClick={() => onReceive(item)} data-testid={`button-receive-${item.id}`}>
              <HandCoins className="h-4 w-4 mr-1" /> Received
            </Button>
          )}
          <Button variant="ghost" size="icon" className="h-9 w-9" onClick={() => onEdit(item)} aria-label={`Edit ${item.name}`}>
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 text-destructive hover:text-destructive"
            onClick={() => onDelete(item.id)}
            aria-label={`Delete ${item.name}`}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
