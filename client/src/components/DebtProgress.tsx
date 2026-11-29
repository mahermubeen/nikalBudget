import { formatCurrency } from "@/lib/currency";
import type { DebtProgress as Progress } from "@/lib/debt";

/** "Paid 20K of 100K" with a bar and what's left, or a Settled badge. */
export function DebtProgress({ progress, verb, currencyCode }: { progress: Progress; verb: string; currencyCode: string }) {
  return (
    <div className="mt-2 space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {verb} {formatCurrency(progress.settledAmount, currencyCode)} of {formatCurrency(progress.total, currencyCode)}
        </span>
        {progress.isSettled ? (
          <span className="rounded-full bg-green-500/15 px-2 py-0.5 font-medium text-green-700 dark:text-green-400">Settled</span>
        ) : (
          <span className="font-mono">{formatCurrency(progress.remaining, currencyCode)} left</span>
        )}
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100}>
        <div
          className={`h-full rounded-full ${progress.isSettled ? "bg-green-500" : "bg-primary"}`}
          style={{ width: `${progress.percent}%` }}
        />
      </div>
    </div>
  );
}
