import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { redirectToLogin } from "@/lib/mutationErrorHandler";
import type { User } from "@shared/schema";

export function useAuth() {
  const { data: user, isLoading, error } = useQuery<User | null>({
    queryKey: ["/api/auth/user"],
    retry: false,
    queryFn: async () => {
      const res = await fetch("/api/auth/user", {
        credentials: "include",
      });

      // If not authenticated, return null instead of throwing
      if (res.status === 401) {
        return null;
      }

      if (!res.ok) {
        throw new Error(`${res.status}: ${res.statusText}`);
      }

      return res.json();
    },
  });

  return {
    user: user || undefined,
    isLoading,
    isAuthenticated: !!user,
    error,
  };
}

/** For pages that need a session: sends the user to sign in once the auth check says there is none. */
export function useRequireSignIn() {
  const auth = useAuth();
  const { toast } = useToast();
  useEffect(() => {
    if (!auth.isLoading && !auth.user) redirectToLogin(toast);
  }, [auth.isLoading, auth.user, toast]);
  return auth;
}
