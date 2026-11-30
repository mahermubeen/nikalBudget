// Money and integrity rules end to end, against a real (in-memory) Postgres with the real
// migrations: card-bill payments, cash-outs, next month, transactions and uniqueness.
import { describe, it, expect, beforeAll, vi, afterEach } from "vitest";
import request from "supertest";
import { withCsrf } from "./helpers/csrf";

process.env.NODE_ENV = "test";
process.env.SUPABASE_URL = ""; // dev-auth mode: /api/login signs in a demo user
process.env.SUPABASE_ANON_KEY = "";
process.env.DATABASE_URL = "postgres://unused@localhost/unused";

vi.mock("../server/db", async () => {
  const { createTestDb } = await import("./helpers/testDb");
  const { db, client } = await createTestDb();
  return { db, pool: client };
});
vi.mock("connect-pg-simple", async () => {
  return { default: (session: any) => class extends session.MemoryStore {} };
});

const { default: createApp } = await import("../server/app");
const { storage, DatabaseStorage } = await import("../server/storage");
const { db } = await import("../server/db");
const schema = await import("@shared/schema");
const { eq, and } = await import("drizzle-orm");

let me: ReturnType<typeof request.agent>;
const USER = "demo-user-123";

beforeAll(async () => {
  const app = await createApp();
  me = await withCsrf(request.agent(app));
  expect((await me.get("/api/login")).status).toBe(302);
});

afterEach(() => vi.restoreAllMocks());

async function newCard(nickname: string, availableLimit = "1000") {
  const res = await me.post("/api/cards").send({ nickname, statementDay: 5, dueDay: 25, dayDifference: 20, availableLimit });
  expect(res.status).toBe(201);
  return res.body.card.id as string;
}
async function cardLimit(id: string) {
  const res = await me.get("/api/cards");
  return res.body.cards.find((c: any) => c.id === id).availableLimit as string;
}
async function statementFor(cardId: string, year: number, month: number) {
  const res = await me.post(`/api/cards/${cardId}/statements`).send({ year, month });
  expect(res.status).toBe(200);
  return res.body.statements.find((s: any) => s.year === year && s.month === month);
}
async function budgetRows(year: number, month: number) {
  return db
    .select()
    .from(schema.budgets)
    .where(and(eq(schema.budgets.userId, USER), eq(schema.budgets.year, year), eq(schema.budgets.month, month)));
}
async function addPaidIncome(year: number, month: number, amount: string) {
  const res = await me.post(`/api/budgets/${year}/${month}/incomes`).send({ source: `Pay ${amount}`, amount });
  await me.patch(`/api/incomes/${res.body.income.id}/status`).send({ status: "done" });
}

describe("reading a month", () => {
  it("GET does not create a budget", async () => {
    const res = await me.get("/api/budgets/2030/7");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ exists: false, budget: null, incomes: [], expenses: [] });
    expect(res.body.totals.balance).toBe(0);
    expect(await budgetRows(2030, 7)).toHaveLength(0);
  });

  it("reports exists once something was added", async () => {
    await me.post("/api/budgets/2030/8/incomes").send({ source: "Salary", amount: "100" });
    const res = await me.get("/api/budgets/2030/8");
    expect(res.body.exists).toBe(true);
    expect(res.body.budget.year).toBe(2030);
  });
});

describe("uniqueness under concurrent requests", () => {
  it("parallel getOrCreateBudget calls make one row", async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => storage.getOrCreateBudget(USER, 2031, 1)));
    expect(new Set(results.map((b) => b.id)).size).toBe(1);
    expect(await budgetRows(2031, 1)).toHaveLength(1);
  });

  it("GET statements only reads: a fresh card gets no rows (F-008)", async () => {
    const cardId = await newCard("Read Only Card");
    const res = await me.get(`/api/cards/${cardId}/statements`);
    expect(res.status).toBe(200);
    expect(res.body.statements).toEqual([]);
    const rows = await db.select().from(schema.cardStatements).where(eq(schema.cardStatements.cardId, cardId));
    expect(rows).toHaveLength(0);
  });

  it("parallel statement loads make one statement per month", async () => {
    const cardId = await newCard("Parallel Card");
    await Promise.all(Array.from({ length: 4 }, () => me.post(`/api/cards/${cardId}/statements`).send({ year: 2031, month: 2 })));
    const rows = await db.select().from(schema.cardStatements).where(eq(schema.cardStatements.cardId, cardId));
    expect(rows.map((r) => `${r.year}-${r.month}`).sort()).toEqual(["2031-1", "2031-2"]);
  });

  it("the database rejects a duplicate budget", async () => {
    await expect(db.insert(schema.budgets).values({ userId: USER, year: 2031, month: 1 })).rejects.toThrow();
  });
});

describe("card bill payment", () => {
  it("pay, un-pay, pay and delete keep the card limit and statement consistent", async () => {
    const cardId = await newCard("Bill Card", "1000");
    const statement = await statementFor(cardId, 2032, 3);
    await addPaidIncome(2032, 3, "500");

    const bill = await me.post("/api/budgets/2032/3/expenses").send({ label: "Bill", amount: "300.10", statementId: statement.id });
    expect(bill.status).toBe(201);
    const billId = bill.body.expense.id;
    expect((await statementFor(cardId, 2032, 3)).totalDue).toBe("300.10");

    expect((await me.patch(`/api/expenses/${billId}/status`).send({ status: "done" })).status).toBe(200);
    expect(await cardLimit(cardId)).toBe("1300.10");
    expect(await statementFor(cardId, 2032, 3)).toMatchObject({ totalDue: "0.00", status: "done" });

    await me.patch(`/api/expenses/${billId}/status`).send({ status: "pending" });
    expect(await cardLimit(cardId)).toBe("1000.00");
    expect(await statementFor(cardId, 2032, 3)).toMatchObject({ totalDue: "300.10", status: "pending", paidDate: null });

    await me.patch(`/api/expenses/${billId}/status`).send({ status: "done" });
    expect((await me.delete(`/api/expenses/${billId}`)).status).toBe(200);
    expect(await cardLimit(cardId)).toBe("1000.00");
    expect(await statementFor(cardId, 2032, 3)).toMatchObject({ totalDue: "0.00", status: "pending" });
  });

  it("refuses to pay without enough received balance, with the user's currency", async () => {
    const cardId = await newCard("Broke Card");
    const statement = await statementFor(cardId, 2032, 5);
    const bill = await me.post("/api/budgets/2032/5/expenses").send({ label: "Bill", amount: "75.5", statementId: statement.id });

    const res = await me.patch(`/api/expenses/${bill.body.expense.id}/status`).send({ status: "done" });
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ shortfall: "75.50", currentBalance: "0.00", requiredAmount: "75.50" });
    expect(res.body.message).toContain("You need PKR 75.5 more"); // plain amount, no trailing zero
    expect(await cardLimit(cardId)).toBe("1000.00");
  });

  it("shows whole amounts without decimals", async () => {
    const cardId = await newCard("Whole Card");
    const statement = await statementFor(cardId, 2032, 6);
    const bill = await me.post("/api/budgets/2032/6/expenses").send({ label: "Bill", amount: "100", statementId: statement.id });
    const res = await me.patch(`/api/expenses/${bill.body.expense.id}/status`).send({ status: "done" });
    expect(res.body.message).toContain("You need PKR 100 more");
  });

  it("rolls back every write when a later step fails", async () => {
    const cardId = await newCard("Rollback Card", "1000");
    const statement = await statementFor(cardId, 2032, 7);
    await addPaidIncome(2032, 7, "500");
    const bill = await me.post("/api/budgets/2032/7/expenses").send({ label: "Bill", amount: "200", statementId: statement.id });

    // Fail the last step (marking the expense paid), after limit and statement were changed.
    vi.spyOn(DatabaseStorage.prototype, "updateExpenseStatus").mockRejectedValueOnce(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await me.patch(`/api/expenses/${bill.body.expense.id}/status`).send({ status: "done" });
    expect(res.status).toBe(500);
    expect(res.body.message).toBe("Internal Server Error");

    expect(await cardLimit(cardId)).toBe("1000.00");
    expect(await statementFor(cardId, 2032, 7)).toMatchObject({ totalDue: "200.00", status: "pending" });
  });
});

describe("editing a card", () => {
  const card = { nickname: "Edit Card", statementDay: 27, dueDay: 16, dayDifference: 20, totalLimit: "250000", availableLimit: "600" };

  it("updates the available limit", async () => {
    const id = await newCard("Edit Card", "600");
    const res = await me.patch(`/api/cards/${id}`).send({ ...card, availableLimit: "1500" });
    expect(res.status).toBe(200);
    expect(await cardLimit(id)).toBe("1500.00");
  });

  it("moves pending statements to the card's new dates, leaving paid ones alone", async () => {
    const id = await newCard("Redate Card"); // statement day 5, due 20 days later
    const paid = await statementFor(id, 2036, 3);
    await statementFor(id, 2036, 4);
    await db
      .update(schema.cardStatements)
      .set({ status: "done", totalDue: "120.00" })
      .where(eq(schema.cardStatements.id, paid.id));

    const res = await me.patch(`/api/cards/${id}`).send({ ...card, nickname: "Redate Card", statementDay: 27, dueDay: 17, dayDifference: 20 });
    expect(res.status).toBe(200);

    expect(await statementFor(id, 2036, 4)).toMatchObject({ statementDate: "2036-04-27", dueDate: "2036-05-17", totalDue: "0.00" });
    expect(await statementFor(id, 2036, 3)).toMatchObject({ statementDate: "2036-03-05", dueDate: "2036-03-25", totalDue: "120.00", status: "done" });
  });

  it("returns 404 when editing someone else's or a missing card", async () => {
    const res = await me.patch("/api/cards/does-not-exist").send(card);
    expect(res.status).toBe(404);
  });

  it("explains a due date more than 60 days after the statement (regression: edit form sent 324)", async () => {
    const id = await newCard("Far Card");
    const res = await me.patch(`/api/cards/${id}`).send({ ...card, dayDifference: 324 });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Due date must be within 60 days after the statement date (dayDifference)");
  });
});

describe("cash-out", () => {
  it("apply then reset restores card limits exactly", async () => {
    const a = await newCard("Cash A", "1000.00");
    const b = await newCard("Cash B", "500.25");

    const apply = await me
      .post("/api/budgets/2033/1/cash-out")
      .send({ withdrawals: [{ cardId: a, amount: 100.1 }, { cardId: b, amount: 0.2 }, { cardId: a, amount: 0.1 }] });
    expect(apply.status).toBe(200);
    expect(await cardLimit(a)).toBe("899.80");
    expect(await cardLimit(b)).toBe("500.05");
    const month = await me.get("/api/budgets/2033/1");
    expect(Number(month.body.budget.balanceUsed)).toBe(100.4);

    expect((await me.delete("/api/budgets/2033/1/cash-out")).status).toBe(200);
    expect(await cardLimit(a)).toBe("1000.00");
    expect(await cardLimit(b)).toBe("500.25");
    const after = await me.get("/api/budgets/2033/1");
    expect(after.body.incomes).toHaveLength(0);
    expect(Number(after.body.budget.balanceUsed)).toBe(0);
  });

  it("un-confirming and re-confirming a cash-out income moves the card limit", async () => {
    const cardId = await newCard("Toggle Card", "1000");
    await me.post("/api/budgets/2033/2/cash-out").send({ withdrawals: [{ cardId, amount: 250 }] });
    expect(await cardLimit(cardId)).toBe("750.00");
    const month = await me.get("/api/budgets/2033/2");
    const cashOut = month.body.incomes.find((i: any) => i.cashOutCardId === cardId);
    expect(cashOut).toMatchObject({ status: "done", source: "Cash-out – Toggle Card" });

    await me.patch(`/api/incomes/${cashOut.id}/status`).send({ status: "pending" });
    expect(await cardLimit(cardId)).toBe("1000.00");
    await me.patch(`/api/incomes/${cashOut.id}/status`).send({ status: "done" });
    expect(await cardLimit(cardId)).toBe("750.00");
  });
});

describe("recurring items and next month", () => {
  it("create-next copies recurring items once and predicts statements", async () => {
    const cardId = await newCard("Next Card");
    await me.post("/api/budgets/2034/1/incomes").send({ source: "Salary", amount: "5000", recurring: true });
    await me.post("/api/budgets/2034/1/incomes").send({ source: "Bonus", amount: "100" });
    await me.post("/api/budgets/2034/1/expenses").send({ label: "Rent", amount: "1500", recurring: true });

    expect((await me.get("/api/budgets/2034/2")).body.exists).toBe(false);
    const res = await me.post("/api/budgets/2034/1/create-next");
    expect(res.status).toBe(201);

    const next = await me.get("/api/budgets/2034/2");
    expect(next.body.exists).toBe(true);
    expect(next.body.incomes.map((i: any) => [i.source, i.status, i.displayOrder])).toEqual([["Salary", "pending", 0]]);
    expect(next.body.expenses.map((e: any) => e.label)).toEqual(["Rent"]);
    expect(await statementFor(cardId, 2034, 2)).toMatchObject({ dueDate: "2034-02-25" });

    const again = await me.post("/api/budgets/2034/1/create-next");
    expect(again.status).toBe(400);
    expect(again.body.message).toBe("Next month budget already exists");
  });

  it("a new recurring income is added to later months that exist, without duplicates", async () => {
    await me.post("/api/budgets/2035/3/incomes").send({ source: "Other", amount: "1" });
    await me.post("/api/budgets/2035/5/incomes").send({ source: "Other", amount: "1" });
    await me.post("/api/budgets/2035/2/incomes").send({ source: "Rent in", amount: "700", recurring: true });
    await me.post("/api/budgets/2035/2/incomes").send({ source: "Rent in", amount: "700", recurring: true });

    for (const month of [3, 5]) {
      const res = await me.get(`/api/budgets/2035/${month}`);
      const copies = res.body.incomes.filter((i: any) => i.source === "Rent in");
      expect(copies).toHaveLength(1);
      expect(copies[0]).toMatchObject({ status: "pending", displayOrder: 1 });
    }
    expect(await budgetRows(2035, 4)).toHaveLength(0); // months that don't exist are not created
  });
});

describe("loans the user owes", () => {
  async function loan(body: Record<string, unknown>) {
    const res = await me.post("/api/loans").send(body);
    expect(res.status).toBe(201);
    return res.body.loan;
  }
  async function loanById(id: string) {
    const res = await me.get("/api/loans");
    return res.body.loans.find((l: any) => l.id === id);
  }

  it("un-paying never takes a loan's paid amount below zero (F-014)", async () => {
    const l = await loan({ loanType: "PERSON", name: "Clamp Loan", totalAmount: "1000" });
    await addPaidIncome(2036, 1, "500");
    const exp = await me.post("/api/budgets/2036/1/expenses").send({ label: "Clamp", amount: "300", linkedLoanId: l.id });
    await me.patch(`/api/expenses/${exp.body.expense.id}/status`).send({ status: "done" });
    expect((await loanById(l.id)).paidAmount).toBe("300.00");

    // The user corrects "already paid" to 0, then un-pays the instalment.
    await me.patch(`/api/loans/${l.id}`).send({ loanType: "PERSON", name: "Clamp Loan", totalAmount: "1000", paidAmount: "0" });
    expect((await me.patch(`/api/expenses/${exp.body.expense.id}/status`).send({ status: "pending" })).status).toBe(200);
    expect((await loanById(l.id)).paidAmount).toBe("0.00");
  });

  it("a person loan with no installment: paying through an expense counts towards it", async () => {
    const chand = await loan({ loanType: "PERSON", name: "chand bhai", totalAmount: "100000", paidAmount: "20000" });
    expect(chand).toMatchObject({ loanType: "PERSON", totalAmount: "100000.00", paidAmount: "20000.00", installmentAmount: null, nextDueDate: null });

    const exp = await me.post("/api/budgets/2037/1/expenses").send({ label: "chand bhai", amount: "80000", linkedLoanId: chand.id });
    expect(exp.body.expense.kind).toBe("LOAN");
    await addPaidIncome(2037, 1, "80000");

    await me.patch(`/api/expenses/${exp.body.expense.id}/status`).send({ status: "done" });
    expect((await loanById(chand.id)).paidAmount).toBe("100000.00");

    await me.patch(`/api/expenses/${exp.body.expense.id}/status`).send({ status: "pending" });
    expect((await loanById(chand.id)).paidAmount).toBe("20000.00");

    await me.patch(`/api/expenses/${exp.body.expense.id}/status`).send({ status: "done" });
    await me.patch(`/api/expenses/${exp.body.expense.id}`).send({ label: "chand bhai", amount: "50000" });
    expect((await loanById(chand.id)).paidAmount).toBe("70000.00"); // edit moves the paid total by the difference

    await me.delete(`/api/expenses/${exp.body.expense.id}`);
    expect((await loanById(chand.id)).paidAmount).toBe("20000.00");
  });

  it("older installment-only loans still work", async () => {
    const car = await loan({ name: "Car", installmentAmount: "300", nextDueDate: "2037-02-10" });
    expect(car).toMatchObject({ loanType: "BANK", installmentAmount: "300.00", totalAmount: null, paidAmount: "0.00" });
  });

  it.each([
    ["neither total nor installment", { name: "x" }, "Enter the total loan or the installment amount (totalAmount)"],
    ["paid more than total", { name: "x", totalAmount: "100", paidAmount: "150" }, "Already paid can't be more than the total loan (paidAmount)"],
    ["zero installment", { name: "x", installmentAmount: "0" }, "Installment must be more than 0 (installmentAmount)"],
  ])("rejects %s", async (_name, body, message) => {
    const res = await me.post("/api/loans").send(body);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe(message);
  });

  it("clearing the installment in the edit form clears it", async () => {
    const l = await loan({ name: "Clear me", totalAmount: "500", installmentAmount: "100" });
    await me.patch(`/api/loans/${l.id}`).send({ name: "Clear me", totalAmount: "500", installmentAmount: "" });
    expect((await loanById(l.id)).installmentAmount).toBeNull();
  });
});

describe("to receive", () => {
  async function entry(body: Record<string, unknown>) {
    const res = await me.post("/api/receivables").send(body);
    expect(res.status).toBe(201);
    return res.body.receivable;
  }

  it("records a payback and adds it as income in that month", async () => {
    const ali = await entry({ name: "Ali", totalAmount: "50000", promisedDate: "2037-03-01" });
    expect(ali).toMatchObject({ receivedAmount: "0.00", promisedDate: "2037-03-01" });

    const res = await me.post(`/api/receivables/${ali.id}/payments`).send({ amount: "20000", year: 2037, month: 3 });
    expect(res.status).toBe(200);
    expect(res.body.receivable.receivedAmount).toBe("20000.00");

    const month = await me.get("/api/budgets/2037/3");
    expect(month.body.incomes).toEqual([expect.objectContaining({ source: "Received – Ali", status: "done" })]);
    expect(Number(month.body.incomes[0].amount)).toBe(20000); // relation rows come back via JSON aggregation

    const tooMuch = await me.post(`/api/receivables/${ali.id}/payments`).send({ amount: "40000", year: 2037, month: 3 });
    expect(tooMuch.status).toBe(400);
    expect(tooMuch.body).toMatchObject({ message: "Only 30000 is left to receive from Ali", remaining: "30000.00" });
  });

  it("can record a payback without touching the budget", async () => {
    const sara = await entry({ name: "Sara", totalAmount: "1000" });
    await me.post(`/api/receivables/${sara.id}/payments`).send({ amount: "1000", addAsIncome: false, year: 2037, month: 4 });
    expect((await me.get("/api/budgets/2037/4")).body.exists).toBe(false);
    const list = await me.get("/api/receivables");
    expect(list.body.receivables.find((r: any) => r.id === sara.id).receivedAmount).toBe("1000.00");
  });

  it("validates amounts", async () => {
    expect((await me.post("/api/receivables").send({ name: "x", totalAmount: "0" })).status).toBe(400);
    const res = await me.post("/api/receivables").send({ name: "x", totalAmount: "10", receivedAmount: "20" });
    expect(res.body.message).toBe("Returned amount can't be more than the total (receivedAmount)");
  });

  it("edits, reorders and deletes", async () => {
    const a = await entry({ name: "A", totalAmount: "10" });
    const b = await entry({ name: "B", totalAmount: "20" });
    expect((await me.patch(`/api/receivables/${a.id}`).send({ name: "A2", totalAmount: "15", receivedAmount: "5" })).status).toBe(200);
    await me.post("/api/receivables/reorder").send({ items: [{ id: b.id, displayOrder: 0 }, { id: a.id, displayOrder: 1 }] });
    const list = (await me.get("/api/receivables")).body.receivables.filter((r: any) => [a.id, b.id].includes(r.id));
    expect(list.map((r: any) => r.name)).toEqual(["B", "A2"]);
    expect((await me.delete(`/api/receivables/${a.id}`)).status).toBe(200);
    expect((await me.delete(`/api/receivables/${a.id}`)).status).toBe(404);
  });
});

describe("paid and received dates use the user's local date (F-002b)", () => {
  // The client's "today" may be the UTC date's neighbour (UTC+5 after 19:00 UTC, or west of UTC).
  const utcToday = () => new Date().toISOString().slice(0, 10);
  const shift = (date: string, days: number) => {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };

  it("records the date the client sends when marking an income paid", async () => {
    const tomorrow = shift(utcToday(), 1); // e.g. 02:00 in Pakistan while it is still yesterday in UTC
    const res = await me.post("/api/budgets/2031/3/incomes").send({ source: "Salary", amount: "100" });
    expect((await me.patch(`/api/incomes/${res.body.income.id}/status`).send({ status: "done", clientDate: tomorrow })).status).toBe(200);
    const [row] = await db.select().from(schema.incomes).where(eq(schema.incomes.id, res.body.income.id));
    expect(row.paidDate).toBe(tomorrow);
  });

  it("records the client's date for an expense and for a received payment", async () => {
    const yesterday = shift(utcToday(), -1);
    const exp = await me.post("/api/budgets/2031/3/expenses").send({ label: "Rent", amount: "50" });
    await me.patch(`/api/expenses/${exp.body.expense.id}/status`).send({ status: "done", clientDate: yesterday });
    const [expense] = await db.select().from(schema.expenses).where(eq(schema.expenses.id, exp.body.expense.id));
    expect(expense.paidDate).toBe(yesterday);

    const rec = await me.post("/api/receivables").send({ name: "Zara F-002b", totalAmount: "300" });
    await me.post(`/api/receivables/${rec.body.receivable.id}/payments`).send({ amount: "100", year: 2031, month: 4, clientDate: yesterday });
    const [income] = await db.select().from(schema.incomes).where(eq(schema.incomes.source, "Received – Zara F-002b"));
    expect(income.paidDate).toBe(yesterday);
  });

  it("rejects a date that is not today anywhere (no backdating)", async () => {
    const res = await me.post("/api/budgets/2031/3/incomes").send({ source: "Bonus", amount: "10" });
    const backdated = await me.patch(`/api/incomes/${res.body.income.id}/status`).send({ status: "done", clientDate: shift(utcToday(), -3) });
    expect(backdated.status).toBe(400);
    expect(backdated.body.message).toMatch(/today/);
  });

  it("falls back to the server's UTC date when the client sends none", async () => {
    const res = await me.post("/api/budgets/2031/3/incomes").send({ source: "Gift", amount: "10" });
    await me.patch(`/api/incomes/${res.body.income.id}/status`).send({ status: "done" });
    const [row] = await db.select().from(schema.incomes).where(eq(schema.incomes.id, res.body.income.id));
    expect(row.paidDate).toBe(utcToday());
  });
});

describe("cash-outs stay linked to their card (F-003)", () => {
  const cardBody = (nickname: string) => ({ nickname, statementDay: 5, dueDay: 25, dayDifference: 20, availableLimit: "1000" });

  it("reset restores the limit even after the card was renamed", async () => {
    const id = await newCard("Before Rename", "1000");
    await me.post("/api/budgets/2035/1/cash-out").send({ withdrawals: [{ cardId: id, amount: 400 }] });
    expect(await cardLimit(id)).toBe("600.00");

    expect((await me.patch(`/api/cards/${id}`).send({ ...cardBody("After Rename"), availableLimit: "600" })).status).toBe(200);
    expect((await me.delete("/api/budgets/2035/1/cash-out")).status).toBe(200);
    expect(await cardLimit(id)).toBe("1000.00");
  });

  it("un-confirming a renamed card's cash-out still gives the money back to that card", async () => {
    const id = await newCard("Old Name", "1000");
    await me.post("/api/budgets/2035/2/cash-out").send({ withdrawals: [{ cardId: id, amount: 250 }] });
    await me.patch(`/api/cards/${id}`).send({ ...cardBody("New Name"), availableLimit: "750" });
    const month = await me.get("/api/budgets/2035/2");
    const cashOut = month.body.incomes.find((i: any) => i.cashOutCardId === id);
    await me.patch(`/api/incomes/${cashOut.id}/status`).send({ status: "pending" });
    expect(await cardLimit(id)).toBe("1000.00");
  });

  it("an income merely named like a cash-out does not touch any card limit", async () => {
    const id = await newCard("Lookalike", "1000");
    const res = await me.post("/api/budgets/2035/3/incomes").send({ source: "Cash-out – Lookalike", amount: "300" });
    await me.patch(`/api/incomes/${res.body.income.id}/status`).send({ status: "done" });
    expect(await cardLimit(id)).toBe("1000.00");
    await me.delete(`/api/incomes/${res.body.income.id}`);
    expect(await cardLimit(id)).toBe("1000.00");
  });
});

describe("dashboard in one request (F-012)", () => {
  it("returns the month, cards, loans, receivables and whether next month exists", async () => {
    const cardId = await newCard("Dash Card", "700");
    await me.post("/api/loans").send({ loanType: "PERSON", name: "Dash Loan", totalAmount: "100" });
    await me.post("/api/receivables").send({ name: "Dash Friend", totalAmount: "50" });
    await me.post("/api/budgets/2038/1/incomes").send({ source: "Dash Pay", amount: "10" });
    await me.post("/api/budgets/2038/1/create-next");

    const res = await me.get("/api/dashboard/2038/1");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ exists: true, nextMonthExists: true });
    expect(res.body.incomes.map((i: any) => i.source)).toContain("Dash Pay");
    expect(res.body.cards.find((c: any) => c.id === cardId).availableLimit).toBe("700.00");
    expect(res.body.loans.map((l: any) => l.name)).toContain("Dash Loan");
    expect(res.body.receivables.map((r: any) => r.name)).toContain("Dash Friend");
    expect(res.body.totals).toHaveProperty("balance");

    const empty = await me.get("/api/dashboard/2039/6");
    expect(empty.body).toMatchObject({ exists: false, nextMonthExists: false, incomes: [], expenses: [] });
  });

  it("validates the month and requires a session", async () => {
    expect((await me.get("/api/dashboard/2038/13")).status).toBe(400);
    expect((await request(await createApp()).get("/api/dashboard/2038/1")).status).toBe(401);
  });
});

describe("cash-out and card edits run a fixed number of statements (F-017)", () => {
  it("withdrawing from three cards updates all limits in one statement", async () => {
    const [a, b, c] = [await newCard("Batch A", "500"), await newCard("Batch B", "500"), await newCard("Batch C", "500")];
    const single = vi.spyOn(DatabaseStorage.prototype, "adjustCardLimit");
    const batch = vi.spyOn(DatabaseStorage.prototype, "adjustCardLimits");

    const res = await me.post("/api/budgets/2040/1/cash-out").send({
      withdrawals: [{ cardId: a, amount: 100 }, { cardId: b, amount: 50.25 }, { cardId: c, amount: 10 }, { cardId: a, amount: 0.75 }],
    });
    expect(res.status).toBe(200);
    expect(single).not.toHaveBeenCalled();
    expect(batch).toHaveBeenCalledTimes(1);
    expect([await cardLimit(a), await cardLimit(b), await cardLimit(c)]).toEqual(["399.25", "449.75", "490.00"]);

    // One income per card, the repeated card's amounts added together.
    const month = await me.get("/api/budgets/2040/1");
    // (The month view's relational query returns amounts as JSON numbers: compare values.)
    const byCard = Object.fromEntries(month.body.incomes.map((i: any) => [i.cashOutCardId, Number(i.amount)]));
    expect(byCard).toMatchObject({ [a]: 100.75, [b]: 50.25, [c]: 10 });

    expect((await me.delete("/api/budgets/2040/1/cash-out")).status).toBe(200);
    expect([await cardLimit(a), await cardLimit(b), await cardLimit(c)]).toEqual(["500.00", "500.00", "500.00"]);
  });
});
