// Audit finding F-006: the database certificate is verified whenever a CA is configured,
// and production warns when it is not.
import { describe, it, expect, vi } from "vitest";
import { resolveSsl } from "../server/dbSsl";

const PEM = "-----BEGIN CERTIFICATE-----\nMIIBfake\n-----END CERTIFICATE-----";

describe("database TLS", () => {
  it("verifies the server certificate when DATABASE_CA_CERT is set", () => {
    expect(resolveSsl({ DATABASE_CA_CERT: PEM, NODE_ENV: "production" }, vi.fn())).toEqual({ ca: PEM, rejectUnauthorized: true });
  });

  it("accepts a CA written with literal \\n (as Vercel env vars often are)", () => {
    const oneLine = PEM.replace(/\n/g, "\\n");
    expect(resolveSsl({ DATABASE_CA_CERT: oneLine }, vi.fn()).ca).toBe(PEM);
  });

  it("warns in production when no CA is configured", () => {
    const warn = vi.fn();
    expect(resolveSsl({ NODE_ENV: "production" }, warn)).toEqual({ rejectUnauthorized: false });
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/DATABASE_CA_CERT/));
  });

  it("does not warn in development", () => {
    const warn = vi.fn();
    resolveSsl({ NODE_ENV: "development" }, warn);
    expect(warn).not.toHaveBeenCalled();
  });
});
