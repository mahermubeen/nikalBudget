// @vitest-environment jsdom
// Settings, split into sections (audit finding F-027): validation matches the server,
// and the password form sends only a valid change.
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { queryClient } from "../../client/src/lib/queryClient";
import { profileProblem, passwordChangeProblem, MIN_PASSWORD_LENGTH } from "../../client/src/components/settings/validation";
import { PasswordSection } from "../../client/src/components/settings/PasswordSection";
import { server, setupComponentTests } from "./setup";

setupComponentTests();

describe("settings validation", () => {
  it("profile needs a first name and a valid email", () => {
    expect(profileProblem({ firstName: " ", email: "a@example.com" })).toMatch(/First name/);
    expect(profileProblem({ firstName: "A", email: "nope" })).toMatch(/valid email/);
    expect(profileProblem({ firstName: "A", email: "a@example.com" })).toBeNull();
  });

  it("password rules match the server (min 8, confirmed)", () => {
    expect(MIN_PASSWORD_LENGTH).toBe(8);
    expect(passwordChangeProblem({ current: "", next: "longenough", confirm: "longenough" })).toMatch(/Current password/);
    expect(passwordChangeProblem({ current: "x", next: "short7c", confirm: "short7c" })).toMatch(/at least 8/);
    expect(passwordChangeProblem({ current: "x", next: "longenough", confirm: "different" })).toMatch(/don't match/);
    expect(passwordChangeProblem({ current: "x", next: "longenough", confirm: "longenough" })).toBeNull();
  });
});

describe("PasswordSection", () => {
  it("sends the change only when valid, and says 8 characters", async () => {
    const posted = vi.fn();
    server.use(
      http.post("*/api/settings/change-password", async ({ request }) => {
        posted(await request.json());
        return HttpResponse.json({ message: "ok" });
      }),
    );
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={queryClient}>
        <PasswordSection />
      </QueryClientProvider>,
    );
    expect(screen.getByPlaceholderText("At least 8 characters")).toBeTruthy();

    await user.type(screen.getByTestId("input-current-password"), "old-password");
    await user.type(screen.getByTestId("input-new-password"), "short");
    await user.type(screen.getByTestId("input-confirm-password"), "short");
    await user.click(screen.getByTestId("button-change-password"));
    expect(posted).not.toHaveBeenCalled();

    await user.clear(screen.getByTestId("input-new-password"));
    await user.clear(screen.getByTestId("input-confirm-password"));
    await user.type(screen.getByTestId("input-new-password"), "new-password-1");
    await user.type(screen.getByTestId("input-confirm-password"), "new-password-1");
    await user.click(screen.getByTestId("button-change-password"));
    await vi.waitFor(() => expect(posted).toHaveBeenCalledWith({ currentPassword: "old-password", newPassword: "new-password-1" }));
  });
});
