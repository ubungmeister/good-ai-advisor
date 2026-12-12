import { useQuery } from "@tanstack/react-query";
import { getCurrentUser } from "../../api";
import { useAuthStore } from "../../store";

/**
 * Loads the backend-resolved app user only after Supabase reports an
 * authenticated account. The query key is account-scoped, and the API client
 * reads the current token per request rather than copying it into query data.
 */
export function useCurrentUser() {
  const authStatus = useAuthStore((state) => state.status);
  const authUserId = useAuthStore((state) => state.user?.id);

  return useQuery({
    queryKey: ["users", "me", authUserId],
    queryFn: ({ signal }) => getCurrentUser(signal),
    enabled: authStatus === "authenticated" && Boolean(authUserId),
    retry: false,
    staleTime: 30_000,
  });
}
