// The CSRF token the server sets as a cookie (server/csrf.ts): every request that changes
// state echoes it in the X-CSRF-Token header. Another site can't read the cookie, so it
// can't forge that header.
const COOKIE_NAMES = ["__Host-nb.csrf", "nb.csrf"]; // production, development

export function readCsrfToken(): string | null {
  if (typeof document === "undefined") return null; // not in a browser (server-side tests)
  for (const part of document.cookie.split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0 && COOKIE_NAMES.includes(part.slice(0, eq).trim())) return decodeURIComponent(part.slice(eq + 1).trim());
  }
  return null;
}

/**
 * Headers for a state-changing request. The app already has the cookie after its first
 * API call; if not, one GET to the API sets it.
 */
export async function csrfHeaders(): Promise<Record<string, string>> {
  if (typeof document === "undefined") return {};
  let token = readCsrfToken();
  if (!token) {
    await fetch("/api/health", { credentials: "include" }).catch(() => undefined);
    token = readCsrfToken();
  }
  return token ? { "X-CSRF-Token": token } : {};
}
