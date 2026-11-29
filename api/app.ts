// Vercel serverless entry. Bundled to api/bundled.js by `npm run build:api`
// and loaded by api/index.js. All logic lives in server/app.ts.
import type { IncomingMessage, ServerResponse } from "http";
import createApp from "../server/app";

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const app = await createApp();
    return app(req as any, res as any);
  } catch (error) {
    console.error("Error initializing app:", error);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ message: "Server initialization failed" }));
  }
}
