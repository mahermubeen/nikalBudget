import { sumMoney } from "@shared/money";

// Progress of money owed (a loan the user pays off, or money someone pays back).

export type DebtProgress = {
  total: number;
  settledAmount: number;
  remaining: number;
  /** 0–100, for a progress bar. */
  percent: number;
  isSettled: boolean;
};

const cents = (v: string | number | null | undefined) => Math.round(Number(v || 0) * 100);

/** Null when there is no total to measure against (older installment-only loans). */
export function debtProgress(total: string | null | undefined, settled: string | null | undefined): DebtProgress | null {
  if (total === null || total === undefined || total === "") return null;
  const t = cents(total);
  const s = cents(settled);
  const remaining = Math.max(0, t - s);
  return {
    total: t / 100,
    settledAmount: s / 100,
    remaining: remaining / 100,
    percent: t > 0 ? Math.min(100, Math.round((s / t) * 100)) : 100,
    isSettled: remaining === 0,
  };
}

/** What to pay next on a loan: the installment, or what's left when it's paid in one go. */
export function nextLoanPayment(loan: { installmentAmount: string | null; totalAmount: string | null; paidAmount: string }): number {
  if (loan.installmentAmount) {
    const left = debtProgress(loan.totalAmount, loan.paidAmount)?.remaining;
    const installment = Number(loan.installmentAmount);
    return left === undefined ? installment : Math.min(installment, left);
  }
  return debtProgress(loan.totalAmount, loan.paidAmount)?.remaining ?? 0;
}

/** What the user still owes across loans; older loans without a total count their installment. */
export function totalOwed(loans: { installmentAmount: string | null; totalAmount: string | null; paidAmount: string }[]): number {
  return sumMoney(loans.map((loan) => debtProgress(loan.totalAmount, loan.paidAmount)?.remaining ?? Number(loan.installmentAmount || 0)));
}

/** What others still owe the user. */
export function totalToReceive(items: { totalAmount: string; receivedAmount: string }[]): number {
  return sumMoney(items.map((item) => debtProgress(item.totalAmount, item.receivedAmount)?.remaining ?? 0));
}
