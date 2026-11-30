// Audit finding F-029: every /api route is rate-limited per client IP.
import { describe, it, expect, vi } from "vitest";
import express from "express";
import request from "supertest";

process.env.NODE_ENV = "test";
process.env.SUPABASE_URL = "";
process.env.SUPABASE_ANON_KEY = "";
process.env.DATABASE_URL = "postgres://unused@localhost/unused";
vi.mock("../server/db", async () => {
  const { createTestDb } = await import("./helpers/testDb");
  const { db, client } = await createTestDb();
  return { db, pool: client };
});
vi.mock("connect-pg-simple", async () => ({ default: (session: any) => class extends session.MemoryStore {} }));

const { createApiLimiter } = await import("../server/pageLimiter");
const { default: createApp } = await import("../server/app");

describe("API rate limit", () => {
  it("answers 429 with a message once a client goes over the limit", async () => {
    const app = express();
    app.set("trust proxy", 1);
    app.use("/api", createApiLimiter(3));
    app.get("/api/thing", (_req, res) => res.json({ ok: true }));
    const from = (ip: string) => request(app).get("/api/thing").set("X-Forwarded-For", ip);

    for (let i = 0; i < 3; i++) expect((await from("203.0.113.1")).status).toBe(200);
    const blocked = await from("203.0.113.1");
    expect(blocked.status).toBe(429);
    expect(blocked.body.message).toMatch(/Too many requests/);
    expect((await from("203.0.113.2")).status).toBe(200); // other clients unaffected
  });

  it("is applied to every /api route of the app", async () => {
    const res = await request(await createApp()).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.headers.ratelimit ?? res.headers["ratelimit-policy"]).toBeDefined();
    const authed = await request(await createApp()).get("/api/cards");
    expect(authed.headers.ratelimit ?? authed.headers["ratelimit-policy"]).toBeDefined();
  });
});
