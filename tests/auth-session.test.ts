// The Supabase-mode session check (isAuthenticated): valid token, expired token
// refreshed once, and an expired session. Guards the F-027 refactor.
import { describe, it, expect, beforeEach, vi } from "vitest";
import request from "supertest";
import { withCsrf } from "./helpers/csrf";

process.env.NODE_ENV = "test";
process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_ANON_KEY = "test-anon-key";
process.env.DATABASE_URL = "postgres://unused@localhost/unused";

const auth = { signInWithPassword: vi.fn(), getUser: vi.fn(), refreshSession: vi.fn(), signUp: vi.fn() };
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth }) }));
vi.mock("../server/db", async () => {
  const { createTestDb } = await import("./helpers/testDb");
  const { db, client } = await createTestDb();
  return { db, pool: { query: (q: string) => client.query(q) } };
});
vi.mock("connect-pg-simple", async () => ({ default: (session: any) => class extends session.MemoryStore {} }));

const { default: createApp } = await import("../server/app");

const user = { id: "user-1", email: "user@example.com", user_metadata: {} };
let tokenN = 0;
async function signedInAgent() {
  const token = `access-${++tokenN}`; // unique per test: the server caches validated tokens
  auth.signInWithPassword.mockResolvedValueOnce({ data: { user, session: { access_token: token, refresh_token: `refresh-${tokenN}` } }, error: null });
  const agent = await withCsrf(request.agent(await createApp()));
  const res = await agent.post("/api/auth/signin").send({ email: user.email, password: "pw" });
  expect(res.status).toBe(200);
  return agent;
}

beforeEach(() => vi.clearAllMocks());

describe("session check in Supabase mode", () => {
  it("accepts a valid access token", async () => {
    const agent = await signedInAgent();
    auth.getUser.mockResolvedValueOnce({ data: { user }, error: null });
    expect((await agent.get("/api/auth/user")).status).toBe(200);
  });

  it("refreshes an expired access token once and keeps the user signed in", async () => {
    const agent = await signedInAgent();
    auth.getUser.mockResolvedValue({ data: { user: null }, error: { message: "expired" } });
    auth.refreshSession.mockResolvedValueOnce({ data: { user, session: { access_token: "fresh", refresh_token: "fresh-r" } }, error: null });
    expect((await agent.get("/api/auth/user")).status).toBe(200);
    expect(auth.refreshSession).toHaveBeenCalledTimes(1);
  });

  it("answers 401 'Session expired' when the refresh fails too", async () => {
    const agent = await signedInAgent();
    auth.getUser.mockResolvedValue({ data: { user: null }, error: { message: "expired" } });
    auth.refreshSession.mockResolvedValueOnce({ data: { user: null, session: null }, error: { message: "invalid" } });
    const res = await agent.get("/api/auth/user");
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/Session expired/);
  });

  it("answers 401 without a session", async () => {
    const res = await request(await createApp()).get("/api/auth/user");
    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Unauthorized");
  });
});
