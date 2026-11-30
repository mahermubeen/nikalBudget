// Audit finding F-002: calendar dates must be local dates. toISOString() is UTC, so
// for users ahead of UTC (Pakistan, UTC+5) dates near midnight came out a day early,
// and date-only strings parsed with new Date() are a day early west of UTC.
import { afterEach, describe, expect, it } from "vitest";
import { parseISO } from "date-fns";
import { createDateString, localDateString } from "../client/src/lib/dateUtils";

const originalTz = process.env.TZ;
const inZone = (tz: string) => {
  process.env.TZ = tz; // Node applies a TZ change immediately
};
afterEach(() => {
  process.env.TZ = originalTz;
});

describe("localDateString (today, paid dates, overdue checks)", () => {
  it("gives the local date at 02:00 in Pakistan", () => {
    inZone("Asia/Karachi");
    const twoAm = new Date(2026, 10, 5, 2, 0); // Nov 5, 02:00 local
    expect(localDateString(twoAm)).toBe("2026-11-05");
    // The old code (toISOString) said Nov 4:
    expect(twoAm.toISOString().slice(0, 10)).toBe("2026-11-04");
  });

  it("gives the local date late in the evening west of UTC", () => {
    inZone("America/New_York");
    const lateEvening = new Date(2026, 10, 5, 22, 0); // Nov 5, 22:00 local
    expect(localDateString(lateEvening)).toBe("2026-11-05");
    expect(lateEvening.toISOString().slice(0, 10)).toBe("2026-11-06");
  });
});

describe("createDateString (card due date in the cash-out planner)", () => {
  it("is the card's due day in the viewed month, in Pakistan", () => {
    inZone("Asia/Karachi");
    expect(createDateString(2026, 11, 5)).toBe("2026-11-05");
    // The old code built local midnight and converted to UTC: a day early.
    expect(new Date(2026, 10, 5).toISOString().split("T")[0]).toBe("2026-11-04");
  });

  it("clamps a due day past the end of a short month instead of rolling over", () => {
    inZone("Asia/Karachi");
    expect(createDateString(2026, 2, 31)).toBe("2026-02-28");
    expect(createDateString(2028, 2, 31)).toBe("2028-02-29");
  });
});

describe("statement period labels (date-only strings)", () => {
  it("parseISO keeps the day west of UTC, where new Date() moved it back", () => {
    inZone("America/New_York");
    expect(parseISO("2026-11-27").getDate()).toBe(27);
    expect(new Date("2026-11-27").getDate()).toBe(26);
  });
});
