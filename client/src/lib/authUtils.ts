import { rememberSignedIn } from "./warmStart";
import { csrfHeaders } from "./csrf";

export function isUnauthorizedError(error: Error): boolean {
  return /^401: .*Unauthorized/.test(error.message);
}

/** Ends the session (POST, so other sites can't trigger it) and returns to the start page. */
export async function logout(): Promise<void> {
  rememberSignedIn(false);
  try {
    await fetch("/api/logout", { method: "POST", credentials: "include", headers: await csrfHeaders() });
  } finally {
    window.location.href = "/";
  }
}
