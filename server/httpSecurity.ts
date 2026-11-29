// Small, dependency-free request helpers used by server/app.ts (and unit tests).
import type { Request } from "express";

export const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Strips control characters (newlines etc.) so a request path cannot forge log lines. */
export function sanitizeForLog(value: string): string {
  // Newlines first (the pattern log-injection scanners recognise), then any other control characters.
  return value.replace(/\r|\n/g, "?").replace(/[^\x20-\x7e]/g, "?").slice(0, 200);
}

/**
 * True when a browser says the request comes from another site.
 *
 * Modern browsers send Sec-Fetch-Site, which is authoritative and does not
 * depend on proxy Host headers. Only when it is missing (older browsers) do we
 * compare the Origin header with the request host. Non-browser clients send
 * neither header and are not treated as cross-site.
 */
export function isCrossSiteRequest(req: Request): boolean {
  const fetchSite = req.get("sec-fetch-site");
  if (fetchSite) return fetchSite === "cross-site";

  const origin = req.get("origin");
  if (!origin) return false;
  const host = req.get("x-forwarded-host") || req.get("host");
  try {
    return new URL(origin).host !== host;
  } catch {
    return true; // malformed or "null" origin
  }
}
