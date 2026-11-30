// CSRF token for every state-changing /api request: a signed double-submit cookie
// (OWASP), on top of the SameSite=Lax session cookie and the cross-site check in
// server/app.ts.
//
// The server sets a token cookie the page can read; for POST/PUT/PATCH/DELETE the
// client must echo it in the X-CSRF-Token header. Another site can make the browser
// send the cookie but can't read it, so it can't send the header. The token is
// HMAC-signed with the session secret, so a cookie planted by someone else is rejected.
import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import type { NextFunction, Request, Response } from "express";
import { resolveSessionSecret } from "./supabaseAuth";
import { SAFE_METHODS } from "./httpSecurity";

export const CSRF_HEADER = "X-CSRF-Token";
/** Production: __Host- prefix = Secure, Path=/, no Domain, so no other (sub)domain can set it. */
export const CSRF_COOKIE_PRODUCTION = "__Host-nb.csrf";
export const CSRF_COOKIE_DEV = "nb.csrf";
export const CSRF_FAILED_MESSAGE = "Your session's security token is missing or expired. Reload the page and try again.";

const isProduction = () => process.env.NODE_ENV === "production";

let secret: string | undefined;
const getSecret = () => (secret ??= resolveSessionSecret());
const sign = (token: string) => createHmac("sha256", getSecret()).update(token).digest("hex");

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** A new token: 32 random bytes and their HMAC, as "<token>.<hmac>". */
export function newCsrfValue(): string {
  const token = randomBytes(32).toString("hex");
  return `${token}.${sign(token)}`;
}

/** True when the value is a token this server signed. */
export function isValidCsrfValue(value: string | undefined): value is string {
  if (!value) return false;
  const parts = value.split(".");
  return parts.length === 2 && /^[0-9a-f]{64}$/.test(parts[0]) && safeEqual(parts[1], sign(parts[0]));
}

function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

/** Issues the token cookie when missing or invalid, and checks the header on writes. */
export function csrfProtection(req: Request, res: Response, next: NextFunction) {
  let value = readCookie(req, isProduction() ? CSRF_COOKIE_PRODUCTION : CSRF_COOKIE_DEV);
  if (!isValidCsrfValue(value)) {
    value = newCsrfValue();
    // Readable by the page's script (it has to echo the value); SameSite=Lax like the session.
    if (isProduction()) res.cookie("__Host-nb.csrf", value, { secure: true, sameSite: "lax", path: "/", httpOnly: false });
    else res.cookie("nb.csrf", value, { sameSite: "lax", path: "/", httpOnly: false });
  }
  if (SAFE_METHODS.has(req.method)) return next();

  const header = req.get(CSRF_HEADER);
  if (header && isValidCsrfValue(header) && safeEqual(header, value)) return next();
  return res.status(403).json({ message: CSRF_FAILED_MESSAGE });
}
