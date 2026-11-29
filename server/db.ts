// server/db.ts
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "@shared/schema";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be set");
}

// Use the Supabase **pooled** URL (port 6543, transaction mode).
// TLS: Supabase requires SSL. To also verify the server certificate, set
// DATABASE_CA_CERT to the PEM from Supabase Dashboard -> Database -> SSL
// Configuration. Without it the connection is encrypted but the certificate is
// not checked (Supabase's CA is not in Node's public trust store).
const ca = process.env.DATABASE_CA_CERT?.replace(/\\n/g, "\n");
const ssl = ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false };

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl,
  // Serverless: each Vercel instance has its own pool, and Supabase's pooler
  // (port 6543) multiplexes them. Keep it small.
  max: 5,
  min: 0,
  idleTimeoutMillis: 30000, // Close idle clients after 30 seconds
  connectionTimeoutMillis: 10000, // Timeout after 10 seconds if can't connect
  // Statement timeout to prevent long-running queries
  statement_timeout: 30000, // 30 second timeout for queries
  // Keepalive to maintain connections
  keepAlive: true,
  keepAliveInitialDelayMillis: 10000,
});

// Handle pool errors
pool.on('error', (err) => {
  console.error('Unexpected database pool error:', err);
});

// Graceful shutdown
process.on('SIGTERM', async () => {
  await pool.end();
});

export const db = drizzle({ client: pool, schema });
export { pool };
