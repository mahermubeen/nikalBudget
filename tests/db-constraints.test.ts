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
