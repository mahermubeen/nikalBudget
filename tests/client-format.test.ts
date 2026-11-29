// Pure client helpers for showing and editing money and card dates.
import { describe, it, expect } from "vitest";
import { plainAmount, formatCurrency } from "../client/src/lib/currency";
import { dueDateFrom, calculateDayDifference } from "../client/src/lib/dateUtils";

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
