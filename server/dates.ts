// Calendar helpers for year/month budgets (local dates, no time zone maths).

export type YearMonth = { year: number; month: number };

const DAY_MS = 24 * 60 * 60 * 1000;

/** The server's calendar date in UTC (YYYY-MM-DD): the fallback when the client sends none. */
export function utcDate(now: Date = new Date()): string {
  // nosemgrep: kit.toisostring-as-local-date -- deliberately UTC; user-facing dates come from the client
  return now.toISOString().slice(0, 10);
}

/**
 * True when `date` (YYYY-MM-DD) is "today" somewhere on Earth: yesterday, today or
 * tomorrow in UTC. Lets the client send its local date for paid/received dates
 * (audit finding F-002b) without letting it backdate or postdate records.
 */
export function isPlausibleToday(date: string, now: Date = new Date()): boolean {
  const day = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(day) && Math.abs(day - Date.parse(`${utcDate(now)}T00:00:00Z`)) <= DAY_MS;
}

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
