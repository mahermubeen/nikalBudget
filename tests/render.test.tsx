// Smoke test: the real pages render with the installed React, without a browser.
// Catches runtime breakage from React/Radix/dnd-kit/wouter upgrades that types and
// the bundler don't (e.g. a removed API only hit while rendering). Home is rendered
// signed in with a realistic month, so every list and section is exercised.
import { describe, it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Router } from "wouter";
import type { ComponentType } from "react";
import Landing from "../client/src/pages/landing";
import Login from "../client/src/pages/login";
import Signup from "../client/src/pages/signup";
import Home from "../client/src/pages/home";
import Settings from "../client/src/pages/settings";

const now = new Date();
const year = now.getFullYear();
const month = now.getMonth() + 1;
const nextYear = month === 12 ? year + 1 : year;
const nextMonth = month === 12 ? 1 : month + 1;

const user = { id: "u1", email: "demo@example.com", firstName: "Demo", lastName: "User", currencyCode: "PKR" };
const budgetMonth = {
  exists: true,
  budget: { id: "b1", userId: "u1", year, month, balanceUsed: "0.00" },
  incomes: [{ id: "i1", budgetId: "b1", source: "Salary", amount: "90000.00", recurring: true, status: "done", paidDate: null, displayOrder: 0 }],
  expenses: [
    { id: "e1", budgetId: "b1", label: "Rent", amount: "40000.00", recurring: true, status: "pending", kind: "REGULAR", dueDate: null, displayOrder: 0 },
    { id: "e2", budgetId: "b1", label: "chand bhai", amount: "20000.00", recurring: false, status: "done", kind: "LOAN", linkedLoanId: "l1", dueDate: null, displayOrder: 1 },
  ],
  cardStatements: [],
  totals: { incomeTotal: 90000, cardsTotal: 0, nonCardExpensesTotal: 60000, totalExpenses: 60000, afterCardPayments: 90000, balanceUsed: 0, balance: 70000, need: 0 },
};
const signedIn: [unknown[], unknown][] = [
  [["/api/auth/user"], user],
  [["/api/budgets", year, month], budgetMonth],
  [["/api/budgets", nextYear, nextMonth], { ...budgetMonth, exists: false, budget: null, incomes: [], expenses: [] }],
  [["/api/cards", year, month], { cards: [{ id: "c1", nickname: "Js bank", last4: "2727", statementDay: 27, dueDay: 17, dayDifference: 20, firstStatementDate: "2026-11-27", billingCycleDays: 30, totalLimit: "250000.00", availableLimit: "880.15", displayOrder: 0 }] }],
  [["/api/loans"], { loans: [
    { id: "l1", name: "chand bhai", loanType: "PERSON", totalAmount: "100000.00", paidAmount: "20000.00", installmentAmount: null, nextDueDate: null, displayOrder: 0 },
    { id: "l2", name: "Car", loanType: "BANK", totalAmount: null, paidAmount: "0.00", installmentAmount: "16550.00", nextDueDate: "2026-12-15", displayOrder: 1 },
  ] }],
  [["/api/receivables"], { receivables: [{ id: "r1", name: "Ali", totalAmount: "50000.00", receivedAmount: "20000.00", promisedDate: "2026-01-01", displayOrder: 0 }] }],
];

function render(Page: ComponentType, path: string, seed: [unknown[], unknown][] = []) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  for (const [key, data] of seed) client.setQueryData(key, data);
  return renderToString(
    <QueryClientProvider client={client}>
      <Router ssrPath={path}>
        <Page />
      </Router>
    </QueryClientProvider>,
  );
}

describe("pages render", () => {
  it.each([
    ["landing", Landing, "/"],
    ["login", Login, "/login"],
    ["signup", Signup, "/signup"],
  ] as const)("%s", (_name, Page, path) => {
    expect(render(Page, path).length).toBeGreaterThan(100);
  });

  it("the login page shows its form", () => {
    expect(render(Login, "/login")).toMatch(/type="email"/);
  });

  it("home, signed in, shows every section with plain amounts", () => {
    const html = render(Home, "/", signedIn);
    for (const text of ["Salary", "Rent", "Js bank", "chand bhai", "Person I owe", "Car", "To Receive", "Ali", "Received"]) {
      expect(html).toContain(text);
    }
    expect(html).toContain("Was promised by"); // overdue promise is flagged
    expect(html).not.toContain(".00"); // money shows without trailing zeros
  });

  it("settings, signed in", () => {
    // The form fields are filled in an effect (not run when rendering to a string).
    expect(render(Settings, "/settings", signedIn)).toMatch(/<h1[^>]*>Settings<\/h1>/);
  });
});
