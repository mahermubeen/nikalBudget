// server/db.ts
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "@shared/schema";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be set");
}

// Use the Supabase **pooled** URL (port 6543, pgbouncer=true)
// Optimized pool configuration for serverless environments
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }, // Supabase requires SSL
  // Optimized pool settings for Vercel serverless functions
  max: 20, // Maximum number of clients in the pool
  min: 2, // Minimum number of clients to keep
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
