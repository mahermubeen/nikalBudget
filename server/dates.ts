// Calendar helpers for year/month budgets (local dates, no time zone maths).

export type YearMonth = { year: number; month: number };

export function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/** YYYY-MM-DD in local time. */
export function formatDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function nextMonthOf({ year, month }: YearMonth): YearMonth {
  return month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
}

export function prevMonthOf({ year, month }: YearMonth): YearMonth {
  return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
}

/** Statement and due date for a card in a month; the statement day is clamped to the month's length. */
export function statementDatesFor(
  card: { statementDay: number; dayDifference: number },
  { year, month }: YearMonth,
): { statementDate: string; dueDate: string } {
  const statementDate = new Date(year, month - 1, Math.min(card.statementDay, getDaysInMonth(year, month)));
  const dueDate = new Date(statementDate);
  dueDate.setDate(dueDate.getDate() + card.dayDifference);
  return { statementDate: formatDate(statementDate), dueDate: formatDate(dueDate) };
}
