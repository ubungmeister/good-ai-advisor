import { apiRequest } from "../lib/api-client";

export type ConversationRole = "USER" | "ASSISTANT" | "SYSTEM";

export interface ConversationSummary {
  conversation_id: string;
  policy_id: string | null;
  policy_number: string | null;
  created_at: string;
  last_activity_at: string;
}

export interface ConversationMessage {
  id: string;
  role: ConversationRole;
  content: string;
  created_at: string;
}

export interface ConversationDetail extends ConversationSummary {
  messages: ConversationMessage[];
}

export function listConversations(
  signal?: AbortSignal,
): Promise<ConversationSummary[]> {
  return apiRequest<ConversationSummary[]>("/api/conversations", {
    method: "GET",
    signal,
  });
}

export function getConversation(
  id: string,
  signal?: AbortSignal,
): Promise<ConversationDetail> {
  return apiRequest<ConversationDetail>(
    `/api/conversations/${encodeURIComponent(id)}`,
    {
      method: "GET",
      signal,
    },
  );
}
