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
} from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { queryClient } from "../lib/query-client";
import { ApiError } from "../lib/api-client";
import { useAuthStore } from "../store";
import { Providers } from "./providers";
import { appRoutes } from "./router";
import { sendMessage } from "../api";

const { auth, authListeners, mockSendMessage } = vi.hoisted(() => {
  const authListeners: Array<(event: string, session: unknown) => void> = [];
  const auth = {
    getSession: vi.fn(),
    signInWithPassword: vi.fn(),
    signOut: vi.fn(),
    onAuthStateChange: vi.fn(
      (listener: (event: string, session: unknown) => void) => {
        authListeners.push(listener);
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    ),
  };
  const mockSendMessage = vi.fn();

  return { auth, authListeners, mockSendMessage };
});

vi.mock("../lib/supabase", () => ({
  supabase: { auth },
}));

vi.mock("../api/chat", () => ({
  sendMessage: mockSendMessage,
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

describe("app routes", () => {
  beforeEach(() => {
    useAuthStore.setState({ status: "checking", user: null });
    auth.getSession.mockReset();
    auth.signInWithPassword.mockReset();
    auth.signOut.mockReset();
    mockSendMessage.mockReset();
  });

  afterEach(() => {
    cleanup();
    queryClient.clear();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("keeps the chat route available but disables sending for signed-out users", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    renderAt("/");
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
    const input = await screen.findByPlaceholderText(
      "Ask about your insurance...",
    ) as HTMLInputElement;
    expect(input.disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled)
      .toBe(true);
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

    renderAt("/");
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

    renderAt("/");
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
        conversation_id: "conversation-1",
      })
      .mockResolvedValueOnce({
        answer: "The waiting period is 12 hours.",
        conversation_id: "conversation-1",
      });

    renderAt("/");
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

    fireEvent.change(input, {
      target: { value: "How long is the waiting period?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(
      await screen.findByText("The waiting period is 12 hours."),
    ).toBeTruthy();
    expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
      message: "How long is the waiting period?",
      conversation_id: "conversation-1",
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
        conversation_id: "conversation-a",
      })
      .mockResolvedValueOnce({
        answer: "Follow-up answer.",
        conversation_id: "conversation-a",
      });

    renderAt("/");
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
    const policySelect = await screen.findByLabelText("Policy") as HTMLSelectElement;
    expect(policySelect.value).toBe("policy-a");
    expect(policySelect.disabled).toBe(true);
    expect(input.disabled).toBe(false);

    fireEvent.change(input, { target: { value: "Follow-up question" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("Follow-up answer.")).toBeTruthy();
    expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
      message: "Follow-up question",
      conversation_id: "conversation-a",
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
        conversation_id: "conversation-two",
      })
      .mockResolvedValueOnce({
        answer: "Answer for policy one.",
        conversation_id: "conversation-one",
      });

    renderAt("/");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-id", email: "auth-user@example.com" },
    });

    const policySelect = await screen.findByLabelText(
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

    expect((screen.getByLabelText("Policy") as HTMLSelectElement).disabled)
      .toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "New conversation" }));

    const policySelectForNewConversation = screen.getByLabelText(
      "Policy",
    ) as HTMLSelectElement;
    expect(policySelectForNewConversation.disabled).toBe(false);
    fireEvent.change(policySelectForNewConversation, {
      target: { value: "policy-1" },
    });
    expect(policySelectForNewConversation.value).toBe("policy-1");

    fireEvent.change(input, {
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

    renderAt("/");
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
        conversation_id: "conversation-2",
      });

    renderAt("/");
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
        conversation_id: "conversation-1",
      })
      .mockRejectedValueOnce(failure);

    renderAt("/");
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

    fireEvent.change(input, { target: { value: "Follow-up question" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(expectedMessage);
    expect(mockSendMessage).toHaveBeenCalledTimes(2);
    expect(mockSendMessage).toHaveBeenNthCalledWith(2, {
      message: "Follow-up question",
      conversation_id: "conversation-1",
    });
    expect(input.disabled).toBe(false);
  });

  it("explains an empty policy list and keeps chat disabled", async () => {
    mockAuthenticatedApiResponses([
      makeApiResponse(makeApiUser()),
      makeApiResponse([]),
    ]);

    renderAt("/");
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

    renderAt("/");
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

    renderAt("/");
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

    renderAt("/");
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

    renderAt("/");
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

    renderAt("/");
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

    renderAt("/");
    authListeners[0]?.("SIGNED_IN", {
      user: { id: "supabase-user-a", email: "auth-user-a@example.com" },
    });

    const policySelectA = await screen.findByLabelText(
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
        conversation_id: "conversation-a",
      })
      .mockResolvedValueOnce({
        answer: "Account B answer",
        conversation_id: "conversation-b",
      });

    renderAt("/");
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
    expect(
      await screen.findByText("Selected policy: POLICY-B-001"),
    ).toBeTruthy();
    expect(screen.queryByText("Account A question")).toBeNull();
    expect(screen.queryByText("Account A answer")).toBeNull();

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

    renderAt("/");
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
        conversation_id: "conversation-a",
      });
      await pendingChat;
    });

    expect(screen.queryByText("Late account A answer")).toBeNull();
    expect(screen.queryByText("Pending account A question")).toBeNull();
  });

  it("navigates from chat to the login route", async () => {
    const router = renderAt("/");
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
    expect(router.state.location.pathname).toBe("/");
  });

  it("renders a not-found page for an unknown route", () => {
    renderAt("/missing");

    expect(screen.getByRole("heading", { name: "Page not found" })).toBeTruthy();
  });

  it("keeps chat sending disabled for signed-out users", async () => {
    renderAt("/");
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
});
