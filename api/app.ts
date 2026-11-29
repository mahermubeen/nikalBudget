// Vercel serverless entry. Bundled to api/bundled.js by `npm run build:api`
// and loaded by api/index.js. All logic lives in server/app.ts.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import createApp from "../server/app";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const app = await createApp();
    return app(req as any, res as any);
  } catch (error) {
    console.error("Error initializing app:", error);
    res.status(500).json({ message: "Server initialization failed" });
  }
}
