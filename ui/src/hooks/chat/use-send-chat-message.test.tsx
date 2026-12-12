import { createElement, type ReactNode } from "react";
import {
  act,
  cleanup,
  renderHook,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const { sendMessage } = vi.hoisted(() => ({
  sendMessage: vi.fn(),
}));

vi.mock("../../api", () => ({ sendMessage }));

import { ApiError } from "../../lib/api-client";
import { useAuthStore, useChatDraftStore } from "../../store";
import { chatQueryKeys } from "./chat-query-keys";
import { useSendChatMessage } from "./use-send-chat-message";

const userId = "supabase-user-a";

const firstTurnRequest = {
  message: "What is my baggage coverage?",
  policy_id: "policy-1",
};

const queryClients: QueryClient[] = [];

function createQueryClient() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  queryClients.push(queryClient);
  return queryClient;
}

function createWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(
      QueryClientProvider,
      { client: queryClient },
      children,
    );
  };
}

function authenticate() {
  useAuthStore.setState({
    status: "authenticated",
    user: { id: userId } as unknown as User,
  });
}

describe("useSendChatMessage", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    useAuthStore.setState({ status: "unauthenticated", user: null });
    useChatDraftStore.setState({ drafts: {}, storageAvailable: true });
    sendMessage.mockReset();
  });

  afterEach(() => {
    cleanup();
    useAuthStore.setState({ status: "unauthenticated", user: null });
    useChatDraftStore.setState({ drafts: {}, storageAvailable: true });
    window.sessionStorage.clear();
    for (const queryClient of queryClients.splice(0)) {
      queryClient.clear();
    }
    vi.restoreAllMocks();
  });

  it("clears attempted drafts and exposes a safe persistence warning", async () => {
    authenticate();
    useChatDraftStore.getState().setDraft(userId, "new", {
      text: firstTurnRequest.message,
      policyId: firstTurnRequest.policy_id,
    });
    sendMessage.mockRejectedValueOnce(new ApiError("http", 503));

    const queryClient = createQueryClient();
    const conversationsKey = chatQueryKeys.conversations(userId);
    queryClient.setQueryData(conversationsKey, []);
    const { result } = renderHook(() => useSendChatMessage(), {
      wrapper: createWrapper(queryClient),
    });
    let outcome: unknown;

    await act(async () => {
      outcome = await result.current.send(firstTurnRequest);
    });

    expect(outcome).toEqual({ kind: "failed" });
    expect(result.current.errorMessage).toBe(
      "The assistant is temporarily unavailable. Your message may already have been saved; sending again could create a second conversation. Check before sending again.",
    );
    expect(useChatDraftStore.getState().getDraft(userId, "new")).toBeUndefined();
    expect(queryClient.getQueryState(conversationsKey)?.isInvalidated).toBe(true);
    expect(sendMessage).toHaveBeenCalledWith(
      firstTurnRequest,
      expect.any(AbortSignal),
    );
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });

  it("invalidates the failed follow-up conversation detail without retrying", async () => {
    authenticate();
    const conversationId = "9a7f2542-b0ae-4a80-8517-308ad21532f1";
    const request = {
      message: "Was my previous baggage question saved?",
      conversation_id: conversationId,
    };
    useChatDraftStore.getState().setDraft(userId, conversationId, {
      text: request.message,
    });
    sendMessage.mockRejectedValueOnce(new ApiError("http", 503));

    const queryClient = createQueryClient();
    const conversationsKey = chatQueryKeys.conversations(userId);
    const conversationKey = chatQueryKeys.conversation(userId, conversationId);
    queryClient.setQueryData(conversationsKey, []);
    queryClient.setQueryData(conversationKey, {
      conversation_id: conversationId,
      policy_id: "policy-1",
      policy_number: "POLICY-001",
      created_at: "2026-12-01T10:00:00Z",
      last_activity_at: "2026-12-01T10:00:00Z",
      messages: [],
    });
    const { result } = renderHook(() => useSendChatMessage(), {
      wrapper: createWrapper(queryClient),
    });
    let outcome: unknown;

    await act(async () => {
      outcome = await result.current.send(request);
    });

    expect(outcome).toEqual({ kind: "failed" });
    expect(queryClient.getQueryState(conversationsKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(conversationKey)?.isInvalidated).toBe(true);
    expect(
      useChatDraftStore.getState().getDraft(userId, conversationId),
    ).toBeUndefined();
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });

  it("preserves the draft and reports offline without creating a mutation", async () => {
    authenticate();
    useChatDraftStore.getState().setDraft(userId, "new", {
      text: firstTurnRequest.message,
      policyId: firstTurnRequest.policy_id,
    });
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);

    const queryClient = createQueryClient();
    const { result } = renderHook(() => useSendChatMessage(), {
      wrapper: createWrapper(queryClient),
    });
    let outcome: unknown;

    await act(async () => {
      outcome = await result.current.send(firstTurnRequest);
    });

    expect(outcome).toEqual({ kind: "offline" });
    expect(result.current.errorMessage).toBe(
      "You are offline. Connect to send your message.",
    );
    expect(
      useChatDraftStore.getState().getDraft(userId, "new"),
    ).toEqual({
      text: firstTurnRequest.message,
      policyId: firstTurnRequest.policy_id,
    });
    expect(sendMessage).not.toHaveBeenCalled();
    expect(queryClient.getMutationCache().getAll()).toHaveLength(0);
  });
});
