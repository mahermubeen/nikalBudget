import { Calculator } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/currency";

type Props = {
  need: number;
  needIsForCards: boolean;
  totalWithdrawn: number;
  balanceUsed: number;
  currencyCode: string;
  onOpenHistory: () => void;
  onOpenPlanner: () => void;
};

/** What the cash-out situation is this month, with the history and planner buttons. */
export function CashOutBanner({ need, needIsForCards, totalWithdrawn, balanceUsed, currencyCode, onOpenHistory, onOpenPlanner }: Props) {
  const tone =
    need > 0
      ? "bg-yellow-500/10 border-yellow-500/30"
      : balanceUsed > 0
        ? "bg-green-500/10 border-green-500/30"
        : "bg-blue-50 dark:bg-blue-950/20 border-blue-200 dark:border-blue-800";
  return (
    <div className={`${tone} border rounded-lg p-6`}>
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <CashOutMessage need={need} needIsForCards={needIsForCards} totalWithdrawn={totalWithdrawn} currencyCode={currencyCode} />
        </div>
        <div className="flex gap-2 w-full sm:w-auto">
          <Button onClick={onOpenHistory} variant="outline" className="flex-1 sm:flex-initial h-12" data-testid="button-open-history">
            History
          </Button>
          <Button onClick={onOpenPlanner} className="flex-1 sm:flex-initial h-12" data-testid="button-open-planner">
            <Calculator className="mr-2 h-4 w-4" />
            Plan Cash-Out
          </Button>
        </div>
      </div>
    </div>
  );
}

function CashOutMessage({ need, needIsForCards, totalWithdrawn, currencyCode }: Pick<Props, "need" | "needIsForCards" | "totalWithdrawn" | "currencyCode">) {
  if (need > 0) {
    return (
      <>
        <h3 className="text-lg font-semibold">Cash-Out Needed</h3>
        <p className="text-sm text-muted-foreground mt-1">
          You need{" "}
          <span className="font-mono font-bold text-yellow-600 dark:text-yellow-500" data-testid="text-need-amount">
            {formatCurrency(need, currencyCode)}
          </span>{" "}
          to cover {needIsForCards ? "card expenses" : "non-card expenses"}
        </p>
      </>
    );
  }
  if (totalWithdrawn > 0) {
    return (
      <>
        <h3 className="text-lg font-semibold">Cash-Out Plan Active</h3>
        <p className="text-sm text-muted-foreground mt-1">
          Total withdrawn:{" "}
          <span className="font-mono font-bold text-green-600 dark:text-green-500">{formatCurrency(totalWithdrawn, currencyCode)}</span> from credit cards
        </p>
      </>
    );
  }
  return (
    <>
      <h3 className="text-lg font-semibold">Cash-Out Manager</h3>
      <p className="text-sm text-muted-foreground mt-1">Withdraw cash from your credit cards when needed</p>
    </>
  );
}
