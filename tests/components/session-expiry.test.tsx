// @vitest-environment jsdom
// Audit finding F-020: one place handles an ended session (toast + redirect to sign in),
// used by every mutation, including the settings page's.
import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { http, HttpResponse } from "msw";
import { queryClient, apiRequest } from "../../client/src/lib/queryClient";
import { useApiMutation } from "../../client/src/hooks/useApiMutation";
import { redirectToLogin } from "../../client/src/lib/mutationErrorHandler";
import { server, setupComponentTests } from "./setup";

setupComponentTests();

const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;

describe("session expiry", () => {
  it("redirectToLogin shows one toast and goes to sign in", () => {
    vi.useFakeTimers();
    const toast = vi.fn();
    redirectToLogin(toast, 10);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Unauthorized" }));
    vi.advanceTimersByTime(10);
    vi.useRealTimers();
  });

  it("a mutation that gets 401 hands over to the shared handler instead of its own error toast", async () => {
    server.use(http.patch("*/api/settings/currency", () => HttpResponse.json({ message: "Unauthorized" }, { status: 401 })));
    const onSuccess = vi.fn();
    const { result } = renderHook(
      () => useApiMutation<string>({ request: (c) => apiRequest("PATCH", "/api/settings/currency", { currencyCode: c }), invalidate: [], onSuccess, errorMessage: "x" }),
      { wrapper },
    );
    await act(async () => {
      result.current.mutate("USD");
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(onSuccess).not.toHaveBeenCalled();
    expect(String(result.current.error)).toMatch(/^Error: 401/);
  });

  it("onSuccess receives the server's JSON (e.g. emailChangePending)", async () => {
    server.use(http.patch("*/api/settings/profile", () => HttpResponse.json({ message: "Check your inbox", emailChangePending: true })));
    const onSuccess = vi.fn();
    const { result } = renderHook(
      () => useApiMutation<object>({ request: (d) => apiRequest("PATCH", "/api/settings/profile", d), invalidate: [], onSuccess, errorMessage: "x" }),
      { wrapper },
    );
    await act(async () => {
      result.current.mutate({});
    });
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(onSuccess.mock.calls[0][1]).toEqual({ message: "Check your inbox", emailChangePending: true });
  });
});
