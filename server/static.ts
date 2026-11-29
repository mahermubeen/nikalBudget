// Serves the built client (dist/public) for `npm start`. Kept apart from
// server/vite.ts so production never loads Vite.
import express, { type Express } from "express";
import fs from "fs";
import path from "path";
import { pageLimiter } from "./pageLimiter";

export function serveStatic(app: Express) {
  const distPath = path.resolve(import.meta.dirname, "public");

  if (!fs.existsSync(distPath)) {
    throw new Error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`,
    );
  }

  app.use(express.static(distPath));

  // fall through to index.html if the file doesn't exist
  app.use(pageLimiter, (_req, res) => {
    res.sendFile(path.resolve(distPath, "index.html"));
  });
}
