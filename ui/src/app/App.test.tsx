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
  });

  it("keeps the chat available to signed-out users at the root route", async () => {
    renderAt("/");
    emitInitialSignedOutEvent();

    expect(
      await screen.findByPlaceholderText("Ask about your insurance..."),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign in" })).toBeTruthy();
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
