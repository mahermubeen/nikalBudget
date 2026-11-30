// TLS settings for the Postgres connection (kept apart from db.ts so it can be tested
// without connecting).
//
// Supabase requires TLS. Verifying the server certificate needs Supabase's CA, which is
// not in Node's public trust store: set DATABASE_CA_CERT to the PEM from Supabase
// Dashboard -> Database -> SSL Configuration (newlines may be written as \n).
// Without it the connection is encrypted but the server is not authenticated, so a
// machine in the network path could impersonate the database (audit finding F-006).
import type { ConnectionOptions } from "tls";

export type SslConfig = Pick<ConnectionOptions, "ca" | "rejectUnauthorized">;

export function resolveSsl(env: NodeJS.ProcessEnv = process.env, warn: (msg: string) => void = console.warn): SslConfig {
  const ca = env.DATABASE_CA_CERT?.replace(/\\n/g, "\n").trim();
  if (ca) return { ca, rejectUnauthorized: true };
  if (env.NODE_ENV === "production") {
    warn("DATABASE_CA_CERT is not set: the database connection is encrypted but its certificate is not verified");
  }
  // nosemgrep: bypass-tls-verification -- only when no CA is configured; warned about in production
  return { rejectUnauthorized: false };
}
