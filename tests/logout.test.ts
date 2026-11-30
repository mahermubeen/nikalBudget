// Audit finding F-026: logging out changes state, so it must not be reachable by GET
// (a link or <img> on another site) and cross-site POSTs are refused.
import { describe, it, expect, beforeEach, vi } from "vitest";
import request from "supertest";
import { withCsrf } from "./helpers/csrf";

process.env.NODE_ENV = "test";
process.env.SUPABASE_URL = ""; // dev-auth mode: GET /api/login signs in a demo user
process.env.SUPABASE_ANON_KEY = "";
process.env.DATABASE_URL = "postgres://unused@localhost/unused";

vi.mock("../server/db", async () => {
  const { createTestDb } = await import("./helpers/testDb");
  const { db, client } = await createTestDb();
  return { db, pool: client };
});
vi.mock("connect-pg-simple", async () => ({ default: (session: any) => class extends session.MemoryStore {} }));

const { default: createApp } = await import("../server/app");

let me: ReturnType<typeof request.agent>;
beforeEach(async () => {
  me = await withCsrf(request.agent(await createApp()));
  expect((await me.get("/api/login")).status).toBe(302);
  expect((await me.get("/api/auth/user")).status).toBe(200);
});

describe("logout", () => {
  it("GET /api/logout no longer signs the user out", async () => {
    const res = await me.get("/api/logout");
    expect(res.status).toBe(405);
    expect(res.headers.allow).toBe("POST");
    expect((await me.get("/api/auth/user")).status).toBe(200);
  });

  it("a cross-site POST is refused", async () => {
    const res = await me.post("/api/logout").set("Sec-Fetch-Site", "cross-site");
    expect(res.status).toBe(403);
    expect((await me.get("/api/auth/user")).status).toBe(200);
  });

  it("a same-site POST ends the session", async () => {
    const res = await me.post("/api/logout").set("Sec-Fetch-Site", "same-origin");
    expect(res.status).toBe(204);
    expect((await me.get("/api/auth/user")).status).toBe(401);
  });
});
