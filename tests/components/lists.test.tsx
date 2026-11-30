// @vitest-environment jsdom
// Audit finding F-019: the income, expense and card lists share SortableList and render
// each row once (they used to render a mobile and a desktop copy of every row).
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ExpenseList } from "../../client/src/components/ExpenseList";
import { IncomeList } from "../../client/src/components/IncomeList";
import { CardsList } from "../../client/src/components/CardsList";
import { setupComponentTests } from "./setup";

setupComponentTests();

const expense = (id: string, extra: Record<string, unknown> = {}) =>
  ({ id, budgetId: "b1", label: `Expense ${id}`, amount: "1500.00", recurring: false, status: "pending", paidDate: null, kind: "REGULAR", linkedCardStatementId: null, linkedLoanId: null, displayOrder: 0, createdAt: null, dueDate: null, ...extra }) as any;
const income = (id: string) =>
  ({ id, budgetId: "b1", source: `Income ${id}`, amount: "90000.00", recurring: true, status: "done", paidDate: "2026-11-05", displayOrder: 0, cashOutCardId: null, createdAt: null }) as any;
const card = (id: string) =>
  ({ id, userId: "u1", nickname: `Card ${id}`, issuer: "Bank", last4: "1234", statementDay: 27, dueDay: 17, dayDifference: 20, firstStatementDate: null, billingCycleDays: 30, totalLimit: "250000.00", availableLimit: "880.15", displayOrder: 0, createdAt: null }) as any;

const noop = () => {};

describe("lists render each row once", () => {
  it("expenses", async () => {
    const onToggleStatus = vi.fn();
    const onDelete = vi.fn();
    render(
      <ExpenseList
        expenses={[expense("e1"), expense("e2", { kind: "CARD_BILL", dueDate: "2026-12-06" })]}
        currencyCode="PKR"
        onAdd={noop}
        onToggleStatus={onToggleStatus}
        onEdit={noop}
        onDelete={onDelete}
        onReorder={noop}
      />,
    );
    expect(screen.getAllByTestId("text-expense-label-e1")).toHaveLength(1);
    expect(screen.getAllByTestId("text-expense-due-date-e2")).toHaveLength(1);
    expect(screen.queryByTestId("button-edit-expense-e2")).toBeNull(); // card bills aren't edited
    await userEvent.click(screen.getByTestId("checkbox-expense-e1"));
    expect(onToggleStatus).toHaveBeenCalledWith("e1", "pending");
    await userEvent.click(screen.getByRole("button", { name: "Delete Expense e2" }));
    expect(onDelete).toHaveBeenCalledWith("e2");
  });

  it("incomes", () => {
    render(<IncomeList incomes={[income("i1")]} currencyCode="PKR" onAdd={noop} onToggleStatus={noop} onEdit={noop} onDelete={noop} onReorder={noop} />);
    expect(screen.getAllByTestId("text-income-source-i1")).toHaveLength(1);
    expect(screen.getAllByTestId("text-income-paid-date-i1")).toHaveLength(1);
  });

  it("cards, with this month's statement dates", () => {
    const onEdit = vi.fn();
    render(<CardsList cards={[card("c1")]} currencyCode="PKR" currentYear={2026} currentMonth={11} onAdd={noop} onEdit={onEdit} onDelete={noop} onReorder={noop} />);
    expect(screen.getAllByTestId("text-card-nickname-c1")).toHaveLength(1);
    expect(screen.getByText("Statement: Nov 27 - Due: Dec 17")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Drag to reorder" })).toHaveLength(1);
  });
});
