// CSRF token on every state-changing /api request (signed double-submit cookie,
// server/csrf.ts). Fixes CodeQL js/missing-token-validation on PR #29.
import { describe, it, expect, afterEach, vi } from "vitest";
import express from "express";
import request from "supertest";
import { csrfCookieFrom } from "./helpers/csrf";

vi.mock("../server/db", () => ({ db: {}, pool: {} }));
process.env.SESSION_SECRET = "x".repeat(40); // fake, long enough for production mode
const { csrfProtection, newCsrfValue, CSRF_FAILED_MESSAGE } = await import("../server/csrf");

function app() {
  const a = express();
  a.use(express.json());
  a.use("/api", csrfProtection);
  a.get("/api/thing", (_req, res) => res.json({ ok: true }));
  a.post("/api/thing", (_req, res) => res.status(201).json({ ok: true }));
  return a;
}

const nodeEnv = process.env.NODE_ENV;
afterEach(() => {
  process.env.NODE_ENV = nodeEnv;
});

describe("CSRF token", () => {
  it("a GET sets a readable, SameSite=Lax token cookie", async () => {
    const res = await request(app()).get("/api/thing");
    expect(res.status).toBe(200);
    const cookie = res.headers["set-cookie"]![0];
    expect(cookie).toMatch(/^nb\.csrf=[0-9a-f]{64}\.[0-9a-f]{64};/);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).not.toMatch(/HttpOnly/i); // the page must read it to echo it
  });

  it("a write without the header is refused", async () => {
    const agent = request.agent(app());
    await agent.get("/api/thing");
    const res = await agent.post("/api/thing").send({});
    expect(res.status).toBe(403);
    expect(res.body.message).toBe(CSRF_FAILED_MESSAGE);
  });

  it("a write with the matching header goes through", async () => {
    const agent = request.agent(app());
    const token = csrfCookieFrom((await agent.get("/api/thing")).headers["set-cookie"]);
    expect((await agent.post("/api/thing").set("X-CSRF-Token", token!).send({})).status).toBe(201);
  });

  it("a header that doesn't match the cookie is refused (another user's token)", async () => {
    const agent = request.agent(app());
    await agent.get("/api/thing");
    const someoneElses = newCsrfValue();
    expect((await agent.post("/api/thing").set("X-CSRF-Token", someoneElses).send({})).status).toBe(403);
  });

  it("a forged token (planted cookie + same header, wrong signature) is refused", async () => {
    const forged = `${"a".repeat(64)}.${"b".repeat(64)}`;
    const res = await request(app()).post("/api/thing").set("Cookie", `nb.csrf=${forged}`).set("X-CSRF-Token", forged).send({});
    expect(res.status).toBe(403);
  });

  it("a cross-site form post (cookie sent, header impossible) is refused", async () => {
    const agent = request.agent(app());
    await agent.get("/api/thing");
    const res = await agent.post("/api/thing").type("form").send("amount=1");
    expect(res.status).toBe(403);
  });

  it("in production the cookie is __Host- prefixed and Secure", async () => {
    process.env.NODE_ENV = "production";
    const cookie = (await request(app()).get("/api/thing")).headers["set-cookie"]![0];
    expect(cookie).toMatch(/^__Host-nb\.csrf=/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/Path=\//);
    expect(cookie).not.toMatch(/Domain=/i);
  });
});
