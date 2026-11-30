// Card statements for the "Add expense" dialog, as a TanStack Query.
//
// Keyed by card and month, so a slow response for a card the user has already
// switched away from lands in that card's cache entry and can never replace the
// statements shown for the selected card (audit finding F-001).
import type { QueryFunctionContext } from "@tanstack/react-query";
import { csrfHeaders } from "./csrf";

export interface CardStatement {
  id: string;
  cardId: string;
  year: number;
  month: number;
  statementDate: string;
  dueDate: string;
  totalDue: string;
}

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

export const statementsKey = (cardId: string, year: number, month: number) =>
  ["/api/cards", cardId, "statements", year, month] as const;

export function statementsQueryOptions(cardId: string, year: number, month: number, fetcher: Fetcher = fetch) {
  return {
    queryKey: statementsKey(cardId, year, month),
    queryFn: async ({ signal }: QueryFunctionContext): Promise<CardStatement[]> => {
      // POST: makes sure this and last month's statements exist (GET only reads).
      const res = await fetcher(`/api/cards/${encodeURIComponent(cardId)}/statements`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await csrfHeaders()) },
        body: JSON.stringify({ year, month }),
        credentials: "include",
        signal,
      });
      if (!res.ok) throw new Error(`${res.status}: ${res.statusText}`);
      const data = (await res.json()) as { statements?: CardStatement[] };
      return data.statements ?? [];
    },
    // Totals change when bills are added: refetch each time a card is picked
    // (cached data still shows instantly).
    staleTime: 0,
  };
}

/**
 * The statement to preselect: the card's statement for the viewed month, else its
 * newest. Statements of any other card are ignored.
 */
export function defaultStatementId(
  statements: CardStatement[],
  cardId: string,
  year: number,
  month: number,
): string | undefined {
  const own = statements.filter((s) => s.cardId === cardId);
  return (own.find((s) => s.year === year && s.month === month) ?? own[0])?.id;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * "Nov 27 - Dec 6" for a statement period; the year is added when it isn't `thisYear`.
 * Date-only strings are read as local dates (parsing them with new Date() would be UTC).
 */
export function statementPeriodLabel(statement: Pick<CardStatement, "statementDate" | "dueDate">, thisYear = new Date().getFullYear()): string {
  const [sy, sm, sd] = statement.statementDate.split("-").map(Number);
  const [, dm, dd] = statement.dueDate.split("-").map(Number);
  return `${MONTHS[sm - 1]} ${sd} - ${MONTHS[dm - 1]} ${dd}${sy !== thisYear ? `, ${sy}` : ""}`;
}
