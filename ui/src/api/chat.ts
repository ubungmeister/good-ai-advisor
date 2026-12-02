import { apiRequest } from "../lib/api-client";

export type ChatRequest =
  | {
      message: string;
      policy_id: string;
      conversation_id?: never;
    }
  | {
      message: string;
      conversation_id: string;
      policy_id?: never;
    };

export interface ChatResponse {
  answer: string;
  conversation_id: string;
}

export function sendMessage(request: ChatRequest): Promise<ChatResponse> {
  return apiRequest<ChatResponse>("/chat", {
    method: "POST",
    body: JSON.stringify(request),
  });
}
