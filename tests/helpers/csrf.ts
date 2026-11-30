// Supertest agents act like the browser app: one GET gives them the CSRF cookie
// (server/csrf.ts), and every later request echoes it in X-CSRF-Token.
import type request from "supertest";

type Agent = ReturnType<typeof request.agent>;

export function csrfCookieFrom(setCookie: string[] | string | undefined): string | undefined {
  const cookies = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const line = cookies.find((c) => /^(__Host-)?nb\.csrf=/.test(c));
  return line ? decodeURIComponent(line.split(";")[0].split("=").slice(1).join("=")) : undefined;
}

/** Gives the agent a CSRF token and sends it on every request from now on. */
export async function withCsrf<T extends Agent>(agent: T): Promise<T> {
  const res = await agent.get("/api/health");
  const token = csrfCookieFrom(res.headers["set-cookie"]);
  if (!token) throw new Error("no CSRF cookie set by GET /api/health");
  agent.set("X-CSRF-Token", token);
  return agent;
}
