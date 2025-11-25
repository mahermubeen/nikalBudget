import { isUnauthorizedError } from "./authUtils";

export type ToastFunction = (props: {
  title: string;
  description: string;
  variant?: "default" | "destructive";
}) => void;

export interface ErrorHandlerOptions {
  toast: ToastFunction;
  errorMessage?: string;
  redirectDelay?: number;
}

/**
 * Creates a standardized error handler for mutations that:
 * 1. Checks for unauthorized errors (401) and redirects to login
 * 2. Shows a toast notification with the error
 * 3. Can be customized with specific error messages
 */
export function createMutationErrorHandler(options: ErrorHandlerOptions) {
  const { toast, errorMessage = "Operation failed", redirectDelay = 500 } = options;

  return (error: Error) => {
    if (isUnauthorizedError(error)) {
      toast({
        title: "Unauthorized",
        description: "You are logged out. Logging in again...",
        variant: "destructive",
      });
      setTimeout(() => {
        window.location.href = "/api/login";
      }, redirectDelay);
      return;
    }

    toast({
      title: "Error",
      description: errorMessage,
      variant: "destructive",
    });
  };
}
