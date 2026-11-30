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

/**
 * Per-IP limit for every /api route (audit finding F-029). A page load is one or two
 * requests, so 300 a minute only stops floods and scripted abuse. Sign-in, sign-up and
 * password routes have stricter limits of their own (server/supabaseAuth.ts).
 * In-memory: per serverless instance (accepted in SECURITY.md, finding F-025).
 */
export function createApiLimiter(limit = 300) {
  return rateLimit({
    windowMs: 60 * 1000,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { message: "Too many requests. Please slow down and try again in a minute." },
  });
}
