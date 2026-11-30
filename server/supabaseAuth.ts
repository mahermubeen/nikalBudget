import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import session from "express-session";
import connectPg from "connect-pg-simple";
import { randomBytes } from "crypto";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import type { Express, Request, RequestHandler } from "express";
import { storage } from "./storage";
import { validate } from "./validation";
import { pool } from "./db";

// Extend Express Request to include the authenticated user
declare global {
  namespace Express {
    interface Request {
      supabaseUser?: { id: string; email: string };
    }
  }
}

type SessionUser = { id: string; email: string; accessToken?: string; refreshToken?: string };

const isProduction = () => process.env.NODE_ENV === "production";

// Server-side clients must never keep a session of their own: one client is
// shared by every request, so a stored session would leak between users.
const SERVER_AUTH = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } as const;

let supabase: SupabaseClient | null = null;

/** The anon client, or null when Supabase is not configured (dev-only mode). */
export function getSupabaseClient(): SupabaseClient | null {
  if (supabase) return supabase;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  supabase = createClient(url, key, { auth: SERVER_AUTH });
  return supabase;
}

/**
 * Updates the user who owns `accessToken` (Supabase Auth `PUT /auth/v1/user`).
 * supabase-js's auth.updateUser needs a session stored in the client, which a
 * shared server client must not have, so the request is made directly.
 */
async function updateUserAsToken(
  accessToken: string,
  attributes: { password?: string; email?: string },
): Promise<{ error: { message: string } | null }> {
  const res = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, {
    method: "PUT",
    headers: {
      apikey: process.env.SUPABASE_ANON_KEY!,
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(attributes),
  });
  if (res.ok) return { error: null };
  const body: any = await res.json().catch(() => ({}));
  return { error: { message: body.msg || body.message || body.error_description || `Auth error ${res.status}` } };
}

/** Dev bypass is allowed only outside production. Production without Supabase fails closed. */
export function assertAuthConfigured(env: NodeJS.ProcessEnv = process.env): "supabase" | "dev" {
  const configured = Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY);
  if (configured) return "supabase";
  if (env.NODE_ENV === "production") {
    throw new Error("SUPABASE_URL and SUPABASE_ANON_KEY must be set in production");
  }
  return "dev";
}

/** What sign-up tells the browser when the email may need confirming (or already exists). */
export const SIGNUP_CHECK_EMAIL = {
  message: "Signup successful. Please check your email to verify your account, then log in.",
  emailConfirmationRequired: true,
} as const;

/**
 * The response for a failed Supabase sign-up. "Already registered" gets the same
 * answer as a new account, so sign-up does not reveal which emails exist
 * (audit finding F-005); other errors (e.g. a weak password) are shown as they are.
 */
export function signupErrorResponse(error: { message: string }): { status: number; body: Record<string, unknown> } {
  if (/already (been )?registered|already exists|user_already_exists/i.test(error.message)) {
    console.warn("Signup for an existing email (answered like a new account)");
    return { status: 200, body: { ...SIGNUP_CHECK_EMAIL } };
  }
  return { status: 400, body: { message: error.message } };
}

export function resolveSessionSecret(env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.SESSION_SECRET;
  if (secret && secret.length >= 32) return secret;
  if (env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET must be set to at least 32 characters in production");
  }
  console.warn("SESSION_SECRET missing or short: using a random per-process secret (dev only)");
  return randomBytes(32).toString("hex");
}

/**
 * Session store settings (audit finding F-009). By default connect-pg-simple runs an
 * UPDATE on every request (touch) and keeps a prune timer per instance. Touch only
 * moves the row's expiry, not the cookie's (that changes when the session is saved:
 * login, token refresh), so it is turned off; expired rows are pruned at sign-in.
 */
export const SESSION_STORE_OPTIONS = (ttlMs: number) => ({
  pool, // reuse the app's pool: one set of connections per instance
  createTableIfMissing: false,
  ttl: ttlMs / 1000, // seconds
  tableName: "sessions",
  disableTouch: true,
  pruneSessionInterval: false as const,
});

/** Deletes expired sessions (indexed on expire). Never fails the request that triggers it. */
export async function pruneExpiredSessions(db: { query: (q: string) => Promise<unknown> } = pool): Promise<void> {
  try {
    await db.query("DELETE FROM sessions WHERE expire < now()");
  } catch (err) {
    console.warn("Session prune failed:", (err as Error).message);
  }
}

export function getSession() {
  const sessionTtl = 7 * 24 * 60 * 60 * 1000; // 1 week
  const PgStore = connectPg(session);
  return session({
    name: "nb.sid",
    secret: resolveSessionSecret(),
    store: new PgStore(SESSION_STORE_OPTIONS(sessionTtl)),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: isProduction(),
      sameSite: "lax", // blocks cross-site POST/PATCH/DELETE with the session cookie
      maxAge: sessionTtl,
    },
  });
}

/** Starts a fresh session (prevents session fixation) and stores the user in it. */
function logIn(req: Request, user: SessionUser): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      (req.session as any).user = user;
      req.session.save((saveErr) => (saveErr ? reject(saveErr) : resolve()));
      void pruneExpiredSessions();
    });
  });
}

// Per-IP limits on credential endpoints. In-memory: per serverless instance, so it
// slows down guessing rather than giving a hard global cap. Supabase Auth applies
// its own limits as well.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many attempts. Please try again in a few minutes." },
});
const emailLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many requests. Please try again later." },
});

const password = z.string().min(8, "Password must be at least 8 characters long").max(72);
const email = z.string().trim().toLowerCase().email().max(254);
const signUpBody = z.object({
  email,
  password,
  firstName: z.string().trim().max(100).default(""),
  lastName: z.string().trim().max(100).default(""),
});
const signInBody = z.object({ email, password: z.string().min(1).max(72) });
const forgotBody = z.object({ email });
const resetBody = z.object({ password, accessToken: z.string().min(1).max(4096) });
const changePasswordBody = z.object({ currentPassword: z.string().min(1).max(72), newPassword: password });

export async function setupAuth(app: Express) {
  app.set("trust proxy", 1);
  app.use(getSession());

  const mode = assertAuthConfigured();
  const supabaseClient = getSupabaseClient();

  if (mode === "dev" || !supabaseClient) {
    console.warn("Auth: DEVELOPMENT mode, auto-login as a local demo user at /api/login");

    app.get("/api/login", authLimiter, async (req, res, next) => {
      try {
        const devUser = { id: "demo-user-123", email: "demo@example.com", firstName: "Demo", lastName: "User" };
        // nosemgrep: kit.get-handler-writes -- development-only demo login; production refuses to start without Supabase (assertAuthConfigured)
        await storage.upsertUser({ ...devUser, profileImageUrl: null });
        await logIn(req, { id: devUser.id, email: devUser.email });
        res.redirect("/");
      } catch (err) {
        next(err);
      }
    });
    registerLogout(app);
    app.post("/api/auth/signup", (_req, res) =>
      res.status(400).json({ message: "Signup is disabled in development mode. Use /api/login instead." }),
    );
    app.post("/api/auth/signin", (_req, res) => res.redirect(303, "/api/login"));
    return;
  }

  app.post("/api/auth/signup", authLimiter, validate("body", signUpBody), async (req, res, next) => {
    try {
      const { email, password, firstName, lastName } = req.body;
      const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: { data: { first_name: firstName, last_name: lastName } },
      });
      if (error) {
        const { status, body } = signupErrorResponse(error);
        return res.status(status).json(body);
      }
      if (!data.user) return res.status(400).json({ message: "Failed to create user" });
      // With email confirmation on, Supabase answers an existing email with a fake user
      // that has no identities. Don't store it (its email would collide with the real
      // row and turn into a 500); answer exactly like a new account (F-005).
      if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        return res.json(SIGNUP_CHECK_EMAIL);
      }

      await storage.upsertUser({
        id: data.user.id,
        email: data.user.email!,
        firstName,
        lastName,
        profileImageUrl: data.user.user_metadata?.avatar_url || null,
      });

      // Only log in when Supabase issued a session, i.e. the email is already
      // confirmed (or confirmation is disabled). Otherwise the user must verify first.
      if (data.session) {
        await logIn(req, {
          id: data.user.id,
          email: data.user.email!,
          accessToken: data.session.access_token,
          refreshToken: data.session.refresh_token,
        });
        return res.json({ message: "Signup successful", user: { id: data.user.id, email: data.user.email } });
      }
      res.json(SIGNUP_CHECK_EMAIL);
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/auth/signin", authLimiter, validate("body", signInBody), async (req, res, next) => {
    try {
      const { email, password } = req.body;
      const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error || !data.user || !data.session) {
        return res.status(401).json({ message: error?.message || "Authentication failed" });
      }

      await storage.upsertUser({
        id: data.user.id,
        email: data.user.email!,
        firstName: data.user.user_metadata?.first_name || "",
        lastName: data.user.user_metadata?.last_name || "",
        profileImageUrl: data.user.user_metadata?.avatar_url || null,
      });

      await logIn(req, {
        id: data.user.id,
        email: data.user.email!,
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
      });
      res.json({ message: "Login successful", user: { id: data.user.id, email: data.user.email } });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/auth/forgot-password", emailLimiter, validate("body", forgotBody), async (req, res, next) => {
    try {
      const redirectTo = process.env.RESET_PASSWORD_URL;
      if (!redirectTo && isProduction()) {
        // Never build the link from the Host header: it is attacker-controlled.
        throw new Error("RESET_PASSWORD_URL must be set in production");
      }
      const { error } = await supabaseClient.auth.resetPasswordForEmail(req.body.email, {
        redirectTo: redirectTo || "http://localhost:5000/reset-password",
      });
      if (error) console.error("Forgot password error:", error.message);
      // Same answer either way, so the endpoint does not reveal which emails exist.
      res.json({ message: "If an account exists with this email, you will receive a password reset link." });
    } catch (err) {
      next(err);
    }
  });

  // The recovery link gives the browser an access token for the user; the password
  // is changed as that user (no service-role key needed).
  app.post("/api/auth/reset-password", authLimiter, validate("body", resetBody), async (req, res, next) => {
    try {
      const { password, accessToken } = req.body;
      const { data: userData, error: userError } = await supabaseClient.auth.getUser(accessToken);
      if (userError || !userData.user) {
        return res.status(400).json({ message: "Invalid or expired reset link. Please request a new password reset." });
      }

      const { error } = await updateUserAsToken(accessToken, { password });
      if (error) return res.status(400).json({ message: error.message || "Failed to reset password" });

      tokenCache.clear(); // drop cached validations of the old session
      res.json({ message: "Password reset successful", user: { id: userData.user.id, email: userData.user.email } });
    } catch (err) {
      next(err);
    }
  });

  app.post(
    "/api/settings/change-password",
    authLimiter,
    isAuthenticated,
    validate("body", changePasswordBody),
    async (req: any, res, next) => {
      try {
        const { currentPassword, newPassword } = req.body;
        const sessionUser: SessionUser | undefined = req.session?.user;
        if (!sessionUser?.email) return res.status(401).json({ message: "Unauthorized" });

        const { data: signInData, error: signInError } = await supabaseClient.auth.signInWithPassword({
          email: sessionUser.email,
          password: currentPassword,
        });
        if (signInError || !signInData.user || !signInData.session) {
          return res.status(400).json({ message: "Current password is incorrect" });
        }

        const { error: updateError } = await updateUserAsToken(signInData.session.access_token, {
          password: newPassword,
        });
        if (updateError) {
          return res.status(400).json({ message: updateError.message || "Failed to change password" });
        }

        await logIn(req, {
          id: signInData.user.id,
          email: signInData.user.email!,
          accessToken: signInData.session.access_token,
          refreshToken: signInData.session.refresh_token,
        });
        res.json({ message: "Password changed successfully" });
      } catch (err) {
        next(err);
      }
    },
  );

  // The client sends users here on 401; show the login page.
  app.get("/api/login", (_req, res) => res.redirect("/login"));

  registerLogout(app);
}

/**
 * Logout is a POST (covered by the app's cross-site request check), so a link or
 * image on another site can't sign the user out (audit finding F-026). GET answers 405.
 */
function registerLogout(app: Express) {
  app.post("/api/logout", (req, res, next) => {
    req.session.destroy((err) => {
      if (err) return next(err);
      res.clearCookie("nb.sid");
      res.status(204).end();
    });
  });
  app.get("/api/logout", (_req, res) => {
    res.set("Allow", "POST").status(405).json({ message: "Use POST to log out" });
  });
}

// Short-lived cache of validated access tokens, to avoid a Supabase call per request.
const tokenCache = new Map<string, { userId: string; email: string; expiresAt: number }>();
const TOKEN_CACHE_TTL = 5 * 60 * 1000;
const TOKEN_CACHE_MAX = 1000;

function getCachedToken(accessToken: string) {
  const cached = tokenCache.get(accessToken);
  if (cached && cached.expiresAt > Date.now()) return { id: cached.userId, email: cached.email };
  if (cached) tokenCache.delete(accessToken);
  return null;
}

function cacheToken(accessToken: string, userId: string, email: string) {
  if (tokenCache.size >= TOKEN_CACHE_MAX) {
    const now = Date.now();
    tokenCache.forEach((v, k) => {
      if (v.expiresAt <= now) tokenCache.delete(k);
    });
    if (tokenCache.size >= TOKEN_CACHE_MAX) tokenCache.clear();
  }
  tokenCache.set(accessToken, { userId, email, expiresAt: Date.now() + TOKEN_CACHE_TTL });
}

type AuthUser = { id: string; email: string };
type AuthFailure = { failure: string };

/** The user whose access token this is (cached for a few minutes), or null if Supabase rejects it. */
async function userForToken(client: SupabaseClient, accessToken: string): Promise<AuthUser | null> {
  const cached = getCachedToken(accessToken);
  if (cached) return cached;
  const { data, error } = await client.auth.getUser(accessToken);
  if (error || !data.user) return null;
  cacheToken(accessToken, data.user.id, data.user.email!);
  return { id: data.user.id, email: data.user.email! };
}

/** Uses the refresh token once; on success the session carries the new tokens. */
async function refreshSessionUser(client: SupabaseClient, req: any, sessionUser: SessionUser): Promise<AuthUser | null> {
  if (!sessionUser.refreshToken) return null;
  const { data, error } = await client.auth.refreshSession({ refresh_token: sessionUser.refreshToken });
  if (error || !data.session || !data.user) return null;
  req.session.user = {
    id: data.user.id,
    email: data.user.email!,
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
  };
  return { id: data.user.id, email: data.user.email! };
}

/** Who the request belongs to, or why it isn't authenticated. */
async function authenticate(req: any): Promise<AuthUser | AuthFailure> {
  const sessionUser: SessionUser | undefined = req.session?.user;
  const client = getSupabaseClient();
  if (!client) {
    // Dev-only mode (setupAuth refuses to start like this in production).
    return sessionUser && !isProduction() ? { id: sessionUser.id, email: sessionUser.email } : { failure: "Unauthorized" };
  }
  // A session without a Supabase token is never trusted in Supabase mode.
  if (!sessionUser?.accessToken) return { failure: "Unauthorized" };
  return (
    (await userForToken(client, sessionUser.accessToken)) ??
    (await refreshSessionUser(client, req, sessionUser)) ?? { failure: "Session expired. Please log in again." }
  );
}

export const isAuthenticated: RequestHandler = async (req: any, res, next) => {
  try {
    const result = await authenticate(req);
    if ("failure" in result) return res.status(401).json({ message: result.failure });
    req.supabaseUser = result;
    next();
  } catch (err) {
    next(err);
  }
};

/** The authenticated user's id. Only valid after isAuthenticated. */
export function getUserId(req: any): string {
  const id = req.supabaseUser?.id;
  if (!id) throw Object.assign(new Error("Unauthorized"), { status: 401 });
  return id;
}

/**
 * Starts a Supabase email change for the signed-in user. Supabase emails a
 * confirmation link; the address changes only after it is confirmed.
 */
export async function requestEmailChange(req: any, newEmail: string): Promise<void> {
  const sessionUser: SessionUser | undefined = req.session?.user;
  if (!getSupabaseClient()) return; // dev-only mode: no auth provider to update
  if (!sessionUser?.accessToken) throw Object.assign(new Error("Unauthorized"), { status: 401 });

  const { error } = await updateUserAsToken(sessionUser.accessToken, { email: newEmail });
  if (error) throw error;
}
