// Audit finding F-014: the database rejects values the API would never accept, and a
// violation reaches the client as 409/422, not 500.
import { describe, it, expect, beforeAll } from "vitest";
import { sql } from "drizzle-orm";
import { createTestDb } from "./helpers/testDb";
import { constraintError } from "../server/dbErrors";

let db: Awaited<ReturnType<typeof createTestDb>>["db"];
beforeAll(async () => {
  ({ db } = await createTestDb());
  await db.execute(sql`INSERT INTO users (id, email) VALUES ('u1', 'u1@example.com')`);
  await db.execute(sql`INSERT INTO budgets (id, user_id, year, month) VALUES ('b1', 'u1', 2030, 1)`);
});

const rejects = async (statement: ReturnType<typeof sql>) => {
  const err = await db.execute(statement).then(
    () => null,
    (e) => e,
  );
  expect(err, "statement should have been rejected").not.toBeNull();
  expect(constraintError(err)).toEqual({ status: 422, message: expect.any(String) });
};

describe("CHECK constraints", () => {
  it("reject an unknown status or kind", async () => {
    await rejects(sql`INSERT INTO incomes (budget_id, source, amount, status) VALUES ('b1', 'x', 1, 'paid')`);
    await rejects(sql`INSERT INTO expenses (budget_id, label, amount, kind) VALUES ('b1', 'x', 1, 'OTHER')`);
  });

  it("reject negative amounts", async () => {
    await rejects(sql`INSERT INTO incomes (budget_id, source, amount) VALUES ('b1', 'x', -1)`);
    await rejects(sql`INSERT INTO expenses (budget_id, label, amount) VALUES ('b1', 'x', -0.01)`);
  });

  it("reject a month outside 1-12 and a card day outside 1-31", async () => {
    await rejects(sql`INSERT INTO budgets (user_id, year, month) VALUES ('u1', 2030, 13)`);
    await rejects(sql`INSERT INTO credit_cards (user_id, nickname, statement_day, due_day, day_difference) VALUES ('u1', 'c', 32, 5, 3)`);
  });

  it("reject receiving more than the total", async () => {
    await rejects(sql`INSERT INTO receivables (user_id, name, total_amount, received_amount) VALUES ('u1', 'r', 100, 101)`);
  });

  it("accept valid rows", async () => {
    await db.execute(sql`INSERT INTO incomes (budget_id, source, amount, status) VALUES ('b1', 'ok', 10, 'done')`);
    await db.execute(sql`INSERT INTO receivables (user_id, name, total_amount, received_amount) VALUES ('u1', 'r', 100, 100)`);
  });
});

describe("constraint errors map to client errors", () => {
  it("maps unique, foreign key and check violations, also when wrapped", () => {
    expect(constraintError({ code: "23505" })?.status).toBe(409);
    expect(constraintError({ cause: { code: "23503" } })?.status).toBe(409);
    expect(constraintError({ cause: { code: "23514" } })?.status).toBe(422);
    expect(constraintError(new Error("boom"))).toBeUndefined();
  });
});

describe("timestamps are timestamptz (F-015)", () => {
  it("every created_at / updated_at column stores an instant", async () => {
    const res: any = await db.execute(sql`
      SELECT table_name, column_name, data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name IN ('created_at', 'updated_at')`);
    const rows = res.rows ?? res;
    expect(rows.length).toBeGreaterThanOrEqual(9);
    for (const r of rows) expect(`${r.table_name}.${r.column_name}: ${r.data_type}`).toMatch(/timestamp with time zone$/);
  });

  it("the conversion reads existing values as UTC", async () => {
    await db.execute(sql`CREATE TEMP TABLE ts_probe (created_at timestamp)`);
    await db.execute(sql`INSERT INTO ts_probe VALUES ('2026-11-30 10:00:00')`);
    await db.execute(sql`ALTER TABLE ts_probe ALTER COLUMN created_at SET DATA TYPE timestamp with time zone USING created_at AT TIME ZONE 'UTC'`);
    const res: any = await db.execute(sql`SELECT created_at FROM ts_probe`);
    expect(new Date((res.rows ?? res)[0].created_at).toISOString()).toBe("2026-11-30T10:00:00.000Z");
  });
});
