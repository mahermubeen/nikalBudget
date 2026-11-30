// The month screen's data (audit findings F-012, F-013): one query for the dashboard,
// the previous month prefetched, and the figures the page derives from it.
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { createDateString } from "@/lib/dateUtils";
import { sumAmounts } from "@shared/money";
import type { Budget, Income, Expense, CreditCard, Loan, Receivable } from "@shared/schema";
import { prevMonthOf } from "@/hooks/useMonth";

export type ExpenseWithDueDate = Expense & { dueDate: string | null };

export type Totals = {
  incomeTotal: number;
  cardsTotal: number;
  nonCardExpensesTotal: number;
  totalExpenses: number;
  afterCardPayments: number;
  balanceUsed: number;
  balance: number;
  need: number;
};

export interface DashboardData {
  /** False when no budget row exists for the month yet (GET never creates one). */
  exists: boolean;
  budget: Budget | null;
  incomes: Income[];
  expenses: ExpenseWithDueDate[];
  totals: Totals;
  cards: CreditCard[];
  loans: Loan[];
  receivables: Receivable[];
  nextMonthExists: boolean;
}

/** A card the cash-out planner can draw from this month. */
export type CashOutCard = { id: string; nickname: string; availableLimit: number; dueDate: string };

const NO_TOTALS: Totals = { incomeTotal: 0, cardsTotal: 0, nonCardExpensesTotal: 0, totalExpenses: 0, afterCardPayments: 0, balanceUsed: 0, balance: 0, need: 0 };

export function useDashboard(year: number, month: number, enabled: boolean) {
  const query = useQuery<DashboardData>({ queryKey: ["/api/dashboard", year, month], enabled });

  // Warm the cache for the previous month so switching back is instant.
  const prev = prevMonthOf({ year, month });
  useEffect(() => {
    if (enabled) void queryClient.prefetchQuery({ queryKey: ["/api/dashboard", prev.year, prev.month] });
  }, [enabled, prev.year, prev.month]);

  const data = query.data;
  const incomes = data?.incomes ?? [];
  const expenses = data?.expenses ?? [];
  const cards = data?.cards ?? [];
  const totals = data?.totals ?? NO_TOTALS;

  // Mirrors computeTotals() in server/budgetMath.ts.
  const pendingCardBills = sumAmounts(expenses.filter((e) => e.kind === "CARD_BILL" && e.status === "pending"));
  const cashOutCards: CashOutCard[] = cards
    .filter((card) => card.availableLimit && parseFloat(card.availableLimit) > 0)
    .map((card) => ({
      id: card.id,
      nickname: card.nickname,
      availableLimit: parseFloat(card.availableLimit || "0"),
      dueDate: createDateString(year, month, card.dueDay), // local date, clamped to short months
    }));

  return {
    isLoading: query.isLoading,
    loaded: Boolean(data),
    incomes,
    expenses,
    cards,
    loans: data?.loans ?? [],
    receivables: data?.receivables ?? [],
    totals,
    nextMonthExists: data?.nextMonthExists ?? true,
    hasPendingCardBills: pendingCardBills > 0,
    needIsForCards: pendingCardBills > 0 && totals.balance < pendingCardBills,
    totalWithdrawn: sumAmounts(incomes.filter((i) => i.cashOutCardId || i.source.startsWith("Cash-out –"))),
    cashOutCards,
  };
}

export type Dashboard = ReturnType<typeof useDashboard>;
