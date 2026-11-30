// The one Express app. Used by the dev/standalone server (server/index.ts)
// and by the Vercel function (api/app.ts). Do not build a second copy.
import "dotenv/config";
import express, { type Request, type Response, type NextFunction } from "express";
import compression from "compression";
import { registerRoutes } from "./routes";
import { ServiceError } from "./services/budgetService";
import { constraintError, pgErrorCode } from "./dbErrors";
import { createApiLimiter } from "./pageLimiter";
import { csrfProtection } from "./csrf";
import { SAFE_METHODS, SECURITY_HEADERS, isCrossSiteRequest, sanitizeForLog } from "./httpSecurity";

let appPromise: Promise<express.Express> | null = null;

async function buildApp(): Promise<express.Express> {
  const app = express();
  app.disable("x-powered-by");
  // Behind one proxy (Vercel): req.ip is the client, so per-IP limits are per client.
  app.set("trust proxy", 1);

  // The CSP is left off in development: Vite's dev server injects inline scripts for hot reload.
  const headers = Object.entries(SECURITY_HEADERS).filter(
    ([name]) => process.env.NODE_ENV === "production" || name !== "Content-Security-Policy",
  );
  app.use((_req, res, next) => {
    for (const [name, value] of headers) res.setHeader(name, value);
    next();
  });

  app.use(compression({ threshold: 1024 }));
  app.use(express.json({ limit: "100kb" }));
  app.use(express.urlencoded({ extended: false, limit: "100kb" }));

  // API responses carry personal financial data: never cache them.
  app.use("/api", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  // CSRF defence in depth. The session cookie is SameSite=lax, which already
  // stops browsers sending it on cross-site POST/PATCH/DELETE. On top of that,
  // refuse state-changing API requests that a browser marks as coming from
  // another site. Non-browser clients send neither header and are unaffected.
  app.use("/api", (req, res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();
    if (isCrossSiteRequest(req)) {
      return res.status(403).json({ message: "Cross-site request blocked" });
    }
    next();
  });

  // Access log: method, path, status, duration. Never log bodies (they hold
  // budgets, emails and tokens).
  app.use((req, res, next) => {
    const start = Date.now();
    res.on("finish", () => {
      if (req.path.startsWith("/api")) {
        console.log(`${sanitizeForLog(req.method)} ${sanitizeForLog(req.path)} ${res.statusCode} in ${Date.now() - start}ms`);
      }
    });
    next();
  });

  app.use("/api", createApiLimiter());
  // CSRF token (signed double-submit cookie) on every state-changing API request.
  app.use("/api", csrfProtection);

  app.get("/api/health", (_req, res) => res.json({ ok: true }));

  await registerRoutes(app);

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const constraint = constraintError(err);
    if (constraint) {
      console.warn("Constraint violation:", pgErrorCode(err), err?.cause?.constraint ?? err?.constraint ?? "");
      return res.status(constraint.status).json({ message: constraint.message });
    }
    const status = Number(err?.status || err?.statusCode) || 500;
    if (status >= 500) console.error("Unhandled error:", err);
    // Only client errors (4xx) may echo their message (and a ServiceError's details); 5xx stay generic.
    const clientError = status < 500 && err?.expose !== false;
    res.status(status).json({
      ...(clientError && err instanceof ServiceError ? err.details : {}),
      message: clientError && err?.message ? err.message : "Internal Server Error",
    });
  });

  return app;
}

/** Returns the app, building it once per process (serverless instances reuse it). */
export default function createApp(): Promise<express.Express> {
  if (!appPromise) {
    appPromise = buildApp().catch((err) => {
      appPromise = null; // let the next request retry instead of caching a failure
      throw err;
    });
  }
  return appPromise;
}
