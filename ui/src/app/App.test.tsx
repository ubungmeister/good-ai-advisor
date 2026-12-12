import { createElement } from "react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { queryClient } from "../lib/query-client";
import { ApiError } from "../lib/api-client";
import { useAuthStore, useChatDraftStore } from "../store";
import { Providers } from "./providers";
import { appRoutes } from "./router";
import { sendMessage } from "../api";

type TestMessage = {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  created_at: string;
};

type TestConversation = {
  conversation_id: string;
  policy_id: string | null;
  policy_number: string | null;
  created_at: string;
  last_activity_at: string;
  messages: TestMessage[];
};

const {
  auth,
  authListeners,
  mockSendMessage,
  mockSendMessageApi,
  mockListConversations,
  mockGetConversation,
  serverConversationDetails,
  serverConversationSummaries,
  serverConversationOwners,
  sendSignals,
  testAuthState,
} = vi.hoisted(() => {
  const authListeners: Array<(event: string, session: unknown) => void> = [];
  const serverConversationDetails = new Map<string, unknown>();
  const serverConversationSummaries = new Map<string, unknown>();
  const serverConversationOwners = new Map<string, string>();
  const sendSignals: Array<AbortSignal | undefined> = [];
  const testAuthState = { userId: null as string | null, messageSequence: 0 };
  const auth = {
    getSession: vi.fn(),
    signInWithPassword: vi.fn(),
    signOut: vi.fn(),
    onAuthStateChange: vi.fn(
      (listener: (event: string, session: unknown) => void) => {
        authListeners.push((event, session) => {
          let sessionUserId: string | null = null;
          if (
            typeof session === "object" &&
            session !== null &&
            "user" in session &&
            typeof session.user === "object" &&
            session.user !== null &&
            "id" in session.user &&
            typeof session.user.id === "string"
          ) {
            sessionUserId = session.user.id;
          }
          if (sessionUserId) {
            testAuthState.userId = sessionUserId;
          } else if (event === "SIGNED_OUT" || event === "INITIAL_SESSION") {
            testAuthState.userId = null;
          }
          listener(event, session);
        });
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    ),
  };
  const mockSendMessage = vi.fn();
  const mockSendMessageApi = vi.fn();
  const mockListConversations = vi.fn();
  const mockGetConversation = vi.fn();

  return {
    auth,
    authListeners,
    mockSendMessage,
    mockSendMessageApi,
    mockListConversations,
    mockGetConversation,
    serverConversationDetails,
    serverConversationSummaries,
    serverConversationOwners,
    sendSignals,
    testAuthState,
  };
});

vi.mock("../lib/supabase", () => ({
  supabase: { auth },
}));

vi.mock("../api/chat", () => ({
  sendMessage: mockSendMessageApi,
}));

vi.mock("../api/conversations", () => ({
  listConversations: mockListConversations,
  getConversation: mockGetConversation,
}));

function emitInitialSignedOutEvent() {
  authListeners[0]?.("INITIAL_SESSION", null);
}

function makeApiUser(id = "app-user-id", email = "app-user@example.com") {
  return {
    id,
    email,
    status: "ACTIVE",
    person: {
      first_name: "Test",
      last_name: "User",
      date_of_birth: null,
      phone: null,
    },
  };
}

function makePolicy(id: string, policyNumber: string) {
  return {
    id,
    policy_number: policyNumber,
    policy_status: "ACTIVE",
    payment_status: "PAID",
    start_date: "2026-01-01",
    end_date: "2026-12-31",
    premium_amount: "145.50",
    currency: "USD",
    paid_at: "2026-01-02T10:00:00",
  };
}

function makeApiResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: vi.fn().mockResolvedValue(body),
  };
}

function mockAuthenticatedApiResponses(responses: unknown[]) {
  vi.stubEnv("VITE_API_URL", "https://api.example");
  auth.getSession.mockResolvedValue({
    data: { session: { access_token: "stage-3-test-token" } },
    error: null,
  });
  const pendingResponses = [...responses];
  const fetchMock = vi
    .fn()
    .mockImplementation(() => Promise.resolve(pendingResponses.shift()));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function mockAuthenticatedApiResponsesByEndpoint(
  userResponse: unknown,
  policiesResponse: unknown,
) {
  vi.stubEnv("VITE_API_URL", "https://api.example");
  auth.getSession.mockResolvedValue({
    data: { session: { access_token: "stage-3-test-token" } },
    error: null,
  });
  const fetchMock = vi.fn().mockImplementation((url: string) => {
    if (url.endsWith("/api/users/me")) {
      return Promise.resolve(userResponse);
    }
    if (url.endsWith("/api/policies")) {
      return Promise.resolve(policiesResponse);
    }
    return Promise.resolve(undefined);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderAt(pathname: string) {
  const router = createMemoryRouter(appRoutes, {
    initialEntries: [pathname],
  });

  render(
    createElement(
      Providers,
      null,
      createElement(RouterProvider, { router }),
    ),
  );

  return router;
}

function makeConversationDetail(
  conversationId: string,
  options: {
    policyId?: string | null;
    policyNumber?: string | null;
    messages?: TestMessage[];
    createdAt?: string;
    lastActivityAt?: string;
  } = {},
): TestConversation {
  const createdAt = options.createdAt ?? "2026-12-01T10:00:00";
  return {
    conversation_id: conversationId,
    policy_id: options.policyId ?? "policy-1",
    policy_number: options.policyNumber ?? "POLICY-001",
    created_at: createdAt,
    last_activity_at: options.lastActivityAt ?? createdAt,
    messages: options.messages ?? [],
  };
}

function seedConversation(ownerId: string, detail: TestConversation) {
  serverConversationDetails.set(detail.conversation_id, detail);
  serverConversationOwners.set(detail.conversation_id, ownerId);
  serverConversationSummaries.set(detail.conversation_id, {
    conversation_id: detail.conversation_id,
    policy_id: detail.policy_id,
    policy_number: detail.policy_number,
    created_at: detail.created_at,
    last_activity_at: detail.last_activity_at,
  });
}

function persistMockChatTurn(
  ownerId: string | null,
  request: {
    message: string;
    policy_id?: string;
    conversation_id?: string;
  },
  response: { answer: string; conversation_id: string },
) {
  testAuthState.messageSequence += 1;
  const sequence = testAuthState.messageSequence;
  const timestamp = `2026-12-01T10:00:${String(sequence).padStart(2, "0")}`;
  const messageId = (value: number) =>
    `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
  const previous = serverConversationDetails.get(
    response.conversation_id,
  ) as TestConversation | undefined;
  const detail: TestConversation = {
    conversation_id: response.conversation_id,
    policy_id: previous?.policy_id ?? request.policy_id ?? null,
    policy_number: previous?.policy_number ?? null,
    created_at: previous?.created_at ?? timestamp,
    last_activity_at: timestamp,
    messages: [
      ...(previous?.messages ?? []),
      {
        id: messageId(sequence * 2 - 1),
        role: "USER",
        content: request.message,
        created_at: timestamp,
      },
      {
        id: messageId(sequence * 2),
        role: "ASSISTANT",
        content: response.answer,
        created_at: timestamp,
      },
    ],
  };

  if (ownerId) {
    seedConversation(ownerId, detail);
  }
}

const conversationOne = "00000000-0000-4000-8000-000000000001";
const conversationTwo = "00000000-0000-4000-8000-000000000002";
const conversationA = "00000000-0000-4000-8000-00000000000a";
const conversationB = "00000000-0000-4000-8000-00000000000b";

describe("app routes", () => {
  beforeEach(() => {
    useAuthStore.setState({ status: "checking", user: null });
    useChatDraftStore.setState({ drafts: {}, storageAvailable: true });
    auth.getSession.mockReset();
    auth.signInWithPassword.mockReset();
    auth.signOut.mockReset();
    mockSendMessage.mockReset();
    mockSendMessageApi.mockReset();
    mockListConversations.mockReset();
    mockGetConversation.mockReset();
    serverConversationDetails.clear();
    serverConversationSummaries.clear();
    serverConversationOwners.clear();
    sendSignals.length = 0;
    testAuthState.userId = null;
    testAuthState.messageSequence = 0;
    mockListConversations.mockImplementation(async () =>
      Array.from(serverConversationSummaries.values())
        .filter((summary) => {
          const conversationId = (
            summary as { conversation_id: string }
          ).conversation_id;
          return (
            serverConversationOwners.get(conversationId) ===
            testAuthState.userId
          );
        })
        .sort((left, right) => {
          const leftActivity = (
            left as { last_activity_at: string }
          ).last_activity_at;
          const rightActivity = (
            right as { last_activity_at: string }
          ).last_activity_at;
          return rightActivity.localeCompare(leftActivity);
        }),
    );
    mockGetConversation.mockImplementation(async (conversationId: string) => {
      if (
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          conversationId,
        )
      ) {
        throw new ApiError("http", 422);
      }
      if (
        serverConversationOwners.get(conversationId) !== testAuthState.userId
      ) {
        throw new ApiError("http", 404);
      }
      const detail = serverConversationDetails.get(conversationId);
      if (!detail) {
        throw new ApiError("http", 404);
      }
      return detail;
    });
    mockSendMessageApi.mockImplementation(
      async (
        request: {
          message: string;
          policy_id?: string;
          conversation_id?: string;
        },
        signal?: AbortSignal,
      ) => {
        sendSignals.push(signal);
        const ownerAtRequest = testAuthState.userId;
        const response = await mockSendMessage(request);
        if (
          !response ||
          typeof response !== "object" ||
          !("conversation_id" in response) ||
          !("answer" in response) ||
          typeof response.conversation_id !== "string" ||
          typeof response.answer !== "string"
        ) {
          return response;
        }

        persistMockChatTurn(ownerAtRequest, request, {
          conversation_id: response.conversation_id,
          answer: response.answer,
        });
        return response;
      },
    );
  });

  afterEach(() => {
    cleanup();
    queryClient.clear();
    window.sessionStorage.clear();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("keeps the chat route available but disables sending for signed-out users", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    renderAt("/chat/new");
    emitInitialSignedOutEvent();

    const input = await screen.findByPlaceholderText(
      "Ask about your insurance...",
    ) as HTMLInputElement;
    expect(input.disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled)
      .toBe(true);
    expect(screen.getByRole("link", { name: "Sign in" })).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not call the backend while the Supabase session is checking", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    renderAt("/");

    expect(await screen.findByText("Checking sign-in...")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("confirms the application user and does not send chat while loading policies", async () => {
    const fetchMock = mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser()),
      makeApiResponse([]),
    ]);
    auth.getSession.mockResolvedValue({
      data: { session: { access_token: "test-access-token" } },
      error: null,
    });

    renderAt("/chat/new");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-id", email: "auth-user@example.com" },
    });

    expect(
      await screen.findByText("Application account: app-user@example.com"),
    ).toBeTruthy();
    expect(
      await screen.findByText(
        "No policies are available for this account. Chat is unavailable.",
      ),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const calls = fetchMock.mock.calls as [string, RequestInit][];
    expect(calls.map(([url]) => url)).toEqual([
      "https://api.example/api/users/me",
      "https://api.example/api/policies",
    ]);
    expect(new Headers(calls[0][1].headers).get("Authorization")).toBe(
      "Bearer test-access-token",
    );
    expect(mockSendMessage).not.toHaveBeenCalled();
    expect(await screen.findByPlaceholderText("Ask about your insurance..."))
      .toBeTruthy();
  });

  it("shows a safe API identity error while keeping chat disabled", async () => {
    vi.stubEnv("VITE_API_URL", "https://api.example");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ detail: "private token verification detail" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    auth.getSession.mockResolvedValue({
      data: { session: { access_token: "test-access-token" } },
      error: null,
    });

    renderAt("/chat/new");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-id", email: "auth-user@example.com" },
    });

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "Please sign in again to verify your application account.",
    );
    expect(alert.textContent).not.toContain("private token verification detail");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const input = await screen.findByPlaceholderText(
      "Ask about your insurance...",
    ) as HTMLInputElement;
    expect(input.disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled)
      .toBe(true);
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it("loads only the verified account's policies and preselects a sole policy", async () => {
    const fetchMock = mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser()),
      makeApiResponse([makePolicy("policy-1", "POLICY-001")]),
    ]);
    mockSendMessage
      .mockResolvedValueOnce({
        answer: "Your policy covers trip delays.",
        conversation_id: conversationOne,
      })
      .mockResolvedValueOnce({
        answer: "The waiting period is 12 hours.",
        conversation_id: conversationOne,
      });

    renderAt("/chat/new");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-id", email: "auth-user@example.com" },
    });

    expect(
      await screen.findByText("Selected policy: POLICY-001"),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const calls = fetchMock.mock.calls as [string, RequestInit][];
    expect(calls.map(([url]) => url)).toEqual([
      "https://api.example/api/users/me",
      "https://api.example/api/policies",
    ]);
    expect(calls[1][1].method ?? "GET").toBe("GET");
    expect(new Headers(calls[1][1].headers).get("Authorization")).toBe(
      "Bearer stage-3-test-token",
    );

    const input = screen.getByPlaceholderText(
      "Ask about your insurance...",
    ) as HTMLInputElement;
    expect(input.disabled).toBe(false);
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled)
      .toBe(true);

    fireEvent.change(input, {
      target: { value: "What is covered for trip delays?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(
      await screen.findByText("Your policy covers trip delays."),
    ).toBeTruthy();
    expect(mockSendMessage).toHaveBeenNthCalledWith(1, {
      message: "What is covered for trip delays?",
      policy_id: "policy-1",
    });

    const followUpInput = await screen.findByRole("textbox", {
      name: "Message",
    });
    fireEvent.change(followUpInput, {
      target: { value: "How long is the waiting period?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(
      await screen.findByText("The waiting period is 12 hours."),
    ).toBeTruthy();
    expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
      message: "How long is the waiting period?",
      conversation_id: conversationOne,
    });
  });

  it("keeps a sole policy selected if a refresh adds another policy mid-conversation", async () => {
    const fetchMock = mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser()),
      makeApiResponse([makePolicy("policy-a", "POLICY-A-001")]),
      makeApiResponse([
        makePolicy("policy-a", "POLICY-A-001"),
        makePolicy("policy-b", "POLICY-B-001"),
      ]),
    ]);
    mockSendMessage
      .mockResolvedValueOnce({
        answer: "First-turn answer.",
        conversation_id: conversationA,
      })
      .mockResolvedValueOnce({
        answer: "Follow-up answer.",
        conversation_id: conversationA,
      });

    renderAt("/chat/new");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-id", email: "auth-user@example.com" },
    });

    expect(await screen.findByText("Selected policy: POLICY-A-001")).toBeTruthy();
    const input = screen.getByPlaceholderText(
      "Ask about your insurance...",
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "First-turn question" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("First-turn answer.")).toBeTruthy();

    await act(async () => {
      await queryClient.invalidateQueries({
        queryKey: ["policies", "supabase-user-id"],
      });
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(await screen.findByText("Selected policy: POLICY-A-001")).toBeTruthy();
    expect(screen.queryByLabelText("Policy")).toBeNull();
    const followUpInput = await screen.findByRole("textbox", {
      name: "Message",
    });
    expect((followUpInput as HTMLTextAreaElement).disabled).toBe(false);
    fireEvent.change(followUpInput, {
      target: { value: "Follow-up question" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("Follow-up answer.")).toBeTruthy();
    expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
      message: "Follow-up question",
      conversation_id: conversationA,
    });
  });

  it("requires a policy choice, locks it for a conversation, and unlocks for a new one", async () => {
    mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser()),
      makeApiResponse([
        makePolicy("policy-1", "POLICY-001"),
        makePolicy("policy-2", "POLICY-002"),
      ]),
    ]);
    mockSendMessage
      .mockResolvedValueOnce({
        answer: "Answer for policy two.",
        conversation_id: conversationTwo,
      })
      .mockResolvedValueOnce({
        answer: "Answer for policy one.",
        conversation_id: conversationOne,
      });

    renderAt("/chat/new");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-id", email: "auth-user@example.com" },
    });

    await screen.findByRole("option", { name: /POLICY-001/ });
    const policySelect = screen.getByLabelText(
      "Policy",
    ) as HTMLSelectElement;
    expect(policySelect.value).toBe("");
    expect(
      screen.getByRole("option", { name: "Select a policy" }),
    ).toBeTruthy();

    const input = screen.getByPlaceholderText(
      "Ask about your insurance...",
    ) as HTMLInputElement;
    expect(input.disabled).toBe(true);
    fireEvent.change(policySelect, { target: { value: "policy-2" } });
    expect(policySelect.value).toBe("policy-2");
    expect(input.disabled).toBe(false);
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled)
      .toBe(true);

    fireEvent.change(input, {
      target: { value: "Question for policy two" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("Answer for policy two.")).toBeTruthy();
    expect(mockSendMessage).toHaveBeenNthCalledWith(1, {
      message: "Question for policy two",
      policy_id: "policy-2",
    });

    expect(screen.getByText("Selected policy: POLICY-002")).toBeTruthy();
    expect(screen.queryByLabelText("Policy")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "New chat" }));

    const policySelectForNewConversation = await screen.findByLabelText(
      "Policy",
    ) as HTMLSelectElement;
    expect(policySelectForNewConversation.disabled).toBe(false);
    fireEvent.change(policySelectForNewConversation, {
      target: { value: "policy-1" },
    });
    expect(policySelectForNewConversation.value).toBe("policy-1");

    const inputForNewConversation = screen.getByPlaceholderText(
      "Ask about your insurance...",
    );
    fireEvent.change(inputForNewConversation, {
      target: { value: "Question for policy one" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("Answer for policy one.")).toBeTruthy();
    expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
      message: "Question for policy one",
      policy_id: "policy-1",
    });
  });

  it.each([
    [
      new ApiError("http", 401),
      "Please sign in again to continue.",
    ],
    [
      new ApiError("http", 404),
      "The selected policy or conversation is unavailable.",
    ],
    [
      new ApiError("http", 503),
      "The assistant is temporarily unavailable. Your message may already have been saved; sending again could create a second conversation. Check before sending again.",
    ],
    [
      new ApiError("network"),
      "Could not contact the assistant. Your message may already have been saved; sending again could create a second conversation. Check before sending again.",
    ],
  ])("shows a safe first-turn error and does not retry automatically", async (
    failure,
    expectedMessage,
  ) => {
    mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser()),
      makeApiResponse([makePolicy("policy-1", "POLICY-001")]),
    ]);
    mockSendMessage.mockRejectedValueOnce(failure);

    renderAt("/chat/new");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-id", email: "auth-user@example.com" },
    });

    await screen.findByText("Selected policy: POLICY-001");
    const input = screen.getByPlaceholderText(
      "Ask about your insurance...",
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "First-turn question" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(expectedMessage);
    expect(alert.textContent).not.toContain("private");
    expect(mockSendMessage).toHaveBeenCalledTimes(1);
    expect(input.disabled).toBe(false);
  });

  it("allows another first-turn submission only after explicit user input", async () => {
    mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser()),
      makeApiResponse([makePolicy("policy-1", "POLICY-001")]),
    ]);
    mockSendMessage
      .mockRejectedValueOnce(new ApiError("http", 503))
      .mockResolvedValueOnce({
        answer: "A later manual request succeeded.",
        conversation_id: conversationTwo,
      });

    renderAt("/chat/new");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-id", email: "auth-user@example.com" },
    });

    await screen.findByText("Selected policy: POLICY-001");
    const input = screen.getByPlaceholderText(
      "Ask about your insurance...",
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "First question" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(mockSendMessage).toHaveBeenCalledTimes(1);
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled)
      .toBe(true);
    expect(
      useChatDraftStore
        .getState()
        .getDraft("supabase-user-id", "new"),
    ).toBeUndefined();

    fireEvent.change(input, { target: { value: "Manual new question" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(
      await screen.findByText("A later manual request succeeded."),
    ).toBeTruthy();
    expect(mockSendMessage).toHaveBeenCalledTimes(2);
    expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
      message: "Manual new question",
      policy_id: "policy-1",
    });
  });

  it.each([
    [
      new ApiError("http", 503),
      "The assistant is temporarily unavailable. Your message may already have been saved; sending again could duplicate it in this conversation. Check before sending again.",
    ],
    [
      new ApiError("network"),
      "Could not contact the assistant. Your message may already have been saved; sending again could duplicate it in this conversation. Check before sending again.",
    ],
  ])("warns that a failed follow-up may have been saved", async (
    failure,
    expectedMessage,
  ) => {
    mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser()),
      makeApiResponse([makePolicy("policy-1", "POLICY-001")]),
    ]);
    mockSendMessage
      .mockResolvedValueOnce({
        answer: "First-turn answer.",
        conversation_id: conversationOne,
      })
      .mockRejectedValueOnce(failure);

    renderAt("/chat/new");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-id", email: "auth-user@example.com" },
    });

    await screen.findByText("Selected policy: POLICY-001");
    const input = screen.getByPlaceholderText(
      "Ask about your insurance...",
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "First question" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("First-turn answer.")).toBeTruthy();

    const followUpInput = await screen.findByRole("textbox", {
      name: "Message",
    });
    fireEvent.change(followUpInput, {
      target: { value: "Follow-up question" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(expectedMessage);
    expect(
      useChatDraftStore
        .getState()
        .getDraft("supabase-user-id", conversationOne),
    ).toBeUndefined();
    expect(mockSendMessage).toHaveBeenCalledTimes(2);
    expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
      message: "Follow-up question",
      conversation_id: conversationOne,
    });
    expect((followUpInput as HTMLTextAreaElement).disabled).toBe(false);
  });

  it("keeps the follow-up composer mounted when cached detail refresh fails", async () => {
    const detail = makeConversationDetail(conversationOne, {
      messages: [
        {
          id: "00000000-0000-4000-8000-000000000311",
          role: "USER",
          content: "Prior question",
          created_at: "2026-12-01T10:00:00",
        },
        {
          id: "00000000-0000-4000-8000-000000000312",
          role: "ASSISTANT",
          content: "Prior answer",
          created_at: "2026-12-01T10:01:00",
        },
      ],
    });
    seedConversation("supabase-user-id", detail);
    mockGetConversation
      .mockResolvedValueOnce(detail)
      .mockRejectedValueOnce(new ApiError("http", 503));
    mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser()),
      makeApiResponse([makePolicy("policy-1", "POLICY-001")]),
    ]);
    mockSendMessage.mockRejectedValueOnce(new ApiError("http", 503));

    renderAt(`/chat/${conversationOne}`);
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-id", email: "auth-user@example.com" },
    });

    expect(await screen.findByText("Prior answer")).toBeTruthy();
    const composer = screen.getByRole("form", { name: "Chat composer" });
    const message = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(message, { target: { value: "Follow-up question" } });
    fireEvent.submit(composer);

    expect(
      await screen.findByText("Unable to load this conversation."),
    ).toBeTruthy();
    await waitFor(() => {
      expect(mockGetConversation).toHaveBeenCalledTimes(2);
    });

    const detailQuery = queryClient.getQueryCache().find({
      queryKey: [
        "chat",
        "conversation",
        "supabase-user-id",
        conversationOne,
      ],
    });
    expect(detailQuery?.state.status).toBe("error");
    expect(detailQuery?.state.data).toEqual(detail);
    expect(screen.getByRole("form", { name: "Chat composer" })).toBe(composer);
    expect(screen.getByRole("textbox", { name: "Message" })).toBe(message);
    expect((message as HTMLTextAreaElement).value).toBe("Follow-up question");
    expect((message as HTMLTextAreaElement).disabled).toBe(true);
    expect(
      (screen.getByRole("button", { name: "Send" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(mockSendMessage).toHaveBeenCalledTimes(1);
  });

  it("explains an empty policy list and keeps chat disabled", async () => {
    mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser()),
      makeApiResponse([]),
    ]);

    renderAt("/chat/new");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-id", email: "auth-user@example.com" },
    });

    expect(
      await screen.findByText(
        "No policies are available for this account. Chat is unavailable.",
      ),
    ).toBeTruthy();
    expect(
      (screen.getByPlaceholderText(
        "Ask about your insurance...",
      ) as HTMLInputElement).disabled,
    ).toBe(true);
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled)
      .toBe(true);
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it("does not fetch policies when application identity verification fails", async () => {
    const fetchMock = mockAuthenticatedApiResponses([
      makeApiResponse({ detail: "private token verification detail" }, 401),
    ]);

    renderAt("/chat/new");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-id", email: "auth-user@example.com" },
    });

    expect(
      await screen.findByText(
        "Please sign in again to verify your application account.",
      ),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "https://api.example/api/users/me",
    );
    expect(
      (screen.getByPlaceholderText(
        "Ask about your insurance...",
      ) as HTMLInputElement).disabled,
    ).toBe(true);
  });

  it("does not fetch policies or enable chat while backend identity is pending", async () => {
    let resolveUser!: (response: unknown) => void;
    const pendingUser = new Promise<unknown>((resolve) => {
      resolveUser = resolve;
    });
    const fetchMock = mockAuthenticatedApiResponses([
      pendingUser,
      makeApiResponse([makePolicy("policy-b", "POLICY-B-001")]),
    ]);

    renderAt("/chat/new");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-b", email: "auth-user-b@example.com" },
    });

    expect(
      await screen.findByText("Verifying application account..."),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(
      (screen.getByPlaceholderText(
        "Ask about your insurance...",
      ) as HTMLInputElement).disabled,
    ).toBe(true);
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled)
      .toBe(true);
    expect(mockSendMessage).not.toHaveBeenCalled();

    await act(async () => {
      resolveUser(makeApiResponse(makeApiUser("app-user-b", "user-b@example.com")));
      await pendingUser;
    });

    expect(
      await screen.findByText("Selected policy: POLICY-B-001"),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shows a loading status while the owned-policy request is pending", async () => {
    let resolvePolicies!: (response: unknown) => void;
    const pendingPolicies = new Promise<unknown>((resolve) => {
      resolvePolicies = resolve;
    });
    mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser()),
      pendingPolicies,
    ]);

    renderAt("/chat/new");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-id", email: "auth-user@example.com" },
    });

    expect(await screen.findByText("Loading your policies...")).toBeTruthy();
    expect(
      (screen.getByPlaceholderText(
        "Ask about your insurance...",
      ) as HTMLInputElement).disabled,
    ).toBe(true);

    await act(async () => {
      resolvePolicies(makeApiResponse([makePolicy("policy-pending", "POLICY-PENDING")]));
      await pendingPolicies;
    });

    expect(
      await screen.findByText("Selected policy: POLICY-PENDING"),
    ).toBeTruthy();
  });

  it("shows a safe policy error and retries the policy request", async () => {
    const fetchMock = mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser()),
      makeApiResponse({ detail: "private policy database trace" }, 503),
      makeApiResponse([]),
    ]);

    renderAt("/chat/new");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-id", email: "auth-user@example.com" },
    });

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "Your policies are temporarily unavailable.",
    );
    expect(alert.textContent).not.toContain("private policy database trace");
    expect(
      (screen.getByPlaceholderText(
        "Ask about your insurance...",
      ) as HTMLInputElement).disabled,
    ).toBe(true);
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled)
      .toBe(true);
    expect(mockSendMessage).not.toHaveBeenCalled();
    fireEvent.click(
      await screen.findByRole("button", { name: "Retry policies" }),
    );

    expect(
      await screen.findByText(
        "No policies are available for this account. Chat is unavailable.",
      ),
    ).toBeTruthy();
    expect(
      fetchMock.mock.calls.filter(([url]) =>
        String(url).endsWith("/api/policies"),
      ),
    ).toHaveLength(2);
  });

  it("disables chat when a policy refresh fails despite cached policies", async () => {
    mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser()),
      makeApiResponse([makePolicy("policy-1", "POLICY-001")]),
      makeApiResponse({ detail: "private policy database trace" }, 503),
    ]);

    renderAt("/chat/new");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-id", email: "auth-user@example.com" },
    });

    expect(
      await screen.findByText("Selected policy: POLICY-001"),
    ).toBeTruthy();
    expect(
      (screen.getByPlaceholderText(
        "Ask about your insurance...",
      ) as HTMLInputElement).disabled,
    ).toBe(false);

    await act(async () => {
      await queryClient.invalidateQueries({
        queryKey: ["policies", "supabase-user-id"],
      });
    });

    expect(
      await screen.findByText("Your policies are temporarily unavailable."),
    ).toBeTruthy();
    expect(
      (screen.getByPlaceholderText(
        "Ask about your insurance...",
      ) as HTMLInputElement).disabled,
    ).toBe(true);
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled)
      .toBe(true);
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it("does not carry a policy selection across Supabase accounts", async () => {
    mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser("app-user-a", "user-a@example.com")),
      makeApiResponse([
        makePolicy("policy-a-1", "POLICY-A-001"),
        makePolicy("policy-a-2", "POLICY-A-002"),
      ]),
      makeApiResponse(makeApiUser("app-user-b", "user-b@example.com")),
      makeApiResponse([
        makePolicy("policy-b-1", "POLICY-B-001"),
        makePolicy("policy-b-2", "POLICY-B-002"),
      ]),
    ]);

    renderAt("/chat/new");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-a", email: "auth-user-a@example.com" },
    });

    await screen.findByRole("option", { name: /POLICY-A-001/ });
    const policySelectA = screen.getByLabelText(
      "Policy",
    ) as HTMLSelectElement;
    fireEvent.change(policySelectA, { target: { value: "policy-a-2" } });
    expect(policySelectA.value).toBe("policy-a-2");

    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-b", email: "auth-user-b@example.com" },
    });

    expect(
      await screen.findByText("Application account: user-b@example.com"),
    ).toBeTruthy();
    expect(
      await screen.findByRole("option", { name: /POLICY-B-001/ }),
    ).toBeTruthy();
    expect(
      (screen.getByLabelText("Policy") as HTMLSelectElement).value,
    ).toBe("");
  });

  it("clears the previous transcript and conversation when accounts change", async () => {
    mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser("app-user-a", "user-a@example.com")),
      makeApiResponse([makePolicy("policy-a", "POLICY-A-001")]),
      makeApiResponse(makeApiUser("app-user-b", "user-b@example.com")),
      makeApiResponse([makePolicy("policy-b", "POLICY-B-001")]),
    ]);
    mockSendMessage
      .mockResolvedValueOnce({
        answer: "Account A answer",
        conversation_id: conversationA,
      })
      .mockResolvedValueOnce({
        answer: "Account B answer",
        conversation_id: conversationB,
      });

    renderAt("/chat/new");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-a", email: "auth-user-a@example.com" },
    });

    await screen.findByText("Selected policy: POLICY-A-001");
    const inputA = screen.getByPlaceholderText(
      "Ask about your insurance...",
    ) as HTMLInputElement;
    fireEvent.change(inputA, { target: { value: "Account A question" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("Account A answer")).toBeTruthy();

    await act(async () => {
      authListeners[0]?.("SIGNED_IN", {
        user: { id: "supabase-user-b", email: "auth-user-b@example.com" },
      });
    });

    expect(
      await screen.findByText("Application account: user-b@example.com"),
    ).toBeTruthy();
    expect(await screen.findByText("This conversation is unavailable."))
      .toBeTruthy();
    expect(screen.queryByText("Account A question")).toBeNull();
    expect(screen.queryByText("Account A answer")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "New chat" }));
    expect(
      await screen.findByText("Selected policy: POLICY-B-001"),
    ).toBeTruthy();

    const inputB = screen.getByPlaceholderText(
      "Ask about your insurance...",
    ) as HTMLInputElement;
    fireEvent.change(inputB, { target: { value: "Account B question" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText("Account B answer")).toBeTruthy();
    expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
      message: "Account B question",
      policy_id: "policy-b",
    });
  });

  it("ignores an in-flight chat response after the account changes", async () => {
    mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser("app-user-a", "user-a@example.com")),
      makeApiResponse([makePolicy("policy-a", "POLICY-A-001")]),
      makeApiResponse(makeApiUser("app-user-b", "user-b@example.com")),
      makeApiResponse([makePolicy("policy-b", "POLICY-B-001")]),
    ]);
    let resolveChat!: (response: {
      answer: string;
      conversation_id: string;
    }) => void;
    const pendingChat = new Promise<{
      answer: string;
      conversation_id: string;
    }>((resolve) => {
      resolveChat = resolve;
    });
    mockSendMessage.mockReturnValueOnce(pendingChat);

    renderAt("/chat/new");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-a", email: "auth-user-a@example.com" },
    });

    await screen.findByText("Selected policy: POLICY-A-001");
    fireEvent.change(
      screen.getByPlaceholderText("Ask about your insurance..."),
      { target: { value: "Pending account A question" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("Thinking...")).toBeTruthy();

    await act(async () => {
      authListeners[0]?.("SIGNED_IN", {
        user: { id: "supabase-user-b", email: "auth-user-b@example.com" },
      });
    });

    expect(
      await screen.findByText("Selected policy: POLICY-B-001"),
    ).toBeTruthy();
    expect(screen.queryByText("Pending account A question")).toBeNull();

    await act(async () => {
      resolveChat({
        answer: "Late account A answer",
        conversation_id: conversationA,
      });
      await pendingChat;
    });

    expect(screen.queryByText("Late account A answer")).toBeNull();
    expect(screen.queryByText("Pending account A question")).toBeNull();
  });

  it("navigates from chat to the login route", async () => {
    const router = renderAt("/chat/new");
    emitInitialSignedOutEvent();

    fireEvent.click(await screen.findByRole("link", { name: "Sign in" }));

    expect(await screen.findByLabelText("Email")).toBeTruthy();
    expect(router.state.location.pathname).toBe("/login");
  });

  it("navigates from the login route back to chat", async () => {
    const router = renderAt("/login");
    emitInitialSignedOutEvent();

    fireEvent.click(await screen.findByRole("link", { name: "Back to chat" }));

    expect(
      await screen.findByPlaceholderText("Ask about your insurance..."),
    ).toBeTruthy();
    expect(router.state.location.pathname).toBe("/chat/new");
  });

  it("renders a not-found page for an unknown route", () => {
    renderAt("/missing");

    expect(screen.getByRole("heading", { name: "Page not found" })).toBeTruthy();
  });

  it("keeps chat sending disabled for signed-out users", async () => {
    renderAt("/chat/new");
    emitInitialSignedOutEvent();

    const input = await screen.findByPlaceholderText(
      "Ask about your insurance...",
    ) as HTMLInputElement;
    expect(input.disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled)
      .toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("resumes the account's new-chat draft at / and keeps it across login navigation", async () => {
    const userId = "supabase-user-draft";
    mockAuthenticatedApiResponsesByEndpoint(
      makeApiResponse(makeApiUser()),
      makeApiResponse([makePolicy("policy-1", "POLICY-001")]),
    );
    useChatDraftStore.getState().setDraft(userId, "new", {
      text: "Restore this unsent question",
      policyId: "policy-1",
    });

    const router = renderAt("/");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: userId, email: "draft-user@example.com" },
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/chat/new");
    });
    expect(
      (await screen.findByRole("textbox", {
        name: "Message",
      }) as HTMLTextAreaElement).value,
    ).toBe("Restore this unsent question");
    expect(mockSendMessage).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole("link", { name: "draft-user@example.com" }),
    );
    expect(await screen.findByText("Signed in as draft-user@example.com"))
      .toBeTruthy();
    expect(router.state.location.pathname).toBe("/login");

    fireEvent.click(await screen.findByRole("link", { name: "Back to chat" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/chat/new");
    });
    expect(
      (screen.getByRole("textbox", {
        name: "Message",
      }) as HTMLTextAreaElement).value,
    ).toBe("Restore this unsent question");
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it("opens the most recently active saved conversation from /", async () => {
    const userId = "supabase-user-history";
    seedConversation(
      userId,
      makeConversationDetail(conversationA, {
        policyNumber: "POLICY-OLDER",
        lastActivityAt: "2026-12-01T10:00:00",
        messages: [
          {
            id: "00000000-0000-4000-8000-000000000101",
            role: "ASSISTANT",
            content: "Older answer",
            created_at: "2026-12-01T10:00:00",
          },
        ],
      }),
    );
    seedConversation(
      userId,
      makeConversationDetail(conversationB, {
        policyNumber: "POLICY-NEWER",
        lastActivityAt: "2026-12-02T10:00:00",
        messages: [
          {
            id: "00000000-0000-4000-8000-000000000102",
            role: "ASSISTANT",
            content: "Newest saved answer",
            created_at: "2026-12-02T10:00:00",
          },
        ],
      }),
    );
    mockAuthenticatedApiResponsesByEndpoint(
      makeApiResponse(makeApiUser("app-user-history", "history@example.com")),
      makeApiResponse([makePolicy("policy-1", "POLICY-001")]),
    );

    const router = renderAt("/");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: userId, email: "history@example.com" },
    });

    expect(await screen.findByText("Newest saved answer")).toBeTruthy();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/chat/${conversationB}`);
    });
    expect(mockGetConversation).toHaveBeenCalledWith(
      conversationB,
      expect.any(AbortSignal),
    );
    expect(mockGetConversation).not.toHaveBeenCalledWith(
      conversationA,
      expect.any(AbortSignal),
    );
    expect(screen.queryByText("Older answer")).toBeNull();
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it("routes an account with no draft and no history to /chat/new", async () => {
    mockAuthenticatedApiResponsesByEndpoint(
      makeApiResponse(makeApiUser()),
      makeApiResponse([makePolicy("policy-1", "POLICY-001")]),
    );

    const router = renderAt("/");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-id", email: "auth-user@example.com" },
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/chat/new");
    });
    expect(await screen.findByRole("textbox", { name: "Message" })).toBeTruthy();
    expect(mockGetConversation).not.toHaveBeenCalled();
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it("shows one unavailable state for missing, foreign, and malformed UUID routes", async () => {
    const userId = "supabase-user-a";
    const missingId = "00000000-0000-4000-8000-000000000111";
    const foreignId = "00000000-0000-4000-8000-000000000112";
    const ownedFallbackId = "00000000-0000-4000-8000-000000000113";
    seedConversation(
      userId,
      makeConversationDetail(ownedFallbackId, {
        messages: [
          {
            id: "00000000-0000-4000-8000-000000000114",
            role: "ASSISTANT",
            content: "An owned conversation must not be used as fallback",
            created_at: "2026-12-01T10:00:00",
          },
        ],
      }),
    );
    seedConversation(
      "supabase-user-b",
      makeConversationDetail(foreignId, {
        messages: [
          {
            id: "00000000-0000-4000-8000-000000000115",
            role: "ASSISTANT",
            content: "Private foreign transcript",
            created_at: "2026-12-01T10:00:00",
          },
        ],
      }),
    );
    mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser()),
      makeApiResponse([makePolicy("policy-1", "POLICY-001")]),
    ]);
    const router = renderAt(`/chat/${missingId}`);
    authListeners[0]?.("SIGNED_IN", {
      user: { id: userId, email: "user-a@example.com" },
    });

    expect(
      await screen.findByText("This conversation is unavailable."),
    ).toBeTruthy();
    expect(mockGetConversation).toHaveBeenCalledWith(
      missingId,
      expect.any(AbortSignal),
    );
    expect(screen.queryByText("An owned conversation must not be used as fallback"))
      .toBeNull();

    await act(async () => {
      await router.navigate(`/chat/${foreignId}`);
    });
    expect(
      await screen.findByText("This conversation is unavailable."),
    ).toBeTruthy();
    expect(screen.queryByText("Private foreign transcript")).toBeNull();

    await act(async () => {
      await router.navigate("/chat/not-a-uuid");
    });
    expect(
      await screen.findByText("This conversation is unavailable."),
    ).toBeTruthy();
    expect(mockGetConversation).toHaveBeenLastCalledWith(
      "not-a-uuid",
      expect.any(AbortSignal),
    );
    expect(
      mockGetConversation.mock.calls.map(([id]) => id),
    ).toEqual([missingId, foreignId, "not-a-uuid"]);
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it("reopens the selected history item and keeps prior history when starting a new chat", async () => {
    const userId = "supabase-user-history";
    seedConversation(
      userId,
      makeConversationDetail(conversationOne, {
        policyNumber: "POLICY-SAVED",
        messages: [
          {
            id: "00000000-0000-4000-8000-000000000201",
            role: "ASSISTANT",
            content: "Saved history answer",
            created_at: "2026-12-01T10:00:00",
          },
        ],
      }),
    );
    mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser()),
      makeApiResponse([makePolicy("policy-1", "POLICY-001")]),
    ]);
    const router = renderAt("/chat/new");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: userId, email: "history@example.com" },
    });

    const historyButton = await screen.findByRole("button", {
      name: /POLICY-SAVED.*2026-12-01T10:00:00/,
    });
    fireEvent.click(historyButton);

    expect(await screen.findByText("Saved history answer")).toBeTruthy();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/chat/${conversationOne}`);
    });

    fireEvent.click(screen.getByRole("button", { name: "New chat" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/chat/new");
    });
    expect(
      screen.getByRole("button", {
        name: /POLICY-SAVED.*2026-12-01T10:00:00/,
      }),
    ).toBeTruthy();
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it("sends a first turn once and displays the saved server transcript at its UUID route", async () => {
    mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser()),
      makeApiResponse([makePolicy("policy-1", "POLICY-001")]),
    ]);
    mockSendMessage.mockResolvedValueOnce({
      answer: "Server-loaded first-turn answer",
      conversation_id: conversationTwo,
    });
    const router = renderAt("/chat/new");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-id", email: "auth-user@example.com" },
    });

    await screen.findByText("Selected policy: POLICY-001");
    const message = screen.getByRole("textbox", { name: "Message" });
    expect(mockSendMessage).not.toHaveBeenCalled();
    fireEvent.change(message, { target: { value: "  First-turn question  " } });
    fireEvent.submit(screen.getByRole("form", { name: "Chat composer" }));

    expect(
      await screen.findByText("Server-loaded first-turn answer"),
    ).toBeTruthy();
    expect(screen.getByText("First-turn question")).toBeTruthy();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/chat/${conversationTwo}`);
    });
    expect(mockSendMessage).toHaveBeenCalledOnce();
    expect(mockSendMessage).toHaveBeenCalledWith({
      message: "First-turn question",
      policy_id: "policy-1",
    });
    expect(sendSignals[0]).toBeInstanceOf(AbortSignal);
    expect(mockGetConversation).toHaveBeenCalledWith(
      conversationTwo,
      expect.any(AbortSignal),
    );
    expect(
      useChatDraftStore.getState().getDraft("supabase-user-id", "new"),
    ).toBeUndefined();
  });

  it("sends follow-ups only to the route conversation and keeps policy binding", async () => {
    seedConversation(
      "supabase-user-id",
      makeConversationDetail(conversationOne, {
        policyId: "policy-1",
        policyNumber: "POLICY-001",
        messages: [
          {
            id: "00000000-0000-4000-8000-000000000301",
            role: "USER",
            content: "Prior question",
            created_at: "2026-12-01T10:00:00",
          },
          {
            id: "00000000-0000-4000-8000-000000000302",
            role: "ASSISTANT",
            content: "Prior answer",
            created_at: "2026-12-01T10:01:00",
          },
        ],
      }),
    );
    mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser()),
      makeApiResponse([
        makePolicy("policy-1", "POLICY-001"),
        makePolicy("policy-2", "POLICY-002"),
      ]),
    ]);
    mockSendMessage.mockResolvedValueOnce({
      answer: "Server-loaded follow-up answer",
      conversation_id: conversationOne,
    });
    renderAt(`/chat/${conversationOne}`);
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-id", email: "auth-user@example.com" },
    });

    expect(await screen.findByText("Prior answer")).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Policy" })).toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: "Message" }), {
      target: { value: "Follow-up question" },
    });
    fireEvent.submit(screen.getByRole("form", { name: "Chat composer" }));

    expect(await screen.findByText("Server-loaded follow-up answer"))
      .toBeTruthy();
    expect(mockSendMessage).toHaveBeenCalledOnce();
    expect(mockSendMessage).toHaveBeenCalledWith({
      message: "Follow-up question",
      conversation_id: conversationOne,
    });
    await waitFor(() => {
      expect(
        (screen.getByRole("textbox", {
          name: "Message",
        }) as HTMLTextAreaElement).value,
      ).toBe("");
    });
  });

  it("does not queue or post a chat turn while offline", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser()),
      makeApiResponse([makePolicy("policy-1", "POLICY-001")]),
    ]);
    renderAt("/chat/new");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-id", email: "auth-user@example.com" },
    });

    await screen.findByText("Selected policy: POLICY-001");
    fireEvent.change(screen.getByRole("textbox", { name: "Message" }), {
      target: { value: "Offline question" },
    });
    fireEvent.submit(screen.getByRole("form", { name: "Chat composer" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(mockSendMessage).not.toHaveBeenCalled();
    expect(queryClient.getMutationCache().getAll()).toHaveLength(0);
    expect(
      useChatDraftStore.getState().getDraft("supabase-user-id", "new"),
    ).toEqual({ text: "Offline question", policyId: "policy-1" });
  });

  it("disables internal navigation while a chat turn is in flight", async () => {
    seedConversation(
      "supabase-user-id",
      makeConversationDetail(conversationA, {
        policyNumber: "POLICY-HISTORY",
      }),
    );
    let resolveSend!: (response: {
      answer: string;
      conversation_id: string;
    }) => void;
    mockSendMessage.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSend = resolve;
      }),
    );
    mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser()),
      makeApiResponse([makePolicy("policy-1", "POLICY-001")]),
    ]);
    renderAt("/chat/new");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-id", email: "auth-user@example.com" },
    });

    await screen.findByText("Selected policy: POLICY-001");
    fireEvent.change(screen.getByRole("textbox", { name: "Message" }), {
      target: { value: "Question while loading" },
    });
    fireEvent.submit(screen.getByRole("form", { name: "Chat composer" }));
    expect(await screen.findByText("Thinking...")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "New chat" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (
        screen.getByRole("button", {
          name: /POLICY-HISTORY.*2026-12-01T10:00:00/,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(
      screen.queryByRole("link", { name: "auth-user@example.com" }),
    ).toBeNull();
    expect(screen.getByText("auth-user@example.com")).toBeTruthy();

    await act(async () => {
      resolveSend({
        answer: "Completed answer",
        conversation_id: conversationTwo,
      });
    });
    expect(await screen.findByText("Completed answer")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "auth-user@example.com" }),
    ).toBeTruthy();
  });

  it("ignores an old-account response after switching accounts during Send", async () => {
    let resolveSend!: (response: {
      answer: string;
      conversation_id: string;
    }) => void;
    mockSendMessage.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSend = resolve;
      }),
    );
    mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser("app-user-a", "user-a@example.com")),
      makeApiResponse([makePolicy("policy-a", "POLICY-A-001")]),
      makeApiResponse(makeApiUser("app-user-b", "user-b@example.com")),
      makeApiResponse([makePolicy("policy-b", "POLICY-B-001")]),
    ]);
    const router = renderAt("/chat/new");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-a", email: "auth-user-a@example.com" },
    });

    await screen.findByText("Selected policy: POLICY-A-001");
    fireEvent.change(screen.getByRole("textbox", { name: "Message" }), {
      target: { value: "Pending account A question" },
    });
    fireEvent.submit(screen.getByRole("form", { name: "Chat composer" }));
    expect(await screen.findByText("Thinking...")).toBeTruthy();
    const requestSignal = sendSignals[0];
    expect(requestSignal).toBeInstanceOf(AbortSignal);

    await act(async () => {
      authListeners[0]?.("SIGNED_IN", {
        user: { id: "supabase-user-b", email: "auth-user-b@example.com" },
      });
    });
    expect(
      await screen.findByText("Application account: user-b@example.com"),
    ).toBeTruthy();
    expect(requestSignal?.aborted).toBe(true);

    await act(async () => {
      resolveSend({
        answer: "Late account A answer",
        conversation_id: conversationA,
      });
    });

    expect(router.state.location.pathname).toBe("/chat/new");
    expect(screen.queryByText("Late account A answer")).toBeNull();
    expect(screen.queryByText("Pending account A question")).toBeNull();
    expect(mockGetConversation).not.toHaveBeenCalledWith(
      conversationA,
      expect.any(AbortSignal),
    );
  });
});
