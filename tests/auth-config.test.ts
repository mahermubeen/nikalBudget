import { describe, it, expect, vi } from "vitest";

vi.mock("../server/db", () => ({ db: {}, pool: {} }));
const { assertAuthConfigured, resolveSessionSecret } = await import("../server/supabaseAuth");

describe("auth configuration fails closed in production", () => {
  it("refuses to start in production without Supabase (no demo-login bypass)", () => {
    expect(() => assertAuthConfigured({ NODE_ENV: "production" })).toThrow(/SUPABASE_URL/);
  });

  it("allows the dev bypass only outside production", () => {
    expect(assertAuthConfigured({ NODE_ENV: "development" })).toBe("dev");
  });

  it("uses Supabase when configured", () => {
    expect(assertAuthConfigured({ NODE_ENV: "production", SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "k" })).toBe(
      "supabase",
    );
  });

  it("requires a strong SESSION_SECRET in production", () => {
    expect(() => resolveSessionSecret({ NODE_ENV: "production" })).toThrow(/SESSION_SECRET/);
    expect(() => resolveSessionSecret({ NODE_ENV: "production", SESSION_SECRET: "short" })).toThrow(/SESSION_SECRET/);
    const strong = "x".repeat(32);
    expect(resolveSessionSecret({ NODE_ENV: "production", SESSION_SECRET: strong })).toBe(strong);
  });

  it("generates a random secret in dev when none is set", () => {
    const a = resolveSessionSecret({ NODE_ENV: "development" });
    const b = resolveSessionSecret({ NODE_ENV: "development" });
    expect(a).toHaveLength(64);
    expect(a).not.toBe(b);
  });
});
