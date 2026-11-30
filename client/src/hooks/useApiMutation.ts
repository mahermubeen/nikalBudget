import { useMutation, type QueryKey } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { createMutationErrorHandler } from "@/lib/mutationErrorHandler";
import { isUnauthorizedError } from "@/lib/authUtils";
import { useToast } from "@/hooks/use-toast";

/** The `message` of a JSON error body thrown by apiRequest ("400: {...}"), if any. */
export function serverMessage(error: Error): string | null {
  const json = error.message.slice(error.message.indexOf(":") + 1).trim();
  try {
    const body = JSON.parse(json);
    return typeof body?.message === "string" ? body.message : null;
  } catch {
    return null;
  }
}

type Optimistic<V> = {
  /** The cached query to change before the server answers. */
  key: QueryKey;
  /** Returns the new cache value; must not mutate `old`. */
  update: (old: any, vars: V) => any;
};

export type ApiMutationOptions<V> = {
  request: (vars: V) => Promise<unknown>;
  /** Queries to refetch once the server has answered (success or failure). */
  invalidate: QueryKey[];
  errorMessage: string;
  /** Show the server's own 4xx message (e.g. "Insufficient balance ...") instead of errorMessage. */
  errorTitle?: string;
  successToast?: string;
  /** Runs after the server answered 2xx; `data` is the parsed JSON body (if any). */
  onSuccess?: (vars: V, data: unknown) => void;
  /** Apply the change to the cache immediately; rolled back if the request fails. */
  optimistic?: Optimistic<V>;
};

/**
 * One place for the mutation boilerplate: optimistic cache update with rollback,
 * refetch of the affected queries, success toast, and the 401 → login redirect.
 */
export function useApiMutation<V = void>(options: ApiMutationOptions<V>) {
  const { toast } = useToast();
  const fallbackError = createMutationErrorHandler({ toast, errorMessage: options.errorMessage });

  return useMutation<unknown, Error, V, { previous?: unknown }>({
    mutationFn: async (vars) => {
      const res = await options.request(vars);
      // apiRequest resolves to a Response: hand the JSON body to onSuccess.
      if (res instanceof Response && res.headers.get("content-type")?.includes("json")) return res.json();
      return res;
    },
    onMutate: async (vars) => {
      const opt = options.optimistic;
      if (!opt) return {};
      await queryClient.cancelQueries({ queryKey: opt.key }); // don't let an in-flight fetch overwrite it
      const previous = queryClient.getQueryData(opt.key);
      if (previous !== undefined) queryClient.setQueryData(opt.key, opt.update(previous, vars));
      return { previous };
    },
    onSuccess: (data, vars) => {
      options.onSuccess?.(vars, data);
      if (options.successToast) toast({ title: options.successToast });
    },
    onError: (error, _vars, context) => {
      if (options.optimistic && context?.previous !== undefined) {
        queryClient.setQueryData(options.optimistic.key, context.previous);
      }
      const message = options.errorTitle && !isUnauthorizedError(error) ? serverMessage(error) : null;
      if (message) {
        toast({ title: options.errorTitle!, description: message, variant: "destructive", duration: 6000 });
        return;
      }
      fallbackError(error);
    },
    onSettled: () => {
      for (const queryKey of options.invalidate) queryClient.invalidateQueries({ queryKey });
    },
  });
}

// ------------------------------------------------------------------ cache updaters
type WithItems<K extends string> = { [P in K]: { id: string; status?: string }[] };

/** Flips one item's status between pending and done in a list inside a cached object. */
export const toggleStatusIn =
  <K extends string>(listKey: K) =>
  (old: WithItems<K>, { id, status }: { id: string; status: string }) => ({
    ...old,
    [listKey]: old[listKey].map((item) =>
      item.id === id ? { ...item, status: status === "done" ? "pending" : "done" } : item,
    ),
  });

/** Removes one item by id from a list inside a cached object. */
export const removeFrom =
  <K extends string>(listKey: K) =>
  (old: WithItems<K>, id: string) => ({ ...old, [listKey]: old[listKey].filter((item) => item.id !== id) });

/** Replaces a list inside a cached object with the reordered items. */
export const reorderIn =
  <K extends string>(listKey: K) =>
  (old: WithItems<K>, items: { id: string }[]) => ({
    ...old,
    [listKey]: items.map((item, index) => ({ ...item, displayOrder: index })),
  });
