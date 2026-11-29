// Pure budget calculations (no I/O), shared by routes and unit tests.

function toNumber(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  const parsed = parseFloat(String(value));
  return isNaN(parsed) ? 0 : parsed;
}

export function sumAmounts(items: { amount: unknown }[]): number {
  return items.reduce((sum, item) => sum + toNumber(item.amount), 0);
}

/** Dashboard KPIs for one month. */
export function computeTotals(
  incomes: { amount: unknown; status: string }[],
  expenses: { amount: unknown; status: string; kind: string }[],
  budget: { balanceUsed: unknown },
) {
  const isCard = (e: { kind: string }) => e.kind === "CARD_BILL";
  const incomeTotal = sumAmounts(incomes);
  const paidIncomeTotal = sumAmounts(incomes.filter((i) => i.status === "done"));
  const cardsTotal = sumAmounts(expenses.filter(isCard));
  const paidCardExpenses = sumAmounts(expenses.filter((e) => isCard(e) && e.status === "done"));
  const paidNonCardExpenses = sumAmounts(expenses.filter((e) => !isCard(e) && e.status === "done"));
  const nonCardExpensesTotal = sumAmounts(expenses.filter((e) => !isCard(e)));
  const pendingNonCardExpenses = sumAmounts(expenses.filter((e) => !isCard(e) && e.status === "pending"));
  const pendingCardBills = sumAmounts(expenses.filter((e) => isCard(e) && e.status === "pending"));
  const totalExpenses = sumAmounts(expenses);

  // Uses all card bills (paid or not) so the figure doesn't move when bills are marked paid.
  const afterCardPayments = incomeTotal - cardsTotal;
  const balanceUsed = toNumber(budget.balanceUsed);
  // Balance: income actually received minus everything actually paid.
  const balance = paidIncomeTotal - paidCardExpenses - paidNonCardExpenses;

  // Need: cover pending card bills first, then other pending expenses.
  let need = 0;
  if (pendingCardBills > 0 && balance < pendingCardBills) {
    need = pendingCardBills - balance;
  } else if (pendingNonCardExpenses > 0) {
    need = Math.max(0, pendingNonCardExpenses - (balance - pendingCardBills));
  }

  return { incomeTotal, cardsTotal, nonCardExpensesTotal, totalExpenses, afterCardPayments, balanceUsed, balance, need };
}
