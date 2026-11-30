import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()], // JSX in tests/*.test.tsx, same transform as the app build
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
    // Each file gets its own in-memory Postgres (PGlite); keep them isolated.
    pool: "forks",
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
