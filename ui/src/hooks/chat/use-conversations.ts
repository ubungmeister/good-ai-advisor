import { useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";

import { listConversations, type ConversationSummary } from "../../api";
import type { ApiError } from "../../lib/api-client";
import { useAuthStore } from "../../store";
import { useCurrentUser } from "../auth";
import { chatQueryKeys } from "./chat-query-keys";

export function useConversations(): UseQueryResult<
  ConversationSummary[],
  ApiError
> {
  const authStatus = useAuthStore((state) => state.status);
  const supabaseUserId = useAuthStore((state) => state.user?.id);
  const currentUser = useCurrentUser();

  return useQuery<ConversationSummary[], ApiError>({
    queryKey: chatQueryKeys.conversations(supabaseUserId),
    queryFn: ({ signal }) => listConversations(signal),
    enabled:
      authStatus === "authenticated" &&
      Boolean(supabaseUserId) &&
      currentUser.isSuccess,
    retry: false,
    staleTime: 30_000,
  });
}
