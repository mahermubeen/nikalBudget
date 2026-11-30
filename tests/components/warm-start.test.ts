// @vitest-environment jsdom
// Audit finding F-011: a returning signed-in user's dashboard starts loading together
// with the sign-in check; anonymous visitors download nothing extra.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { rememberSignedIn, warmStart, wasSignedIn } from "../../client/src/lib/warmStart";

beforeEach(() => localStorage.clear());

describe("warm start", () => {
  it("loads Home and this month's dashboard right away when the last visit was signed in", () => {
    rememberSignedIn(true);
    const loadHome = vi.fn(() => Promise.resolve());
    const prefetchDashboard = vi.fn(() => Promise.resolve());
    expect(warmStart({ wasSignedIn, loadHome, prefetchDashboard, now: new Date(2026, 10, 30) })).toBe(true);
    expect(loadHome).toHaveBeenCalledTimes(1);
    expect(prefetchDashboard).toHaveBeenCalledWith(2026, 11);
  });

  it("does nothing for a visitor who never signed in, or after logout", () => {
    const loadHome = vi.fn(() => Promise.resolve());
    const prefetchDashboard = vi.fn(() => Promise.resolve());
    expect(warmStart({ wasSignedIn, loadHome, prefetchDashboard })).toBe(false);
    rememberSignedIn(true);
    rememberSignedIn(false);
    expect(warmStart({ wasSignedIn, loadHome, prefetchDashboard })).toBe(false);
    expect(loadHome).not.toHaveBeenCalled();
    expect(prefetchDashboard).not.toHaveBeenCalled();
  });

  it("a failed prefetch (expired session) is harmless", async () => {
    rememberSignedIn(true);
    const ok = warmStart({ wasSignedIn, loadHome: () => Promise.reject(new Error("offline")), prefetchDashboard: () => Promise.reject(new Error("401")) });
    expect(ok).toBe(true);
    await new Promise((r) => setTimeout(r, 0)); // no unhandled rejection
  });
});
