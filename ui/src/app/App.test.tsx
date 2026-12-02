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
} from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { queryClient } from "../lib/query-client";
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

  it("keeps the chat available to signed-out users at the root route", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    renderAt("/");
    emitInitialSignedOutEvent();

    expect(
      await screen.findByPlaceholderText("Ask about your insurance..."),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign in" })).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not call the backend while the Supabase session is checking", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    renderAt("/");

    expect(await screen.findByText("Checking sign-in...")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(
      await screen.findByPlaceholderText("Ask about your insurance..."),
    ).toBeTruthy();
  });

  it("confirms the application user without changing chat requests", async () => {
    vi.stubEnv("VITE_API_URL", "https://api.example");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        id: "app-user-id",
        email: "app-user@example.com",
        status: "ACTIVE",
        person: {
          first_name: "Test",
          last_name: "User",
          date_of_birth: null,
          phone: null,
        },
      }),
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

    expect(
      await screen.findByText("Application account: app-user@example.com"),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.example/api/users/me");
    expect(init.method ?? "GET").toBe("GET");
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer test-access-token",
    );
    expect(mockSendMessage).not.toHaveBeenCalled();
    expect(await screen.findByPlaceholderText("Ask about your insurance..."))
      .toBeTruthy();
  });

  it("shows a safe API identity error while leaving chat available", async () => {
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
    expect(
      await screen.findByPlaceholderText("Ask about your insurance..."),
    ).toBeTruthy();
    expect(mockSendMessage).not.toHaveBeenCalled();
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

  it("preserves chat submission behavior after the page is extracted", async () => {
    mockSendMessage.mockResolvedValue({
      conversation_id: "conversation-1",
      answer: "Assistant response",
    });

    renderAt("/");
    emitInitialSignedOutEvent();

    fireEvent.change(
      await screen.findByPlaceholderText("Ask about your insurance..."),
      { target: { value: "  coverage details  " } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText("Assistant response")).toBeTruthy();
    expect(sendMessage).toHaveBeenCalledWith("coverage details", null);
  });
});
