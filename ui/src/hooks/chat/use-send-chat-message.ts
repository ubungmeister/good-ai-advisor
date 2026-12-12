import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  sendMessage,
  type ChatRequest,
  type ChatResponse,
} from "../../api";
import { ApiError } from "../../lib/api-client";
import { getChatAccountGeneration } from "../../lib/chat-account-boundary";
import { useAuthStore, useChatDraftStore } from "../../store";
import { chatQueryKeys } from "./chat-query-keys";

interface ChatMutationVariables {
  request: ChatRequest;
  userId: string;
  generation: number;
  conversationId?: string;
  signal: AbortSignal;
}

export type ChatSendResult =
  | { kind: "sent"; response: ChatResponse }
  | { kind: "offline" }
  | { kind: "stale" }
  | { kind: "failed" };

function getChatErrorMessage(error: unknown, isFirstTurn: boolean): string {
  let message: string;
  let mayHaveBeenPersisted = false;

  if (error instanceof ApiError) {
    if (error.kind === "unauthenticated" || error.status === 401) {
      return "Please sign in again to continue.";
    }

    if (error.status === 404) {
      return "The selected policy or conversation is unavailable.";
    }

    if (error.status === 503) {
      message = "The assistant is temporarily unavailable.";
      mayHaveBeenPersisted = true;
    } else if (error.kind === "configuration") {
      message = "The chat service is not configured.";
    } else if (error.kind === "session") {
      message = "Your sign-in session could not be verified.";
    } else if (
      error.kind === "network" ||
      error.kind === "invalid-response"
    ) {
      message = "Could not contact the assistant.";
      mayHaveBeenPersisted = true;
    } else if (
      error.kind === "http" &&
      error.status !== undefined &&
      error.status >= 500
    ) {
      message = "The assistant is temporarily unavailable.";
      mayHaveBeenPersisted = true;
    } else {
      message = "Could not contact the assistant.";
    }
  } else {
    message = "Could not contact the assistant.";
    mayHaveBeenPersisted = true;
  }

  if (mayHaveBeenPersisted) {
    const persistenceWarning = isFirstTurn
      ? "Your message may already have been saved; sending again could create a second conversation."
      : "Your message may already have been saved; sending again could duplicate it in this conversation.";
    return `${message} ${persistenceWarning} Check before sending again.`;
  }

  return message;
}

const offlineErrorMessage = "You are offline. Connect to send your message.";

function isCurrentAccount(userId: string, generation: number): boolean {
  const authState = useAuthStore.getState();
  return (
    authState.status === "authenticated" &&
    authState.user?.id === userId &&
    getChatAccountGeneration() === generation
  );
}

export function useSendChatMessage() {
  const queryClient = useQueryClient();
  const authStatus = useAuthStore((state) => state.status);
  const supabaseUserId = useAuthStore((state) => state.user?.id);
  const abortControllerRef = useRef<AbortController | null>(null);
  const [errorMessage, setErrorMessage] = useState("");

  const mutation = useMutation<ChatResponse, unknown, ChatMutationVariables>({
    mutationKey: [...chatQueryKeys.all, "send", supabaseUserId],
    mutationFn: ({ request, signal }) => sendMessage(request, signal),
    networkMode: "always",
    retry: false,
    onSettled: (_response, _error, variables) => {
      if (!isCurrentAccount(variables.userId, variables.generation)) {
        return;
      }

      void queryClient.invalidateQueries({
        queryKey: chatQueryKeys.conversations(variables.userId),
      });
      if (variables.conversationId) {
        void queryClient.invalidateQueries({
          queryKey: chatQueryKeys.conversation(
            variables.userId,
            variables.conversationId,
          ),
        });
      }
    },
  });
  const mutateAsync = mutation.mutateAsync;

  useEffect(
    () => () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    },
    [supabaseUserId],
  );

  const send = useCallback(
    async (request: ChatRequest): Promise<ChatSendResult> => {
      setErrorMessage("");

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setErrorMessage(offlineErrorMessage);
        return { kind: "offline" };
      }

      if (authStatus !== "authenticated" || !supabaseUserId) {
        return { kind: "stale" };
      }

      const conversationId =
        "conversation_id" in request ? request.conversation_id : undefined;
      const draftSlot = conversationId ?? "new";
      useChatDraftStore.getState().clearDraft(supabaseUserId, draftSlot);

      const generation = getChatAccountGeneration();
      const controller = new AbortController();
      abortControllerRef.current?.abort();
      abortControllerRef.current = controller;

      try {
        const response = await mutateAsync({
          request,
          userId: supabaseUserId,
          generation,
          conversationId,
          signal: controller.signal,
        });
        if (
          controller.signal.aborted ||
          !isCurrentAccount(supabaseUserId, generation)
        ) {
          return { kind: "stale" };
        }
        return { kind: "sent", response };
      } catch (error) {
        if (
          controller.signal.aborted ||
          !isCurrentAccount(supabaseUserId, generation)
        ) {
          return { kind: "stale" };
        }
        setErrorMessage(
          getChatErrorMessage(error, "policy_id" in request),
        );
        return { kind: "failed" };
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
      }
    },
    [authStatus, mutateAsync, supabaseUserId],
  );

  return { ...mutation, errorMessage, send };
}
