// Client-side checks for the settings forms, matching the server's rules
// (server/validation.ts, server/supabaseAuth.ts). Each returns the first problem, or null.

export const MIN_PASSWORD_LENGTH = 8; // same as the server

export function profileProblem({ firstName, email }: { firstName: string; email: string }): string | null {
  if (!firstName.trim()) return "First name is required";
  if (!email.trim()) return "Email is required";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return "Please enter a valid email address";
  return null;
}

export function passwordChangeProblem({ current, next, confirm }: { current: string; next: string; confirm: string }): string | null {
  if (!current) return "Current password is required";
  if (next.length < MIN_PASSWORD_LENGTH) return `New password must be at least ${MIN_PASSWORD_LENGTH} characters long`;
  if (next !== confirm) return "Passwords don't match";
  return null;
}
