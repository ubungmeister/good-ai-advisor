import { createElement, type ReactNode } from "react";
import {
  cleanup,
  renderHook,
  waitFor,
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

const { getCurrentUser, listConversations, getConversation } = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  listConversations: vi.fn(),
  getConversation: vi.fn(),
}));

vi.mock("../../api", () => ({
  getCurrentUser,
  listConversations,
  getConversation,
}));

import { useConversation } from "./use-conversation";
import { useConversations } from "./use-conversations";
import { useAuthStore } from "../../store";

const appUser = {
  id: "application-user-id",
  email: "traveler@example.com",
  status: "ACTIVE",
  person: {
    first_name: "Test",
    last_name: "Traveler",
    date_of_birth: null,
    phone: null,
  },
};

const summary = {
  conversation_id: "9a7f2542-b0ae-4a80-8517-308ad21532f1",
  policy_id: null,
  policy_number: null,
  created_at: "2026-12-01T10:00:00",
  last_activity_at: "2026-12-01T10:01:00",
};

const detail = {
  ...summary,
  messages: [],
};

const queryClients: QueryClient[] = [];

function authenticateAs(supabaseUserId: string) {
  useAuthStore.setState({
    status: "authenticated",
    user: { id: supabaseUserId } as unknown as User,
  });
}

function createQueryClient() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: 3,
        retryDelay: 0,
        gcTime: Infinity,
      },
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

describe("chat conversation queries", () => {
  beforeEach(() => {
    useAuthStore.setState({ status: "unauthenticated", user: null });
    getCurrentUser.mockReset().mockResolvedValue(appUser);
    listConversations.mockReset().mockResolvedValue([summary]);
    getConversation.mockReset().mockResolvedValue(detail);
  });

  afterEach(() => {
    cleanup();
    useAuthStore.setState({ status: "unauthenticated", user: null });
    for (const queryClient of queryClients.splice(0)) {
      queryClient.clear();
    }
  });

  it("waits for backend identity and scopes history by Supabase user ID", async () => {
    const supabaseUserId = "supabase-user-a";
    authenticateAs(supabaseUserId);
    let resolveCurrentUser!: (value: unknown) => void;
    getCurrentUser.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCurrentUser = resolve;
      }),
    );
    const queryClient = createQueryClient();

    const { result } = renderHook(() => useConversations(), {
      wrapper: createWrapper(queryClient),
    });

    await waitFor(() => expect(getCurrentUser).toHaveBeenCalledTimes(1));
    expect(listConversations).not.toHaveBeenCalled();

    resolveCurrentUser(appUser);

    await waitFor(() => expect(listConversations).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.data).toEqual([summary]));
    expect(listConversations).toHaveBeenCalledWith(expect.any(AbortSignal));
    expect(
      queryClient
        .getQueryCache()
        .getAll()
        .map((query) => query.queryKey),
    ).toContainEqual(["chat", "conversations", supabaseUserId]);
  });

  it("does not fetch history before Supabase authentication", () => {
    const queryClient = createQueryClient();

    renderHook(() => useConversations(), {
      wrapper: createWrapper(queryClient),
    });

    expect(getCurrentUser).not.toHaveBeenCalled();
    expect(listConversations).not.toHaveBeenCalled();
  });

  it("loads the exact conversation UUID and does not retry a 404", async () => {
    const supabaseUserId = "supabase-user-b";
    const conversationId = "9a7f2542-b0ae-4a80-8517-308ad21532f1";
    authenticateAs(supabaseUserId);
    getConversation.mockRejectedValueOnce(
      Object.assign(new Error("not found"), {
        kind: "http",
        status: 404,
      }),
    );
    const queryClient = createQueryClient();

    const { result } = renderHook(() => useConversation(conversationId), {
      wrapper: createWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(getConversation).toHaveBeenCalledTimes(1);
    expect(getConversation).toHaveBeenCalledWith(
      conversationId,
      expect.any(AbortSignal),
    );
    expect(
      queryClient
        .getQueryCache()
        .getAll()
        .map((query) => query.queryKey),
    ).toContainEqual([
      "chat",
      "conversation",
      supabaseUserId,
      conversationId,
    ]);
  });

  it("does not fetch detail until backend identity is verified", async () => {
    const supabaseUserId = "supabase-user-c";
    authenticateAs(supabaseUserId);
    let resolveCurrentUser!: (value: unknown) => void;
    getCurrentUser.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCurrentUser = resolve;
      }),
    );
    const queryClient = createQueryClient();

    renderHook(
      () => useConversation("9a7f2542-b0ae-4a80-8517-308ad21532f1"),
      { wrapper: createWrapper(queryClient) },
    );

    await waitFor(() => expect(getCurrentUser).toHaveBeenCalledTimes(1));
    expect(getConversation).not.toHaveBeenCalled();

    resolveCurrentUser(appUser);

    await waitFor(() => expect(getConversation).toHaveBeenCalledTimes(1));
  });
});
