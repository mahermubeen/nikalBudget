// Audit finding F-024: the deployed /service-worker.js only cleans up old installs.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "fs";
import path from "path";

const source = readFileSync(path.resolve(import.meta.dirname, "../client/public/service-worker.js"), "utf8");

describe("retired service worker", () => {
  it("never serves anything from a cache", () => {
    expect(source).not.toMatch(/addEventListener\(\s*["']fetch["']/);
    expect(source).not.toMatch(/cache\.(put|add|addAll)\(/);
  });

  it("on activation deletes every cache, unregisters itself and reloads open tabs", async () => {
    const listeners: Record<string, (e: any) => void> = {};
    const deleted: string[] = [];
    const navigated: string[] = [];
    const scope = {
      addEventListener: (type: string, fn: (e: any) => void) => (listeners[type] = fn),
      skipWaiting: vi.fn(),
      registration: { unregister: vi.fn(async () => true) },
      clients: { matchAll: async () => [{ url: "https://app.example/", navigate: (u: string) => navigated.push(u) }] },
    };
    const caches = { keys: async () => ["budget-nikal-v3", "other"], delete: async (k: string) => deleted.push(k) };
    new Function("self", "caches", source)(scope, caches);

    listeners.install({});
    expect(scope.skipWaiting).toHaveBeenCalled();
    let done: Promise<unknown> = Promise.resolve();
    listeners.activate({ waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
    expect(deleted).toEqual(["budget-nikal-v3", "other"]);
    expect(scope.registration.unregister).toHaveBeenCalled();
    expect(navigated).toEqual(["https://app.example/"]);
  });
});
