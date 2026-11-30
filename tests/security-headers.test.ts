// vercel.json (static files on Vercel) and server/app.ts (API and `npm start`)
// must send the same hardening headers.
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import { SECURITY_HEADERS } from "../server/httpSecurity";

const vercel = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../vercel.json"), "utf8"));
const allRoutes = vercel.headers.find((h: { source: string }) => h.source === "/(.*)");
const vercelHeaders = Object.fromEntries(allRoutes.headers.map((h: { key: string; value: string }) => [h.key, h.value]));

describe("security headers", () => {
  it.each(Object.entries(SECURITY_HEADERS))("vercel.json sets %s like the server", (name, value) => {
    expect(vercelHeaders[name]).toBe(value);
  });

  it("CSP forbids inline scripts and framing", () => {
    const csp = SECURITY_HEADERS["Content-Security-Policy"];
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it("fonts are self-hosted: no third-party font origins (F-018)", () => {
    const csp = SECURITY_HEADERS["Content-Security-Policy"];
    expect(csp).toContain("font-src 'self'");
    const sources = (name: string) =>
      csp
        .split(";")
        .map((d) => d.trim().split(/\s+/))
        .find(([directive]) => directive === name)
        ?.slice(1);
    expect(sources("font-src")).toEqual(["'self'"]);
    expect(sources("style-src")).toEqual(["'self'", "'unsafe-inline'"]);
    // index.html links to no other origin (fonts, stylesheets, preconnects).
    const html = readFileSync(path.resolve(import.meta.dirname, "../client/index.html"), "utf8");
    const externalHosts = Array.from(html.matchAll(/href="(https?:[^"]+)"/g), (m) => new URL(m[1]).hostname);
    expect(externalHosts).toEqual([]);
  });

  it("the API runs next to the database", () => {
    expect(vercel.regions).toEqual(["sin1"]);
  });
});
