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
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import type { Session } from "@supabase/supabase-js";
import type { ReactElement } from "react";
import { LoginPage } from "./LoginPage";
import { queryClient } from "../../lib/query-client";
import {
  getChatAccountGeneration,
} from "../../lib/chat-account-boundary";
import { useAuthStore, useChatDraftStore } from "../../store";

const { auth, authListeners } = vi.hoisted(() => {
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

  return { auth, authListeners };
});

vi.mock("../../lib/supabase", () => ({
  supabase: { auth },
}));

function makeSession(
  email: string,
  userId = "supabase-user-id",
): Session {
  return {
    access_token: "test-access-token",
    refresh_token: "test-refresh-token",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: 1_900_000_000,
    user: {
      id: userId,
      app_metadata: { provider: "email", providers: ["email"] },
      user_metadata: {},
      aud: "authenticated",
      created_at: "2026-11-30T00:00:00.000Z",
      email,
      is_anonymous: false,
      identities: [],
    },
  };
}

function emitAuthEvent(event: string, session: Session | null) {
  authListeners[0]?.(event, session);
}

function renderWithProviders(element: ReactElement) {
  const view = render(
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(MemoryRouter, null, element),
    ),
  );
  return { ...view, queryClient };
}

describe("Supabase auth architecture", () => {
  beforeEach(() => {
    useAuthStore.setState({ status: "checking", user: null });
    useChatDraftStore.setState({ drafts: {}, storageAvailable: true });
    queryClient.clear();
    auth.getSession.mockReset();
    auth.signInWithPassword.mockReset();
    auth.signOut.mockReset();
  });

  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    queryClient.clear();
  });

  it("restores an existing session from INITIAL_SESSION", async () => {
    const session = makeSession("traveler@example.com");
    renderWithProviders(createElement(LoginPage));

    emitAuthEvent("INITIAL_SESSION", session);

    expect(
      await screen.findByText("Signed in as traveler@example.com"),
    ).toBeTruthy();
    expect(useAuthStore.getState().status).toBe("authenticated");
  });

  it("shows the login form when INITIAL_SESSION has no user", async () => {
    renderWithProviders(createElement(LoginPage));

    emitAuthEvent("INITIAL_SESSION", null);

    expect(await screen.findByLabelText("Email")).toBeTruthy();
    expect(useAuthStore.getState().status).toBe("unauthenticated");
  });

  it("shows an email validation error before attempting sign-in", async () => {
    renderWithProviders(createElement(LoginPage));
    emitAuthEvent("INITIAL_SESSION", null);

    const emailInput = await screen.findByLabelText("Email");
    fireEvent.blur(emailInput);
    expect(await screen.findByText("Email is required")).toBeTruthy();

    fireEvent.blur(screen.getByLabelText("Password"));
    expect(await screen.findByText("Password is required")).toBeTruthy();
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("keeps the current user authenticated after TOKEN_REFRESHED", async () => {
    const session = makeSession("traveler@example.com");
    renderWithProviders(createElement(LoginPage));

    emitAuthEvent("INITIAL_SESSION", session);
    emitAuthEvent("TOKEN_REFRESHED", session);

    await waitFor(() => {
      expect(useAuthStore.getState().status).toBe("authenticated");
      expect(useAuthStore.getState().user?.email).toBe("traveler@example.com");
    });
  });

  it("uses Supabase sign-in and updates shared auth state", async () => {
    const session = makeSession("traveler@example.com");
    auth.signInWithPassword.mockImplementation(async () => {
      emitAuthEvent("SIGNED_IN", session);
      return { data: { user: session.user, session }, error: null };
    });

    const { queryClient } = renderWithProviders(createElement(LoginPage));
    emitAuthEvent("INITIAL_SESSION", null);
    fireEvent.change(await screen.findByLabelText("Email"), {
      target: { value: "  traveler@example.com  " },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "test-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(
      await screen.findByText("Signed in as traveler@example.com"),
    ).toBeTruthy();
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: "traveler@example.com",
      password: "test-password",
    });

    const loginMutation = queryClient.getMutationCache().getAll()[0];
    expect(loginMutation?.state.variables).toBeUndefined();
    expect(loginMutation?.state.data).toBeUndefined();
  });

  it("shows a safe error for invalid credentials", async () => {
    auth.signInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: new Error("Invalid login credentials"),
    });

    renderWithProviders(createElement(LoginPage));
    emitAuthEvent("INITIAL_SESSION", null);
    fireEvent.change(await screen.findByLabelText("Email"), {
      target: { value: "traveler@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "wrong-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toContain("Invalid login credentials");
    expect(screen.getByRole("button", { name: "Sign in" })).toBeTruthy();
    expect(
      (screen.getByLabelText("Password") as HTMLInputElement).value,
    ).toBe("");
  });

  it("shows a safe error for Supabase network failures", async () => {
    auth.signInWithPassword.mockRejectedValue(new Error("network details"));

    renderWithProviders(createElement(LoginPage));
    emitAuthEvent("INITIAL_SESSION", null);
    fireEvent.change(await screen.findByLabelText("Email"), {
      target: { value: "traveler@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "test-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toContain("network details");
    expect(screen.getByRole("button", { name: "Sign in" })).toBeTruthy();
  });

  it("returns to the login form after Supabase signs out", async () => {
    const session = makeSession("traveler@example.com");
    auth.signOut.mockImplementation(async () => {
      emitAuthEvent("SIGNED_OUT", null);
      return { error: null };
    });

    const { queryClient: providerClient } = renderWithProviders(
      createElement(LoginPage),
    );
    expect(providerClient).toBe(queryClient);
    emitAuthEvent("INITIAL_SESSION", session);
    useChatDraftStore.getState().setDraft(session.user.id, "new", {
      text: "Unsent question",
      policyId: "owned-policy",
    });
    queryClient.setQueryData(
      ["chat", "conversations", session.user.id],
      [{ conversation_id: "private-conversation" }],
    );
    queryClient.getMutationCache().build(queryClient, {
      mutationKey: ["chat", "send"],
      mutationFn: async () => undefined,
    });
    const generationBeforeLogout = getChatAccountGeneration();
    fireEvent.click(
      await screen.findByRole("button", { name: "Sign out" }),
    );

    expect(await screen.findByLabelText("Email")).toBeTruthy();
    expect(useAuthStore.getState().status).toBe("unauthenticated");
    expect(
      useChatDraftStore.getState().getDraft(session.user.id, "new"),
    ).toBeUndefined();
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    expect(queryClient.getMutationCache().getAll()).toHaveLength(0);
    expect(getChatAccountGeneration()).toBeGreaterThan(generationBeforeLogout);
  });

  it("preserves a same-account draft through temporary auth loss but clears it on account switch", async () => {
    const firstAccount = makeSession(
      "first@example.com",
      "supabase-user-first",
    );
    const secondAccount = makeSession(
      "second@example.com",
      "supabase-user-second",
    );
    emitAuthEvent("INITIAL_SESSION", firstAccount);
    useChatDraftStore.getState().setDraft(firstAccount.user.id, "new", {
      text: "First account draft",
    });
    useChatDraftStore.getState().setDraft(secondAccount.user.id, "new", {
      text: "Second account draft",
    });

    emitAuthEvent("SIGNED_OUT", null);
    expect(
      useChatDraftStore.getState().getDraft(firstAccount.user.id, "new"),
    ).toEqual({ text: "First account draft" });

    emitAuthEvent("SIGNED_IN", firstAccount);
    expect(
      useChatDraftStore.getState().getDraft(firstAccount.user.id, "new"),
    ).toEqual({ text: "First account draft" });

    queryClient.setQueryData(
      ["chat", "conversation", firstAccount.user.id, "conversation-id"],
      { messages: [] },
    );
    let querySignal: AbortSignal | undefined;
    const pendingQuery = queryClient.fetchQuery({
      queryKey: [
        "chat",
        "conversation",
        firstAccount.user.id,
        "pending-conversation",
      ],
      queryFn: ({ signal }) =>
        new Promise<never>((_resolve, reject) => {
          querySignal = signal;
          signal.addEventListener(
            "abort",
            () => reject(new DOMException("Request cancelled.", "AbortError")),
            { once: true },
          );
        }),
    });
    void pendingQuery.catch(() => undefined);
    await waitFor(() => expect(querySignal).toBeDefined());
    const generationBeforeSwitch = getChatAccountGeneration();
    emitAuthEvent("SIGNED_IN", secondAccount);

    expect(
      useChatDraftStore.getState().getDraft(firstAccount.user.id, "new"),
    ).toBeUndefined();
    expect(
      useChatDraftStore.getState().getDraft(secondAccount.user.id, "new"),
    ).toEqual({ text: "Second account draft" });
    expect(querySignal?.aborted).toBe(true);
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    expect(getChatAccountGeneration()).toBeGreaterThan(generationBeforeSwitch);
  });

  it("provides a link from the signed-out page back to chat", async () => {
    renderWithProviders(createElement(LoginPage));
    emitAuthEvent("INITIAL_SESSION", null);

    expect(
      await screen.findByRole("link", { name: "Back to chat" }),
    ).toBeTruthy();
  });

});
