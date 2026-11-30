// @vitest-environment jsdom
// Audit findings F-001 and F-002 at the component level: switching cards while a
// statements request is slow must not link the bill to the previous card, and the
// statement period shows the stored dates.
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse, delay } from "msw";
import { AddExpenseDialog } from "../../client/src/components/AddExpenseDialog";
import { server, setupComponentTests } from "./setup";

setupComponentTests();

const card = (id: string, nickname: string) =>
  ({ id, nickname, statementDay: 27, dueDay: 5, dayDifference: 9, availableLimit: "50000.00", totalLimit: "100000.00" }) as any;
const statement = (id: string, cardId: string) => ({
  id,
  cardId,
  year: 2026,
  month: 11,
  statementDate: "2026-11-27",
  dueDate: "2026-12-06",
  totalDue: "0.00",
});

function renderDialog(onAdd = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AddExpenseDialog
        open
        onOpenChange={() => {}}
        onAdd={onAdd}
        cards={[card("card-a", "Alfa"), card("card-b", "Bravo")]}
        loans={[]}
        currentYear={2026}
        currentMonth={11}
      />
    </QueryClientProvider>,
  );
  return onAdd;
}

async function pickCard(user: ReturnType<typeof userEvent.setup>, nickname: string) {
  await user.click(screen.getByTestId("select-expense-card"));
  await user.click(await screen.findByRole("option", { name: new RegExp(nickname) }));
}

describe("AddExpenseDialog", () => {
  it("links the bill to the selected card even when the previous card's statements arrive last", async () => {
    server.use(
      http.all("*/api/cards/:cardId/statements", async ({ params }) => {
        if (params.cardId === "card-a") await delay(300); // Alfa answers late
        return HttpResponse.json({ statements: [statement(`${params.cardId}-nov`, String(params.cardId))] });
      }),
    );
    const user = userEvent.setup();
    const onAdd = renderDialog();

    await user.type(screen.getByTestId("input-expense-label"), "Card bill");
    await user.type(screen.getByTestId("input-expense-amount"), "1500");
    await pickCard(user, "Alfa");
    await pickCard(user, "Bravo"); // switch before Alfa's response
    await new Promise((r) => setTimeout(r, 400)); // Alfa's late response has now arrived

    await waitFor(() => expect(screen.getByTestId("select-expense-statement")).toBeTruthy());
    await user.click(screen.getByTestId("button-submit-expense"));

    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAdd.mock.calls[0][0]).toMatchObject({ label: "Card bill", statementId: "card-b-nov" });
  });

  it("shows the statement period with the stored dates west of UTC (no time-zone shift)", async () => {
    const tz = process.env.TZ;
    process.env.TZ = "America/New_York"; // new Date("YYYY-MM-DD") is a day early here
    onTestFinished(() => {
      process.env.TZ = tz;
    });
    server.use(
      http.all("*/api/cards/:cardId/statements", ({ params }) =>
        HttpResponse.json({ statements: [statement(`${params.cardId}-nov`, String(params.cardId))] }),
      ),
    );
    const user = userEvent.setup();
    renderDialog();
    await pickCard(user, "Bravo");
    const trigger = await screen.findByTestId("select-expense-statement");
    await waitFor(() => expect(within(trigger).getByText(/Nov 27 - Dec 6/)).toBeTruthy());
  });
});
