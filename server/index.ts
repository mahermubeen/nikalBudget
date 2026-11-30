// Standalone server: dev (Vite middleware + HMR) or `npm start` (static build).
import { createServer } from "http";
import createApp from "./app";
import { pool } from "./db";
import { serveStatic } from "./static";

(async () => {
  const app = await createApp();
  const server = createServer(app);

  // Vite / static last so their catch-all does not shadow /api routes.
  if (app.get("env") === "development") {
    const { setupVite } = await import("./vite"); // dev-only dependency
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const port = parseInt(process.env.PORT || "5000", 10);
  server.listen(port, "0.0.0.0", () => {
    console.log(`serving on port ${port}`);
  });

  // Graceful shutdown: finish in-flight requests, close DB connections, exit.
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => {
      server.close(() => {
        pool.end().finally(() => process.exit(0));
      });
      setTimeout(() => process.exit(1), 10_000).unref(); // don't hang on keep-alive sockets
    });
  }
})();
