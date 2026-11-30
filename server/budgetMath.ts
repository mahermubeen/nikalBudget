// Pure budget calculations (no I/O), shared by routes and unit tests.

import { fromCents, toCents } from "@shared/money";

export { sumAmounts } from "@shared/money";

const centsOf = (items: readonly { amount: unknown }[]) => items.reduce((sum, item) => sum + toCents(item.amount), 0);

/** Dashboard KPIs for one month. */
export function computeTotals(
  incomes: { amount: unknown; status: string }[],
  expenses: { amount: unknown; status: string; kind: string }[],
  budget: { balanceUsed: unknown },
) {
  // All arithmetic in integer cents (F-004); converted to amounts once, at the end.
  const isCard = (e: { kind: string }) => e.kind === "CARD_BILL";
  const income = centsOf(incomes);
  const paidIncome = centsOf(incomes.filter((i) => i.status === "done"));
  const cards = centsOf(expenses.filter(isCard));
  const paidCards = centsOf(expenses.filter((e) => isCard(e) && e.status === "done"));
  const paidNonCard = centsOf(expenses.filter((e) => !isCard(e) && e.status === "done"));
  const nonCard = centsOf(expenses.filter((e) => !isCard(e)));
  const pendingNonCard = centsOf(expenses.filter((e) => !isCard(e) && e.status === "pending"));
  const pendingCardBills = centsOf(expenses.filter((e) => isCard(e) && e.status === "pending"));
  const total = centsOf(expenses);

  // Uses all card bills (paid or not) so the figure doesn't move when bills are marked paid.
  const afterCards = income - cards;
  // Balance: income actually received minus everything actually paid.
  const balance = paidIncome - paidCards - paidNonCard;

  // Need: cover pending card bills first, then other pending expenses.
  let need = 0;
  if (pendingCardBills > 0 && balance < pendingCardBills) {
    need = pendingCardBills - balance;
  } else if (pendingNonCard > 0) {
    need = Math.max(0, pendingNonCard - (balance - pendingCardBills));
  }

  return {
    incomeTotal: fromCents(income),
    cardsTotal: fromCents(cards),
    nonCardExpensesTotal: fromCents(nonCard),
    totalExpenses: fromCents(total),
    afterCardPayments: fromCents(afterCards),
    balanceUsed: fromCents(toCents(budget.balanceUsed)),
    balance: fromCents(balance),
    need: fromCents(need),
  };
}
