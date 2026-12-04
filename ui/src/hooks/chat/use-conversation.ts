import { useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";

import { getConversation, type ConversationDetail } from "../../api";
import type { ApiError } from "../../lib/api-client";
import { useAuthStore } from "../../store";
import { useCurrentUser } from "../auth";
import { chatQueryKeys } from "./chat-query-keys";

export function useConversation(
  conversationId: string,
): UseQueryResult<ConversationDetail, ApiError> {
  const authStatus = useAuthStore((state) => state.status);
  const supabaseUserId = useAuthStore((state) => state.user?.id);
  const currentUser = useCurrentUser();

  return useQuery<ConversationDetail, ApiError>({
    queryKey: chatQueryKeys.conversation(supabaseUserId, conversationId),
    queryFn: ({ signal }) => getConversation(conversationId, signal),
    enabled:
      authStatus === "authenticated" &&
      Boolean(supabaseUserId) &&
      currentUser.isSuccess &&
      Boolean(conversationId),
    retry: false,
  });
}
