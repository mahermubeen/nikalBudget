// Start loading the dashboard in parallel with the sign-in check (audit finding F-011).
//
// Without this, a returning user waits for /api/auth/user, then the Home chunk, then the
// month's data: three round trips in a row. The session cookie is HttpOnly, so the page
// can't see it; instead it remembers that the last visit was signed in. Visitors who never
// signed in download nothing extra.
const FLAG = "nb.signedIn";

export function rememberSignedIn(signedIn: boolean): void {
  try {
    if (signedIn) localStorage.setItem(FLAG, "1");
    else localStorage.removeItem(FLAG);
  } catch {
    // storage unavailable (private mode): just no warm start
  }
}

export function wasSignedIn(): boolean {
  try {
    return localStorage.getItem(FLAG) === "1";
  } catch {
    return false;
  }
}

/** Kicks off the Home chunk and this month's dashboard if the last visit was signed in. */
export function warmStart(deps: {
  wasSignedIn: () => boolean;
  loadHome: () => Promise<unknown>;
  prefetchDashboard: (year: number, month: number) => Promise<unknown>;
  now?: Date;
}): boolean {
  if (!deps.wasSignedIn()) return false;
  const now = deps.now ?? new Date();
  void deps.loadHome().catch(() => {});
  void deps.prefetchDashboard(now.getFullYear(), now.getMonth() + 1).catch(() => {});
  return true;
}
