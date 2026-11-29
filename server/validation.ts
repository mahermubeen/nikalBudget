// Request validation. Every route parses its params/body through one of these
// before anything reaches storage. Shapes match what client/src sends.
import { z } from "zod";
import type { Request, Response, NextFunction, RequestHandler } from "express";

/** Money as the client sends it ("1200", "1200.5", "1200.", or a number). Normalised to "1200.50". */
export const money = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d{1,10}(\.\d{0,2})?$/.test(v), { message: "must be a non-negative amount with at most 2 decimals" })
  .transform((v) => Number(v).toFixed(2));

const optionalMoney = z.preprocess((v) => (v === "" || v === null ? undefined : v), money.optional());

const id = z.string().min(1).max(64);
const name = (max: number) => z.string().trim().min(1).max(max);
const day = z.coerce.number().int().min(1).max(31);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be YYYY-MM-DD");
const status = z.enum(["pending", "done"]);

export const idParam = z.object({ id });
export const cardIdParam = z.object({ cardId: id });
export const yearMonthParams = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
});
export const yearMonthQuery = yearMonthParams.partial();

export const currencyBody = z.object({ currencyCode: z.string().regex(/^[A-Z]{3}$/) });
export const profileBody = z.object({
  firstName: name(100),
  lastName: z.string().trim().max(100).default(""),
  email: z.string().trim().toLowerCase().email().max(254),
  phoneNumber: z
    .string()
    .trim()
    .max(20)
    .regex(/^[+\d\s()-]*$/, "invalid phone number")
    .optional()
    .transform((v) => v || null),
});

export const cardBody = z.object({
  nickname: name(100),
  issuer: z.string().trim().max(100).optional(),
  last4: z.string().regex(/^\d{4}$/).optional().or(z.literal("").transform(() => undefined)),
  statementDay: day,
  dueDay: day,
  dayDifference: z.coerce
    .number()
    .int()
    .min(0, "Due date can't be before the statement date")
    .max(60, "Due date must be within 60 days after the statement date"),
  firstStatementDate: isoDate.optional().nullable(),
  billingCycleDays: z.coerce.number().int().min(1).max(62).default(30),
  totalLimit: optionalMoney,
  availableLimit: optionalMoney,
});

export const loanBody = z.object({
  name: name(100),
  installmentAmount: money,
  nextDueDate: isoDate,
});

export const incomeBody = z.object({
  source: name(200),
  amount: money,
  recurring: z.boolean().default(false),
});

export const expenseBody = z.object({
  label: name(200),
  amount: money,
  recurring: z.boolean().default(false),
});

export const createExpenseBody = expenseBody.extend({
  statementId: id.optional(),
  linkedLoanId: id.optional(),
});

export const statusBody = z.object({ status });

export const reorderBody = z.object({
  items: z.array(z.object({ id, displayOrder: z.number().int().min(0).max(10_000) })).max(500),
});

export const cashOutBody = z.object({
  withdrawals: z
    .array(z.object({ cardId: id, amount: z.coerce.number().positive().max(1e10) }))
    .max(100),
  balance: z.number().optional(),
});

type Part = "body" | "params" | "query";

/** Express middleware: replaces req[part] with the parsed value or responds 400. */
export function validate(part: Part, schema: z.ZodTypeAny): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req[part] ?? {});
    if (!result.success) {
      const [first] = result.error.issues;
      return res.status(400).json({
        // The first problem, readable on its own: the client shows it in a toast.
        message: first ? `${first.message}${first.path.length ? ` (${first.path.join(".")})` : ""}` : "Invalid request",
        errors: result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      });
    }
    // req.query is a getter in Express 5; assign via defineProperty to be safe in 4 and 5.
    Object.defineProperty(req, part, { value: result.data, writable: true, configurable: true });
    next();
  };
}
