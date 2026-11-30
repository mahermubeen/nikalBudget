import { describe, it, expect } from "vitest";
import { computeTotals, sumAmounts } from "../server/budgetMath";
import { money } from "../server/validation";
import { formatCurrency, parseAmount } from "@/lib/currency";
import { calculateDayDifference, createDateString, predictNextMonthDates } from "@/lib/dateUtils";

const inc = (amount: string, status = "pending") => ({ amount, status });
const exp = (amount: string, kind = "REGULAR", status = "pending") => ({ amount, kind, status });

describe("computeTotals", () => {
  it("is all zero for an empty month", () => {
    expect(computeTotals([], [], { balanceUsed: "0" })).toEqual({
      incomeTotal: 0,
      cardsTotal: 0,
      nonCardExpensesTotal: 0,
      totalExpenses: 0,
      afterCardPayments: 0,
      balanceUsed: 0,
      balance: 0,
      need: 0,
    });
  });

  it("balance counts only received income and paid expenses", () => {
    const t = computeTotals(
      [inc("1000", "done"), inc("500")],
      [exp("200", "REGULAR", "done"), exp("300", "CARD_BILL", "done"), exp("50")],
      { balanceUsed: "0" },
    );
    expect(t.incomeTotal).toBe(1500);
    expect(t.balance).toBe(500); // 1000 - 200 - 300
    expect(t.cardsTotal).toBe(300);
    expect(t.afterCardPayments).toBe(1200);
    expect(t.totalExpenses).toBe(550);
  });

  it("need covers pending card bills first", () => {
    const t = computeTotals([inc("100", "done")], [exp("400", "CARD_BILL"), exp("1000")], { balanceUsed: "0" });
    expect(t.need).toBe(300); // card bills 400 - balance 100; other expenses wait
  });

  it("need covers other expenses once card bills are affordable", () => {
    const t = computeTotals([inc("1000", "done")], [exp("400", "CARD_BILL"), exp("800")], { balanceUsed: "0" });
    expect(t.need).toBe(200); // 800 - (1000 - 400)
  });

  it("need is zero when everything is covered", () => {
    const t = computeTotals([inc("5000", "done")], [exp("400", "CARD_BILL"), exp("800")], { balanceUsed: "0" });
    expect(t.need).toBe(0);
  });

  it("treats blank and invalid amounts as zero", () => {
    expect(sumAmounts([{ amount: "" }, { amount: null }, { amount: "abc" }, { amount: "2.5" }])).toBe(2.5);
  });
});

describe("money validation", () => {
  it.each([
    ["1200", "1200.00"],
    ["1200.5", "1200.50"],
    ["1200.", "1200.00"], // parseAmount lets users type a trailing dot
    [250, "250.00"],
    [" 7 ", "7.00"],
  ])("accepts %j as %s", (input, expected) => {
    expect(money.parse(input)).toBe(expected);
  });

  it.each(["", "-5", "1.234", "1e5", "abc", "12345678901", "NaN"])("rejects %j", (input) => {
    expect(money.safeParse(input).success).toBe(false);
  });
});

describe("currency helpers", () => {
  it("parseAmount keeps digits and one decimal point", () => {
    expect(parseAmount("₨1,234.5")).toBe("1234.5");
    expect(parseAmount("1.2.3")).toBe("1.23");
  });

  it("formatCurrency abbreviates large amounts", () => {
    expect(formatCurrency(950, "USD")).toBe("$950");
    expect(formatCurrency(1500, "USD")).toBe("$1.5K");
    expect(formatCurrency("2500000", "PKR")).toBe("₨2.5M");
    expect(formatCurrency(-1200, "USD")).toBe("-$1.2K");
    expect(formatCurrency("not a number", "USD")).toBe("$0");
  });
});

describe("date helpers", () => {
  it("day difference between statement and due date", () => {
    expect(calculateDayDifference("2026-01-28", "2026-02-07")).toBe(10);
  });

  it("clamps the day to the month's length", () => {
    expect(createDateString(2026, 2, 31)).toBe("2026-02-28");
    expect(createDateString(2028, 2, 31)).toBe("2028-02-29");
  });

  it("predicts next month's dates across a month boundary", () => {
    expect(predictNextMonthDates("2026-01-31", 10)).toEqual({ statementDate: "2026-02-28", dueDate: "2026-03-10" });
  });
});

describe("log sanitising", () => {
  it("replaces control characters so a path cannot forge log lines", async () => {
    const { sanitizeForLog } = await import("../server/httpSecurity");
    expect(sanitizeForLog("/api/x\nGET /api/admin 200")).toBe("/api/xGET /api/admin 200");
    expect(sanitizeForLog("/api/" + "a".repeat(500))).toHaveLength(200);
  });
});

describe("money is added in whole cents (F-004)", () => {
  it("sums 2-decimal amounts exactly", async () => {
    const { sumMoney } = await import("@shared/money");
    expect(sumAmounts([{ amount: "0.10" }, { amount: "0.20" }])).toBe(0.3);
    expect(sumMoney(["0.10", "0.20", "0.70"])).toBe(1);
    expect(sumMoney([1000.1, 2000.2])).toBe(3000.3);
    expect(sumMoney(["", null, undefined, "abc", "5"])).toBe(5);
  });

  it("computeTotals has no floating-point tails", () => {
    const t = computeTotals(
      [inc("0.10", "done"), inc("0.20", "done")],
      [exp("0.10", "CARD_BILL", "done"), exp("0.05", "REGULAR", "pending")],
      { balanceUsed: "0.30" },
    );
    expect(t.incomeTotal).toBe(0.3);
    expect(t.balance).toBe(0.2);
    expect(t.afterCardPayments).toBe(0.2);
    expect(t.balanceUsed).toBe(0.3);
    expect(t.totalExpenses).toBe(0.15);
  });
});
