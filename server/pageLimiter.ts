import rateLimit from "express-rate-limit";

/**
 * Per-IP limit for routes that read files from disk to serve the client
 * (the SPA fallback in server/static.ts and server/vite.ts). Generous: a
 * normal visitor loads a handful of pages a minute.
 */
export const pageLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: "draft-7",
  legacyHeaders: false,
});
