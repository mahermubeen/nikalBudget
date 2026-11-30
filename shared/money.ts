// Money arithmetic in integer cents, shared by the server and the client.
//
// Amounts arrive as strings ("1200.50") or numbers. Adding them as floats leaves
// tails like 0.30000000000000004 (audit finding F-004), so every sum and
// difference is done in whole cents and converted back once at the end.

/** An amount in whole cents; anything that isn't a number counts as 0. */
export function toCents(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  const n = typeof value === "number" ? value : Number.parseFloat(String(value));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export function fromCents(cents: number): number {
  return cents / 100;
}

/** Exact sum of amounts (as a number with at most 2 decimals). */
export function sumMoney(values: readonly unknown[]): number {
  let cents = 0;
  for (const v of values) cents += toCents(v);
  return fromCents(cents);
}

/** Exact sum of the `amount` field of each item. */
export function sumAmounts(items: readonly { amount: unknown }[]): number {
  return sumMoney(items.map((item) => item.amount));
}
