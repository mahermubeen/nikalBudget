// End-to-end API tests against a real (in-memory) Postgres with the real migrations.
// The "attacker" is the logged-in dev user; the "victim" is another account whose
// ids the attacker knows. Every attempt must fail and leave the victim's rows untouched.
import { describe, it, expect, beforeAll, vi } from "vitest";
import request from "supertest";
import { withCsrf } from "./helpers/csrf";

process.env.NODE_ENV = "test";
process.env.SUPABASE_URL = ""; // force dev-auth mode even if a local .env exists
process.env.SUPABASE_ANON_KEY = "";
process.env.DATABASE_URL = "postgres://unused@localhost/unused";

vi.mock("../server/db", async () => {
  const { createTestDb } = await import("./helpers/testDb");
  const { db, client } = await createTestDb();
  return { db, pool: client };
});
// Sessions in memory instead of the Postgres store.
vi.mock("connect-pg-simple", async () => {
  return { default: (session: any) => class extends session.MemoryStore {} };
});

const { default: createApp } = await import("../server/app");
const { storage } = await import("../server/storage");
const { db } = await import("../server/db");
const schema = await import("@shared/schema");
const { eq } = await import("drizzle-orm");

const VICTIM = "victim-user";
let app: any;
let attacker: ReturnType<typeof request.agent>;
const v: Record<string, string> = {};

async function victimSnapshot() {
  const [card] = await db.select().from(schema.creditCards).where(eq(schema.creditCards.id, v.card));
  const [loan] = await db.select().from(schema.loans).where(eq(schema.loans.id, v.loan));
  const [income] = await db.select().from(schema.incomes).where(eq(schema.incomes.id, v.income));
  const [expense] = await db.select().from(schema.expenses).where(eq(schema.expenses.id, v.expense));
  const [statement] = await db.select().from(schema.cardStatements).where(eq(schema.cardStatements.id, v.statement));
  const [receivable] = await db.select().from(schema.receivables).where(eq(schema.receivables.id, v.receivable));
  return { card, loan, income, expense, statement, receivable };
}

beforeAll(async () => {
  app = await createApp();

  await storage.upsertUser({ id: VICTIM, email: "victim@example.com", firstName: "Vic", lastName: "Tim" });
  const card = await storage.createCreditCard(VICTIM, {
    nickname: "Victim Visa",
    statementDay: 5,
    dueDay: 25,
    dayDifference: 20,
    availableLimit: "5000.00",
    totalLimit: "5000.00",
  });
  const loan = await storage.createLoan(VICTIM, { name: "Car", installmentAmount: "300.00", nextDueDate: "2026-01-10" });
  const budget = await storage.getOrCreateBudget(VICTIM, 2026, 1);
  const income = await storage.createIncome({ budgetId: budget.id, source: "Salary", amount: "9000.00", status: "pending" });
  const [statement] = await storage.createCardStatements([{
    cardId: card.id,
    year: 2026,
    month: 1,
    statementDate: "2026-01-05",
    dueDate: "2026-01-25",
    totalDue: "100.00",
    minimumDue: "10.00",
    availableLimit: "0",
  }]);
  const expense = await storage.createExpense({
    budgetId: budget.id,
    label: "Rent",
    amount: "1500.00",
    status: "pending",
    kind: "REGULAR",
  });
  const receivable = await storage.createReceivable(VICTIM, { name: "Owes victim", totalAmount: "700.00", receivedAmount: "0.00" });
  v.receivable = receivable.id;
  Object.assign(v, { card: card.id, loan: loan.id, budget: budget.id, income: income.id, statement: statement.id, expense: expense.id });

  attacker = await withCsrf(request.agent(app)); // like the browser app: sends the CSRF token
  const login = await attacker.get("/api/login");
  expect(login.status).toBe(302);
});

describe("authentication", () => {
  it("rejects API calls without a session", async () => {
    const res = await request(app).get("/api/cards");
    expect(res.status).toBe(401);
  });

  it("health check is public", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBe("DENY");
  });
});

describe("another user's data cannot be changed or read", () => {
  const card = { nickname: "Mine now", statementDay: 1, dueDay: 2, dayDifference: 1, availableLimit: "0" };
  const attempts: [string, () => request.Test, number][] = [
    ["PATCH card", () => attacker.patch(`/api/cards/${v.card}`).send(card), 404],
    ["DELETE card", () => attacker.delete(`/api/cards/${v.card}`), 404],
    ["PATCH receivable", () => attacker.patch(`/api/receivables/${v.receivable}`).send({ name: "x", totalAmount: "1" }), 404],
    ["DELETE receivable", () => attacker.delete(`/api/receivables/${v.receivable}`), 404],
    ["record payment on receivable", () => attacker.post(`/api/receivables/${v.receivable}/payments`).send({ amount: "1", year: 2026, month: 1 }), 404],
    ["GET card statements", () => attacker.get(`/api/cards/${v.card}/statements`), 404],
    ["POST card statements", () => attacker.post(`/api/cards/${v.card}/statements`).send({ year: 2026, month: 3 }), 404],
    ["PATCH loan", () => attacker.patch(`/api/loans/${v.loan}`).send({ name: "x", installmentAmount: "1", nextDueDate: "2026-01-01" }), 404],
    ["DELETE loan", () => attacker.delete(`/api/loans/${v.loan}`), 404],
    ["PATCH income", () => attacker.patch(`/api/incomes/${v.income}`).send({ source: "x", amount: "1" }), 404],
    ["PATCH income status", () => attacker.patch(`/api/incomes/${v.income}/status`).send({ status: "done" }), 404],
    ["DELETE income", () => attacker.delete(`/api/incomes/${v.income}`), 404],
    ["PATCH expense", () => attacker.patch(`/api/expenses/${v.expense}`).send({ label: "x", amount: "1" }), 404],
    ["PATCH expense status", () => attacker.patch(`/api/expenses/${v.expense}/status`).send({ status: "done" }), 404],
    ["DELETE expense", () => attacker.delete(`/api/expenses/${v.expense}`), 404],
    ["link victim statement to my expense", () => attacker.post(`/api/budgets/2026/1/expenses`).send({ label: "x", amount: "50", statementId: v.statement }), 400],
    ["link victim loan to my expense", () => attacker.post(`/api/budgets/2026/1/expenses`).send({ label: "x", amount: "50", linkedLoanId: v.loan }), 400],
  ];

  it.each(attempts)("%s is refused", async (_name, send, expected) => {
    const res = await send();
    expect(res.status).toBe(expected);
  });

  it("reorder ignores ids that are not the caller's", async () => {
    for (const path of ["cards", "loans", "incomes", "expenses", "receivables"]) {
      const id = { cards: v.card, loans: v.loan, incomes: v.income, expenses: v.expense, receivables: v.receivable }[path];
      const res = await attacker.post(`/api/${path}/reorder`).send({ items: [{ id, displayOrder: 99 }] });
      expect(res.status).toBe(200);
    }
    const snap = await victimSnapshot();
    expect(snap.card.displayOrder).toBe(0);
    expect(snap.loan.displayOrder).toBe(0);
    expect(snap.income.displayOrder).toBe(0);
    expect(snap.expense.displayOrder).toBe(0);
    expect(snap.receivable.displayOrder).toBe(0);
  });

  it("cash-out cannot draw on another user's card", async () => {
    const res = await attacker.post(`/api/budgets/2026/1/cash-out`).send({ withdrawals: [{ cardId: v.card, amount: 1000 }] });
    expect(res.status).toBe(200);
    const { card } = await victimSnapshot();
    expect(card.availableLimit).toBe("5000.00");
  });

  it("leaves every victim row exactly as it was", async () => {
    const snap = await victimSnapshot();
    expect(snap.card).toMatchObject({ nickname: "Victim Visa", availableLimit: "5000.00" });
    expect(snap.loan).toMatchObject({ name: "Car", installmentAmount: "300.00" });
    expect(snap.income).toMatchObject({ source: "Salary", amount: "9000.00", status: "pending" });
    expect(snap.expense).toMatchObject({ label: "Rent", amount: "1500.00", status: "pending" });
    expect(snap.statement).toMatchObject({ totalDue: "100.00" });
    expect(snap.receivable).toMatchObject({ name: "Owes victim", totalAmount: "700.00", receivedAmount: "0.00" });
  });

  it("the victim's To Receive list is not visible to the attacker", async () => {
    const res = await attacker.get("/api/receivables");
    expect(res.status).toBe(200);
    expect(res.body.receivables.map((r: any) => r.id)).not.toContain(v.receivable);
  });

  it("the victim's budget is not visible to the attacker", async () => {
    const res = await attacker.get("/api/budgets/2026/1");
    expect(res.status).toBe(200);
    expect(res.body.budget?.id).not.toBe(v.budget);
    expect(res.body.incomes.map((i: any) => i.id)).not.toContain(v.income);
    expect(res.body.cardStatements.map((s: any) => s.id)).not.toContain(v.statement);
  });
});

describe("own data still works", () => {
  it("creates, updates and deletes own card", async () => {
    const created = await attacker
      .post("/api/cards")
      .send({ nickname: "My Card", statementDay: 3, dueDay: 23, dayDifference: 20, availableLimit: "1000" });
    expect(created.status).toBe(201);
    const id = created.body.card.id;

    const updated = await attacker
      .patch(`/api/cards/${id}`)
      .send({ nickname: "Renamed", statementDay: 3, dueDay: 23, dayDifference: 20, availableLimit: "1000" });
    expect(updated.status).toBe(200);

    const deleted = await attacker.delete(`/api/cards/${id}`);
    expect(deleted.status).toBe(200);
  });

  it("cash-out adds amounts numerically (regression: string concatenation)", async () => {
    const created = await attacker
      .post("/api/cards")
      .send({ nickname: "Cash Card", statementDay: 3, dueDay: 23, dayDifference: 20, availableLimit: "1000" });
    const cardId = created.body.card.id;

    for (let i = 0; i < 2; i++) {
      const res = await attacker.post("/api/budgets/2026/2/cash-out").send({ withdrawals: [{ cardId, amount: 200 }] });
      expect(res.status).toBe(200);
    }

    const budget = await attacker.get("/api/budgets/2026/2");
    const cashOut = budget.body.incomes.find((i: any) => i.source === "Cash-out – Cash Card");
    // Nested relation rows come back via JSON aggregation, so compare numerically.
    // The old bug produced "200200" here.
    expect(Number(cashOut.amount)).toBe(400);
    expect(Number(budget.body.budget.balanceUsed)).toBe(400);

    const cards = await attacker.get("/api/cards");
    expect(cards.body.cards.find((c: any) => c.id === cardId).availableLimit).toBe("600.00");
  });

  it("creates a card-bill expense on own statement and updates its total due", async () => {
    const created = await attacker
      .post("/api/cards")
      .send({ nickname: "Bill Card", statementDay: 5, dueDay: 25, dayDifference: 20 });
    const cardId = created.body.card.id;
    const statements = await attacker.post(`/api/cards/${cardId}/statements`).send({ year: 2026, month: 3 });
    expect(statements.status).toBe(200);
    const march = statements.body.statements.find((s: any) => s.year === 2026 && s.month === 3);

    const res = await attacker.post("/api/budgets/2026/3/expenses").send({ label: "Bill", amount: "250.5", statementId: march.id });
    expect(res.status).toBe(201);
    expect(res.body.expense).toMatchObject({ kind: "CARD_BILL", amount: "250.50" });

    const after = await attacker.get(`/api/cards/${cardId}/statements`);
    expect(after.body.statements.find((s: any) => s.id === march.id).totalDue).toBe("250.50");
  });
});

describe("input validation", () => {
  it.each([
    ["card without nickname", () => attacker.post("/api/cards").send({ statementDay: 1, dueDay: 2, dayDifference: 1 })],
    ["card with day 40", () => attacker.post("/api/cards").send({ nickname: "x", statementDay: 40, dueDay: 2, dayDifference: 1 })],
    ["income with text amount", () => attacker.post("/api/budgets/2026/1/incomes").send({ source: "x", amount: "abc" })],
    ["income with negative amount", () => attacker.post("/api/budgets/2026/1/incomes").send({ source: "x", amount: "-5" })],
    ["month 13", () => attacker.get("/api/budgets/2026/13")],
    ["bad status", () => attacker.patch(`/api/expenses/${v.expense}/status`).send({ status: "paid" })],
    ["bad currency", () => attacker.patch("/api/settings/currency").send({ currencyCode: "rupees" })],
    ["reorder not an array", () => attacker.post("/api/cards/reorder").send({ items: "x" })],
  ])("rejects %s with 400", async (_name, send) => {
    const res = await send();
    expect(res.status).toBe(400);
    // The first problem, in words the client can show; the full list is in `errors`.
    expect(res.body.message).toEqual(expect.any(String));
    expect(res.body.message).not.toBe("");
    expect(res.body.errors.length).toBeGreaterThan(0);
  });
});

describe("CSRF defence (Origin / Fetch Metadata)", () => {
  const body = { nickname: "Csrf Card", statementDay: 1, dueDay: 2, dayDifference: 1 };

  it("blocks a state-changing request from another site's Origin", async () => {
    const res = await attacker.post("/api/cards").set("Host", "app.example").set("Origin", "https://evil.example").send(body);
    expect(res.status).toBe(403);
  });

  it("blocks a request the browser marks as cross-site", async () => {
    const res = await attacker.post("/api/cards").set("Sec-Fetch-Site", "cross-site").send(body);
    expect(res.status).toBe(403);
  });

  it("blocks a malformed or null Origin", async () => {
    const res = await attacker.post("/api/cards").set("Origin", "null").send(body);
    expect(res.status).toBe(403);
  });

  it("trusts Sec-Fetch-Site same-origin even if a proxy rewrote Host", async () => {
    const res = await attacker
      .post("/api/cards")
      .set("Host", "internal-deployment.example")
      .set("Origin", "https://app.example")
      .set("Sec-Fetch-Site", "same-origin")
      .send(body);
    expect(res.status).toBe(201);
  });

  it("allows same-origin browser requests", async () => {
    const res = await attacker
      .post("/api/cards")
      .set("Host", "app.example")
      .set("Origin", "https://app.example")
      .set("Sec-Fetch-Site", "same-origin")
      .send(body);
    expect(res.status).toBe(201);
  });

  it("does not affect safe methods from other sites", async () => {
    const res = await attacker.get("/api/cards").set("Origin", "https://evil.example");
    expect(res.status).toBe(200);
  });
});

describe("dashboard isolation (F-012)", () => {
  it("shows only the caller's cards, loans and receivables", async () => {
    const res = await attacker.get("/api/dashboard/2026/1");
    expect(res.status).toBe(200);
    const ids = [...res.body.cards, ...res.body.loans, ...res.body.receivables].map((x: any) => x.id);
    expect(ids).not.toContain(v.card);
    expect(ids).not.toContain(v.loan);
    expect(ids).not.toContain(v.receivable);
  });
});
