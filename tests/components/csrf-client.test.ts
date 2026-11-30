// @vitest-environment jsdom
// The client echoes the CSRF cookie in X-CSRF-Token on writes (server/csrf.ts).
import { describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { apiRequest } from "../../client/src/lib/queryClient";
import { readCsrfToken } from "../../client/src/lib/csrf";
import { server, setupComponentTests } from "./setup";

setupComponentTests();

describe("client CSRF header", () => {
  it("reads the token cookie (production or development name)", () => {
    document.cookie = "nb.csrf=abc.def; path=/";
    expect(readCsrfToken()).toBe("abc.def");
  });

  it("apiRequest sends the token on writes, not on reads", async () => {
    document.cookie = "nb.csrf=tok.sig; path=/";
    const seen: Record<string, string | null> = {};
    server.use(
      http.post("*/api/cards", ({ request }) => {
        seen.post = request.headers.get("x-csrf-token");
        return HttpResponse.json({}, { status: 201 });
      }),
      http.get("*/api/cards", ({ request }) => {
        seen.get = request.headers.get("x-csrf-token");
        return HttpResponse.json({ cards: [] });
      }),
    );
    await apiRequest("POST", "/api/cards", { nickname: "x" });
    await apiRequest("GET", "/api/cards");
    expect(seen.post).toBe("tok.sig");
    expect(seen.get).toBeNull();
  });
});
