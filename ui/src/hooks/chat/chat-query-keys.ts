const chatRoot = ["chat"] as const;

export const chatQueryKeys = {
  all: chatRoot,
  conversations: (supabaseUserId: string | undefined) =>
    [...chatRoot, "conversations", supabaseUserId] as const,
  conversation: (
    supabaseUserId: string | undefined,
    conversationId: string,
  ) => [...chatRoot, "conversation", supabaseUserId, conversationId] as const,
};
