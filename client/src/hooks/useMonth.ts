// The month the dashboard shows, with previous/next navigation.
import { useState } from "react";

export type YearMonth = { year: number; month: number };

export const prevMonthOf = ({ year, month }: YearMonth): YearMonth =>
  month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
export const nextMonthOf = ({ year, month }: YearMonth): YearMonth =>
  month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };

export function useMonth(start: Date = new Date()) {
  const [current, setCurrent] = useState<YearMonth>({ year: start.getFullYear(), month: start.getMonth() + 1 });
  return {
    ...current,
    previous: () => setCurrent(prevMonthOf),
    next: () => setCurrent(nextMonthOf),
    set: (year: number, month: number) => setCurrent({ year, month }),
  };
}
