// Standalone server: dev (Vite middleware + HMR) or `npm start` (static build).
import { createServer } from "http";
import createApp from "./app";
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
})();
