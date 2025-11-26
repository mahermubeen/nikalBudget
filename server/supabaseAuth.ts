import { createClient, SupabaseClient } from "@supabase/supabase-js";
import session from "express-session";
import connectPg from "connect-pg-simple";
import type { Express, RequestHandler } from "express";
import { storage } from "./storage";

// Extend Express Request to include Supabase user
declare global {
  namespace Express {
    interface Request {
      supabaseUser?: {
        id: string;
        email: string;
      };
    }
  }
}

// Initialize Supabase client
let supabase: SupabaseClient | null = null;
let supabaseAdmin: SupabaseClient | null = null;

function getSupabaseClient() {
  if (supabase) return supabase;

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    console.warn("⚠️  Supabase credentials not found - running in DEV mode");
    return null;
  }

  supabase = createClient(supabaseUrl, supabaseKey);
  return supabase;
}

function getSupabaseAdminClient() {
  if (supabaseAdmin) return supabaseAdmin;

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseServiceKey) {
    console.warn("⚠️  Supabase admin credentials not found - admin operations will fail");
    return null;
  }

  supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
  return supabaseAdmin;
}

export function getSession() {
  const sessionTtl = 7 * 24 * 60 * 60 * 1000; // 1 week
  const pgStore = connectPg(session);
  const sessionStore = new pgStore({
    conString: process.env.DATABASE_URL,
    createTableIfMissing: false,
    ttl: sessionTtl,
    tableName: "sessions",
  });
  return session({
    secret: process.env.SESSION_SECRET!,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      maxAge: sessionTtl,
    },
  });
}

export async function setupAuth(app: Express) {
  app.set("trust proxy", 1);
  app.use(getSession());

  const supabaseClient = getSupabaseClient();

  // Development mode - simple bypass auth
  if (!supabaseClient) {
    console.log("⚠️  Running in DEVELOPMENT mode without authentication");
    console.log("📝 Auto-login available at /api/login (demo-user-123)");

    app.get("/api/login", async (req: any, res) => {
      const devUser = {
        id: "demo-user-123",
        email: "demo@budgetnikal.com",
        firstName: "Demo",
        lastName: "User",
      };

      // Store user in session
      req.session.user = devUser;

      // Ensure user exists in database
      await storage.upsertUser({
        ...devUser,
        profileImageUrl: null,
      });

      // Save session before redirecting
      await new Promise<void>((resolve, reject) => {
        req.session.save((err: any) => {
          if (err) {
            console.error('❌ [DevLogin] Session save error:', err);
            reject(err);
          } else {
            console.log('✅ [DevLogin] Session saved successfully');
            resolve();
          }
        });
      });

      res.redirect("/");
    });

    app.get("/api/logout", (req: any, res) => {
      req.session.destroy(() => {
        res.redirect("/");
      });
    });

    app.post("/api/auth/signup", async (req, res) => {
      res.status(400).json({
        message: "Signup is disabled in development mode. Use /api/login instead."
      });
    });

    app.post("/api/auth/signin", async (req, res) => {
      res.redirect("/api/login");
    });

    return;
  }

  // Production mode - Supabase Auth
  console.log("✅ Supabase Auth enabled");

  // Sign up endpoint
  app.post("/api/auth/signup", async (req, res) => {
    try {
      const { email, password, firstName, lastName } = req.body;

      if (!email || !password) {
        return res.status(400).json({ message: "Email and password are required" });
      }

      const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: {
          data: {
            first_name: firstName || "",
            last_name: lastName || "",
          },
        },
      });

      if (error) {
        return res.status(400).json({ message: error.message });
      }

      if (!data.user) {
        return res.status(400).json({ message: "Failed to create user" });
      }

      // Store user in our database
      await storage.upsertUser({
        id: data.user.id,
        email: data.user.email!,
        firstName: firstName || "",
        lastName: lastName || "",
        profileImageUrl: data.user.user_metadata?.avatar_url || null,
      });

      // Store in session
      (req.session as any).user = {
        id: data.user.id,
        email: data.user.email!,
      };

      // Save session before responding to ensure it's persisted
      await new Promise<void>((resolve, reject) => {
        req.session.save((err: any) => {
          if (err) {
            console.error('❌ [SignUp] Session save error:', err);
            reject(err);
          } else {
            console.log('✅ [SignUp] Session saved to database successfully');
            resolve();
          }
        });
      });

      res.json({
        message: "Signup successful. Please check your email to verify your account.",
        user: {
          id: data.user.id,
          email: data.user.email,
        }
      });
    } catch (error: any) {
      console.error("Signup error:", error);
      res.status(500).json({ message: "Signup failed" });
    }
  });

  // Sign in endpoint
  app.post("/api/auth/signin", async (req, res) => {
    try {
      const { email, password } = req.body;

      console.log('🔐 [SignIn] Attempting login for:', email);

      if (!email || !password) {
        return res.status(400).json({ message: "Email and password are required" });
      }

      console.log('📡 [SignIn] Calling Supabase signInWithPassword...');
      const { data, error } = await supabaseClient.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        console.error('❌ [SignIn] Supabase authentication error:', {
          email,
          errorMessage: error.message,
          errorStatus: error.status,
          errorCode: error.code
        });
        return res.status(401).json({ message: error.message });
      }

      if (!data.user) {
        console.error('❌ [SignIn] No user returned from Supabase');
        return res.status(401).json({ message: "Authentication failed" });
      }

      console.log('✅ [SignIn] Supabase authentication successful:', {
        userId: data.user.id,
        email: data.user.email,
        emailConfirmedAt: data.user.email_confirmed_at
      });

      // Store user in our database
      await storage.upsertUser({
        id: data.user.id,
        email: data.user.email!,
        firstName: data.user.user_metadata?.first_name || "",
        lastName: data.user.user_metadata?.last_name || "",
        profileImageUrl: data.user.user_metadata?.avatar_url || null,
      });

      console.log('✅ [SignIn] User upserted in local database');

      // Store in session
      (req.session as any).user = {
        id: data.user.id,
        email: data.user.email!,
        accessToken: data.session?.access_token,
        refreshToken: data.session?.refresh_token,
      };

      // IMPORTANT: Save session before responding to ensure it's persisted to database
      // This prevents race conditions where client makes next request before session is saved
      await new Promise<void>((resolve, reject) => {
        req.session.save((err: any) => {
          if (err) {
            console.error('❌ [SignIn] Session save error:', err);
            reject(err);
          } else {
            console.log('✅ [SignIn] Session saved to database successfully');
            resolve();
          }
        });
      });

      console.log('✅ [SignIn] Session created successfully');

      res.json({
        message: "Login successful",
        user: {
          id: data.user.id,
          email: data.user.email,
        },
      });
    } catch (error: any) {
      console.error("❌ [SignIn] Unexpected error:", error);
      res.status(500).json({ message: "Login failed" });
    }
  });

  // Forgot password endpoint
  app.post("/api/auth/forgot-password", async (req, res) => {
    try {
      const { email } = req.body;

      if (!email) {
        return res.status(400).json({ message: "Email is required" });
      }

      // Get the redirect URL from environment or use a default
      const redirectTo = process.env.RESET_PASSWORD_URL || `${req.protocol}://${req.get('host')}/reset-password`;

      const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
        redirectTo,
      });

      if (error) {
        console.error("Forgot password error:", error);
        // Don't reveal if email exists for security
        return res.json({
          message: "If an account exists with this email, you will receive a password reset link."
        });
      }

      res.json({
        message: "If an account exists with this email, you will receive a password reset link."
      });
    } catch (error: any) {
      console.error("Forgot password error:", error);
      res.status(500).json({ message: "Failed to process password reset request" });
    }
  });

  // Reset password endpoint
  app.post("/api/auth/reset-password", async (req, res) => {
    try {
      const { password, accessToken } = req.body;

      console.log('[RESET PASSWORD] Request received:', { hasPassword: !!password, hasToken: !!accessToken });

      if (!password) {
        return res.status(400).json({ message: "Password is required" });
      }

      if (password.length < 6) {
        return res.status(400).json({ message: "Password must be at least 6 characters long" });
      }

      if (!accessToken) {
        return res.status(400).json({ message: "Access token is required" });
      }

      // Use admin client to update password directly
      const supabaseAdminClient = getSupabaseAdminClient();

      if (!supabaseAdminClient) {
        return res.status(500).json({ message: "Server configuration error" });
      }

      // First, get the user from the access token
      const supabaseUrl = process.env.SUPABASE_URL!;
      const supabaseKey = process.env.SUPABASE_ANON_KEY!;
      const supabaseClient = createClient(supabaseUrl, supabaseKey);

      const { data: userData, error: userError } = await supabaseClient.auth.getUser(accessToken);

      if (userError || !userData.user) {
        console.error('[RESET PASSWORD] Token validation error:', userError);
        return res.status(400).json({
          message: "Invalid or expired reset link. Please request a new password reset."
        });
      }

      console.log('[RESET PASSWORD] User validated:', userData.user.id);

      // Use admin API to update the password without requiring current password
      const { data, error } = await supabaseAdminClient.auth.admin.updateUserById(
        userData.user.id,
        { password }
      );

      if (error) {
        console.error("[RESET PASSWORD] Admin update error:", error);
        return res.status(400).json({ message: error.message || "Failed to reset password" });
      }

      if (!data.user) {
        return res.status(400).json({ message: "Failed to reset password" });
      }

      console.log('[RESET PASSWORD] Password updated successfully for user:', data.user.id);

      res.json({
        message: "Password reset successful",
        user: {
          id: data.user.id,
          email: data.user.email,
        },
      });
    } catch (error: any) {
      console.error("[RESET PASSWORD] Unexpected error:", error);
      res.status(500).json({ message: "Failed to reset password" });
    }
  });

  // Change password endpoint (for logged-in users)
  app.post("/api/settings/change-password", async (req: any, res) => {
    try {
      const { currentPassword, newPassword } = req.body;

      if (!currentPassword || !newPassword) {
        return res.status(400).json({ message: "Current password and new password are required" });
      }

      if (newPassword.length < 6) {
        return res.status(400).json({ message: "New password must be at least 6 characters long" });
      }

      // Get user from session
      const sessionUser = req.session?.user;
      if (!sessionUser || !sessionUser.email) {
        return res.status(401).json({ message: "Unauthorized" });
      }

      // Verify current password by attempting to sign in
      const { data: signInData, error: signInError } = await supabaseClient.auth.signInWithPassword({
        email: sessionUser.email,
        password: currentPassword,
      });

      if (signInError || !signInData.user) {
        return res.status(400).json({ message: "Current password is incorrect" });
      }

      // Update to new password using the access token from sign-in
      const supabaseUrl = process.env.SUPABASE_URL!;
      const supabaseKey = process.env.SUPABASE_ANON_KEY!;
      const supabaseWithToken = createClient(supabaseUrl, supabaseKey, {
        global: {
          headers: {
            Authorization: `Bearer ${signInData.session.access_token}`
          }
        }
      });

      const { error: updateError } = await supabaseWithToken.auth.updateUser({
        password: newPassword
      });

      if (updateError) {
        console.error("Change password error:", updateError);
        return res.status(400).json({ message: updateError.message || "Failed to change password" });
      }

      // Update session with new tokens
      req.session.user = {
        id: signInData.user.id,
        email: signInData.user.email!,
        accessToken: signInData.session.access_token,
        refreshToken: signInData.session.refresh_token,
      };

      res.json({ message: "Password changed successfully" });
    } catch (error: any) {
      console.error("Change password error:", error);
      res.status(500).json({ message: "Failed to change password" });
    }
  });

  // Legacy endpoints for compatibility
  app.get("/api/login", (req, res) => {
    res.status(400).json({
      message: "Please use POST /api/auth/signin to log in"
    });
  });

  app.get("/api/logout", async (req: any, res) => {
    const sessionUser = req.session.user;

    if (sessionUser?.accessToken) {
      await supabaseClient.auth.signOut();
    }

    req.session.destroy(() => {
      res.redirect("/");
    });
  });
}

// Token validation cache to reduce Supabase API calls
// Cache structure: Map<accessToken, { userId: string, email: string, expiresAt: number }>
const tokenCache = new Map<string, { userId: string; email: string; expiresAt: number }>();
const TOKEN_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

function getCachedToken(accessToken: string) {
  const cached = tokenCache.get(accessToken);
  if (cached && cached.expiresAt > Date.now()) {
    return { userId: cached.userId, email: cached.email };
  }
  // Clean up expired entry
  if (cached) {
    tokenCache.delete(accessToken);
  }
  return null;
}

function cacheToken(accessToken: string, userId: string, email: string) {
  tokenCache.set(accessToken, {
    userId,
    email,
    expiresAt: Date.now() + TOKEN_CACHE_TTL,
  });
}

export const isAuthenticated: RequestHandler = async (req: any, res, next) => {
  const supabaseClient = getSupabaseClient();

  // Development mode - check session only
  if (!supabaseClient) {
    if (req.session?.user) {
      req.supabaseUser = req.session.user;
      return next();
    }
    return res.status(401).json({ message: "Unauthorized. Please visit /api/login" });
  }

  // Production mode - validate Supabase session
  const sessionUser = req.session?.user;

  if (!sessionUser) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  // Verify token is still valid with Supabase
  if (sessionUser.accessToken) {
    // Check cache first to avoid unnecessary API calls
    const cachedUser = getCachedToken(sessionUser.accessToken);
    if (cachedUser) {
      req.supabaseUser = cachedUser;
      return next();
    }

    const { data, error } = await supabaseClient.auth.getUser(sessionUser.accessToken);

    if (error || !data.user) {
      // Token expired or invalid, try to refresh
      if (sessionUser.refreshToken) {
        const { data: refreshData, error: refreshError } =
          await supabaseClient.auth.refreshSession({
            refresh_token: sessionUser.refreshToken,
          });

        if (refreshError || !refreshData.session) {
          return res.status(401).json({ message: "Session expired. Please log in again." });
        }

        // Update session with new tokens
        req.session.user = {
          id: refreshData.user!.id,
          email: refreshData.user!.email!,
          accessToken: refreshData.session.access_token,
          refreshToken: refreshData.session.refresh_token,
        };

        req.supabaseUser = {
          id: refreshData.user!.id,
          email: refreshData.user!.email!,
        };

        return next();
      }

      return res.status(401).json({ message: "Session expired. Please log in again." });
    }

    req.supabaseUser = {
      id: data.user.id,
      email: data.user.email!,
    };

    // Cache the validated token
    cacheToken(sessionUser.accessToken, data.user.id, data.user.email!);
  } else {
    // Session exists but no token (dev mode or old session)
    req.supabaseUser = sessionUser;
  }

  next();
};

// Helper to get user ID from request (works in both dev and prod)
export function getUserId(req: any): string {
  return req.supabaseUser?.id || req.session?.user?.id;
}

// Helper to update user email in Supabase Auth
export async function updateUserEmailInAuth(req: any, newEmail: string): Promise<void> {
  console.log('🚀 [updateUserEmailInAuth] Starting...');

  const supabaseAdminClient = getSupabaseAdminClient();

  // Skip if in dev mode (no Supabase)
  if (!supabaseAdminClient) {
    console.log("⚠️  Skipping Supabase email update in dev mode");
    return;
  }

  console.log('✅ [updateUserEmailInAuth] Admin client obtained');

  const sessionUser = req.session?.user;
  if (!sessionUser?.id) {
    console.error('❌ [updateUserEmailInAuth] No user ID in session:', req.session);
    throw new Error("No user ID available to update email");
  }

  console.log(`🔄 [updateUserEmailInAuth] Updating email for user ${sessionUser.id} to ${newEmail}...`);
  console.log('📋 [updateUserEmailInAuth] Current session user:', {
    id: sessionUser.id,
    email: sessionUser.email
  });

  // Use admin client to update email WITHOUT confirmation
  console.log('📡 [updateUserEmailInAuth] Calling Supabase admin.updateUserById...');
  const { data, error } = await supabaseAdminClient.auth.admin.updateUserById(
    sessionUser.id,
    {
      email: newEmail,
      email_confirm: true  // Skip email confirmation
    }
  );

  if (error) {
    console.error("❌ [updateUserEmailInAuth] Supabase error:", error);
    console.error("Error details:", {
      message: error.message,
      status: error.status,
      code: error.code
    });
    throw error;
  }

  console.log('✅ [updateUserEmailInAuth] Supabase API call successful');
  console.log('📊 [updateUserEmailInAuth] Response data:', {
    userId: data.user?.id,
    email: data.user?.email,
    emailConfirmedAt: data.user?.email_confirmed_at
  });

  // Update session with new email
  if (data.user) {
    const oldEmail = req.session.user.email;
    req.session.user.email = data.user.email!;
    console.log(`✅ [updateUserEmailInAuth] Session updated: ${oldEmail} → ${data.user.email}`);
  }

  console.log(`✅ [updateUserEmailInAuth] Email successfully updated in Supabase Auth: ${newEmail}`);
}
