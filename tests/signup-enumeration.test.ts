// Audit finding F-005: sign-up must not reveal whether an email is registered.
// Runs the real routes in Supabase mode with the Supabase client mocked.
import { describe, it, expect, beforeAll, vi } from "vitest";
import request from "supertest";
import { withCsrf } from "./helpers/csrf";

process.env.NODE_ENV = "test";
process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_ANON_KEY = "test-anon-key";
process.env.DATABASE_URL = "postgres://unused@localhost/unused";

const signUp = vi.fn();
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: { signUp } }) }));
vi.mock("../server/db", async () => {
  const { createTestDb } = await import("./helpers/testDb");
  const { db, client } = await createTestDb();
  return { db, pool: client };
});
vi.mock("connect-pg-simple", async () => ({ default: (session: any) => class extends session.MemoryStore {} }));

const { default: createApp } = await import("../server/app");
const { storage } = await import("../server/storage");
const { signupErrorResponse, SIGNUP_CHECK_EMAIL } = await import("../server/supabaseAuth");

let app: Awaited<ReturnType<typeof createApp>>;
beforeAll(async () => {
  app = await createApp();
  await storage.upsertUser({ id: "existing-user", email: "taken@example.com", firstName: "T", lastName: "", profileImageUrl: null });
});

const body = (email: string) => ({ email, password: "correct horse battery", firstName: "A", lastName: "B" });

describe("sign-up does not reveal registered emails", () => {
  it("answers an existing email (fake user, no identities) exactly like a new one", async () => {
    signUp.mockResolvedValueOnce({ data: { user: { id: "new-1", email: "new@example.com", identities: [{ id: "i" }] }, session: null }, error: null });
    const fresh = await (await withCsrf(request.agent(app))).post("/api/auth/signup").send(body("new@example.com"));

    signUp.mockResolvedValueOnce({ data: { user: { id: "fake-2", email: "taken@example.com", identities: [] }, session: null }, error: null });
    const taken = await (await withCsrf(request.agent(app))).post("/api/auth/signup").send(body("taken@example.com"));

    expect(fresh.status).toBe(200);
    expect(taken.status).toBe(fresh.status);
    expect(taken.body).toEqual(fresh.body);
    expect(taken.body).toEqual(SIGNUP_CHECK_EMAIL);
  });

  it("answers an 'already registered' error like a new account", async () => {
    signUp.mockResolvedValueOnce({ data: { user: null, session: null }, error: { message: "User already registered" } });
    const res = await (await withCsrf(request.agent(app))).post("/api/auth/signup").send(body("taken@example.com"));
    expect(res.status).toBe(200);
    expect(res.body).toEqual(SIGNUP_CHECK_EMAIL);
  });

  it("still shows other errors, such as a weak password", () => {
    expect(signupErrorResponse({ message: "Password should contain at least one number" })).toEqual({
      status: 400,
      body: { message: "Password should contain at least one number" },
    });
  });
});
