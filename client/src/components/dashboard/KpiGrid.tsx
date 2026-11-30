import { TrendingDown, Wallet, CreditCard } from "lucide-react";
import { KPICard } from "@/components/KPICard";
import { formatCurrency } from "@/lib/currency";
import type { Totals } from "@/hooks/useDashboard";

/** The month's key figures. "After Cards" only shows while card bills are unpaid. */
export function KpiGrid({ totals, incomeCount, hasPendingCardBills, currencyCode }: { totals: Totals; incomeCount: number; hasPendingCardBills: boolean; currencyCode: string }) {
  const money = (amount: number) => formatCurrency(amount, currencyCode);
  return (
    <div className={`grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3 ${hasPendingCardBills ? "xl:grid-cols-6" : "xl:grid-cols-5"}`}>
      <KPICard label="Income" amount={money(totals.incomeTotal)} subtext={`${incomeCount} item${incomeCount !== 1 ? "s" : ""}`} icon={Wallet} variant="success" data-testid="kpi-income" />
      <KPICard label="Cards Total" amount={money(totals.cardsTotal)} subtext="Due this month" icon={CreditCard} data-testid="kpi-cards" />
      <KPICard label="Non-Card Expenses" amount={money(totals.nonCardExpensesTotal)} subtext="Regular expenses" icon={TrendingDown} data-testid="kpi-non-card" />
      <KPICard label="Total Expenses" amount={money(totals.totalExpenses)} subtext="Cards + Non-Cards" icon={TrendingDown} variant="danger" data-testid="kpi-total-expenses" />
      {hasPendingCardBills && (
        <KPICard
          label="After Cards"
          amount={money(totals.afterCardPayments)}
          subtext="Income - Cards"
          variant={totals.afterCardPayments >= 0 ? "success" : "danger"}
          data-testid="kpi-after-cards"
        />
      )}
      <KPICard label="Balance" amount={money(totals.balance)} subtext="Account balance" icon={Wallet} variant={totals.balance >= 0 ? "success" : "danger"} data-testid="kpi-balance" />
    </div>
  );
}
