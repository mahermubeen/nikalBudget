// Audit finding F-001: switching cards while a statements request is in flight
// must never show or select the previous card's statements.
import { describe, expect, it } from "vitest";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import {
  defaultStatementId,
  statementsKey,
  statementsQueryOptions,
  type CardStatement,
  type Fetcher,
} from "../client/src/lib/statements";

const stmt = (id: string, cardId: string, year: number, month: number): CardStatement => ({
  id,
  cardId,
  year,
  month,
  statementDate: `${year}-${String(month).padStart(2, "0")}-27`,
  dueDate: `${year}-${String(month + 1).padStart(2, "0")}-05`,
  totalDue: "0.00",
});

/** A fetcher whose responses the test releases by hand, in any order. */
function controlledFetcher() {
  const pending = new Map<string, (statements: CardStatement[]) => void>();
  const fetcher: Fetcher = (url) =>
    new Promise((resolve) => {
      const cardId = decodeURIComponent(url.split("/")[3]);
      pending.set(cardId, (statements) => resolve(new Response(JSON.stringify({ statements }))));
    });
  return { fetcher, release: (cardId: string, statements: CardStatement[]) => pending.get(cardId)!(statements) };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

describe("card statements query", () => {
  it("keys statements by card and month", () => {
    expect(statementsKey("a", 2026, 11)).not.toEqual(statementsKey("b", 2026, 11));
    expect(statementsKey("a", 2026, 11)).not.toEqual(statementsKey("a", 2026, 12));
  });

  it("a late response for the previous card never replaces the selected card's statements", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { fetcher, release } = controlledFetcher();
    const observer = new QueryObserver(client, statementsQueryOptions("card-a", 2026, 11, fetcher));
    const unsubscribe = observer.subscribe(() => {});

    // The user switches to card B before A's response arrives.
    observer.setOptions(statementsQueryOptions("card-b", 2026, 11, fetcher));
    await settle();
    release("card-b", [stmt("b-nov", "card-b", 2026, 11)]);
    await settle();
    release("card-a", [stmt("a-nov", "card-a", 2026, 11)]); // A answers last
    await settle();

    const shown = observer.getCurrentResult().data ?? [];
    expect(shown.map((s) => s.id)).toEqual(["b-nov"]);
    expect(defaultStatementId(shown, "card-b", 2026, 11)).toBe("b-nov");
    unsubscribe();
  });

  it("passes an abort signal so a superseded request can be cancelled", async () => {
    const client = new QueryClient();
    let signal: AbortSignal | undefined;
    const fetcher: Fetcher = (_url, init) => {
      signal = init.signal ?? undefined;
      return Promise.resolve(new Response(JSON.stringify({ statements: [] })));
    };
    await client.fetchQuery(statementsQueryOptions("card-a", 2026, 11, fetcher));
    expect(signal).toBeInstanceOf(AbortSignal);
  });

  it("surfaces HTTP errors instead of showing an empty list", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const fetcher: Fetcher = () => Promise.resolve(new Response("nope", { status: 404, statusText: "Not Found" }));
    await expect(client.fetchQuery(statementsQueryOptions("x", 2026, 11, fetcher))).rejects.toThrow("404");
  });
});

describe("defaultStatementId", () => {
  const statements = [stmt("a-oct", "card-a", 2026, 10), stmt("a-nov", "card-a", 2026, 11), stmt("b-nov", "card-b", 2026, 11)];

  it("picks the viewed month's statement of the selected card", () => {
    expect(defaultStatementId(statements, "card-a", 2026, 11)).toBe("a-nov");
  });

  it("falls back to the card's first statement when the month has none", () => {
    expect(defaultStatementId(statements, "card-a", 2027, 1)).toBe("a-oct");
  });

  it("never picks another card's statement", () => {
    expect(defaultStatementId(statements, "card-c", 2026, 11)).toBeUndefined();
    expect(defaultStatementId([stmt("b-nov", "card-b", 2026, 11)], "card-a", 2026, 11)).toBeUndefined();
  });

  it("returns undefined for no statements", () => {
    expect(defaultStatementId([], "card-a", 2026, 11)).toBeUndefined();
  });
});

describe("statementPeriodLabel", () => {
  it("shows month and day of the statement and due date", async () => {
    const { statementPeriodLabel } = await import("../client/src/lib/statements");
    expect(statementPeriodLabel({ statementDate: "2026-11-27", dueDate: "2026-12-06" }, 2026)).toBe("Nov 27 - Dec 6");
  });

  it("adds the year for another year", async () => {
    const { statementPeriodLabel } = await import("../client/src/lib/statements");
    expect(statementPeriodLabel({ statementDate: "2025-12-27", dueDate: "2026-01-16" }, 2026)).toBe("Dec 27 - Jan 16, 2025");
  });
});
