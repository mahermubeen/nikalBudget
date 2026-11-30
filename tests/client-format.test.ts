// Pure client helpers for showing and editing money and card dates.
import { describe, it, expect } from "vitest";
import { plainAmount, formatCurrency } from "../client/src/lib/currency";
import { dueDateFrom, calculateDayDifference, cardDatesForMonth } from "../client/src/lib/dateUtils";

describe("plainAmount", () => {
  it.each([
    ["250000.00", "250000"],
    ["600.00", "600"],
    ["16550.50", "16550.5"],
    ["0.05", "0.05"],
    ["0.00", "0"],
    [600, "600"],
    ["", ""],
    [null, ""],
    [undefined, ""],
  ])("%j -> %j", (input, expected) => {
    expect(plainAmount(input as string | number | null | undefined)).toBe(expected);
  });

  it("display formatting also drops .00", () => {
    expect(formatCurrency("600.00", "PKR")).toBe("₨600");
  });
});

describe("dueDateFrom", () => {
  it("adds the day difference across a month and a year boundary", () => {
    expect(dueDateFrom("2025-12-27", 20)).toBe("2026-01-16");
    expect(dueDateFrom("2026-01-31", 28)).toBe("2026-02-28");
  });

  it("round-trips with calculateDayDifference, so an unchanged card saves unchanged", () => {
    const statement = "2025-12-27";
    expect(calculateDayDifference(statement, dueDateFrom(statement, 20))).toBe(20);
  });
});

describe("cardDatesForMonth (the card list shows this month's statement)", () => {
  const jsBank = { firstStatementDate: "2026-11-27", statementDay: 27, dayDifference: 20 };

  it.each([
    [2026, 11, "2026-11-27", "2026-12-17"], // what the user entered
    [2026, 12, "2026-12-27", "2027-01-16"],
    [2027, 2, "2027-02-27", "2027-03-19"],
    [2026, 10, "2026-10-27", "2026-11-16"], // same day each month, not a flat 30 days back
  ])("%i-%i -> statement %s, due %s", (year, month, statementDate, dueDate) => {
    expect(cardDatesForMonth(jsBank, year, month)).toEqual({ statementDate, dueDate });
  });

  it("clamps a day-31 statement to the end of a short month", () => {
    const card = { firstStatementDate: "2026-01-31", statementDay: 31, dayDifference: 10 };
    expect(cardDatesForMonth(card, 2027, 2)).toEqual({ statementDate: "2027-02-28", dueDate: "2027-03-10" });
  });

  it("uses statementDay for older cards without a first statement date", () => {
    const card = { firstStatementDate: null, statementDay: 5, dayDifference: 20 };
    expect(cardDatesForMonth(card, 2026, 11)).toEqual({ statementDate: "2026-11-05", dueDate: "2026-11-25" });
  });
});

describe("debt totals add in cents (F-004)", () => {
  it("loans owed and money to receive have no floating-point tails", async () => {
    const { totalOwed, totalToReceive } = await import("../client/src/lib/debt");
    const loans = [
      { totalAmount: "0.30", paidAmount: "0.10", installmentAmount: null },
      { totalAmount: "0.10", paidAmount: "0.00", installmentAmount: null },
      { totalAmount: null, paidAmount: "0.00", installmentAmount: "0.10" }, // older installment-only loan
    ];
    expect(totalOwed(loans)).toBe(0.4);
    // As floats 0.2 + 0.1 is 0.30000000000000004.
    expect(totalToReceive([{ totalAmount: "0.30", receivedAmount: "0.10" }, { totalAmount: "0.10", receivedAmount: "0.00" }])).toBe(0.3);
  });
});
