// Maps Postgres constraint violations to client errors, so a rule the database
// enforces (UNIQUE, CHECK, foreign key) surfaces as 409/422 instead of a 500.
// Drizzle wraps driver errors, so the code may sit on the error or its cause.

const MESSAGES: Record<string, { status: number; message: string }> = {
  "23505": { status: 409, message: "This already exists" }, // unique_violation
  "23503": { status: 409, message: "This refers to something that no longer exists" }, // foreign_key_violation
  "23514": { status: 422, message: "A value is out of the allowed range" }, // check_violation
};

export function pgErrorCode(err: unknown): string | undefined {
  const e = err as { code?: unknown; cause?: { code?: unknown } } | null;
  const code = e?.code ?? e?.cause?.code;
  return typeof code === "string" ? code : undefined;
}

/** The client error for a constraint violation, or undefined for anything else. */
export function constraintError(err: unknown): { status: number; message: string } | undefined {
  const code = pgErrorCode(err);
  return code ? MESSAGES[code] : undefined;
}
