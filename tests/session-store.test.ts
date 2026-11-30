// Audit finding F-009: the session store must not write to the database on every
// request, and expired sessions are still cleaned up.
import { describe, it, expect, vi } from "vitest";
import { sql } from "drizzle-orm";

vi.mock("../server/db", () => ({ db: {}, pool: {} }));
const { SESSION_STORE_OPTIONS, pruneExpiredSessions } = await import("../server/supabaseAuth");
const { createTestDb } = await import("./helpers/testDb");

describe("session store", () => {
  it("does not touch the session row on every request and runs no prune timer", () => {
    const options = SESSION_STORE_OPTIONS(7 * 24 * 60 * 60 * 1000);
    expect(options.disableTouch).toBe(true);
    expect(options.pruneSessionInterval).toBe(false);
    expect(options.ttl).toBe(7 * 24 * 60 * 60); // seconds, as connect-pg-simple expects
  });

  it("pruning deletes only expired sessions", async () => {
    const { db, client } = await createTestDb();
    await db.execute(sql`INSERT INTO sessions (sid, sess, expire) VALUES
      ('old', '{}', now() - interval '1 day'), ('live', '{}', now() + interval '1 day')`);
    await pruneExpiredSessions({ query: (q: string) => client.query(q) });
    const res: any = await db.execute(sql`SELECT sid FROM sessions ORDER BY sid`);
    expect((res.rows ?? res).map((r: any) => r.sid)).toEqual(["live"]);
  });

  it("a failing prune never fails the sign-in", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(pruneExpiredSessions({ query: () => Promise.reject(new Error("db down")) })).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });
});
