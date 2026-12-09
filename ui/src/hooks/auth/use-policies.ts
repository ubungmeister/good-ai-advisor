import { useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import { getPolicies, type ApiPolicy } from "../../api";
import type { ApiError } from "../../lib/api-client";
import { useCurrentUser } from "./use-current-user";
import { useAuthStore } from "../../store";

/**
 * Loads policies only after the backend has verified the current Supabase
 * account. Results are isolated by Supabase user ID and the API resolves
 * ownership from the bearer token rather than a client-supplied user ID.
 */
export function usePolicies(): UseQueryResult<ApiPolicy[], ApiError> {
  const authStatus = useAuthStore((state) => state.status);
  const authUserId = useAuthStore((state) => state.user?.id);
  const currentUser = useCurrentUser();

  return useQuery<ApiPolicy[], ApiError>({
    queryKey: ["policies", authUserId],
    queryFn: ({ signal }) => getPolicies(signal),
    enabled:
      authStatus === "authenticated" &&
      Boolean(authUserId) &&
      currentUser.isSuccess,
    retry: false,
    staleTime: 30_000,
  });
}
