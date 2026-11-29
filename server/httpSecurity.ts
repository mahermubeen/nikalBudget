// Small, dependency-free request helpers used by server/app.ts (and unit tests).
import type { Request } from "express";

export const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Strips control characters (newlines etc.) so a request path cannot forge log lines. */
export function sanitizeForLog(value: string): string {
  // Newlines first (the pattern log-injection scanners recognise), then any other control characters.
  return value.replace(/\n|\r/g, "").replace(/[^\x20-\x7e]/g, "?").slice(0, 200);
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

/**
 * Browser hardening headers for every response. vercel.json sets the same
 * values for static files on Vercel (tests/security-headers.test.ts keeps them
 * in sync). HSTS is added by Vercel itself.
 */
export const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy": [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", // Radix sets inline styles
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; "),
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Cross-Origin-Opener-Policy": "same-origin",
};
