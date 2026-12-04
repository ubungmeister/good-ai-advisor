import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const { auth } = vi.hoisted(() => ({
  auth: {
    getSession: vi.fn(),
  },
}));

vi.mock("../lib/supabase", () => ({
  supabase: { auth },
}));

import { getConversation, listConversations } from "./conversations";
import { ApiError } from "../lib/api-client";

const conversationId = "9a7f2542-b0ae-4a80-8517-308ad21532f1";

const summary = {
  conversation_id: conversationId,
  policy_id: null,
  policy_number: null,
  created_at: "2026-12-01T10:00:00",
  last_activity_at: "2026-12-01T10:01:00",
};

const detail = {
  ...summary,
  messages: [
    {
      id: "26854282-9949-49eb-a540-377933a3d204",
      role: "USER",
      content: "Where is my baggage covered?",
      created_at: "2026-12-01T10:01:00",
    },
  ],
};

function stubFetch(response: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("conversation API", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_API_URL", "https://api.example/");
    auth.getSession.mockReset();
    auth.getSession.mockResolvedValue({
      data: { session: { access_token: "conversation-test-token" } },
      error: null,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("lists summaries with an authenticated GET and forwards the abort signal", async () => {
    const controller = new AbortController();
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue([summary]),
    });

    await expect(listConversations(controller.signal)).resolves.toEqual([
      summary,
    ]);

    expect(auth.getSession).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.example/api/conversations");
    expect(init.method).toBe("GET");
    expect(init.signal).toBe(controller.signal);
    expect(init.body).toBeUndefined();
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer conversation-test-token",
    );
  });

  it("loads the exact conversation UUID with an authenticated GET", async () => {
    const controller = new AbortController();
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue(detail),
    });

    await expect(
      getConversation(conversationId, controller.signal),
    ).resolves.toEqual(detail);

    expect(auth.getSession).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      `https://api.example/api/conversations/${conversationId}`,
    );
    expect(init.method).toBe("GET");
    expect(init.signal).toBe(controller.signal);
    expect(init.body).toBeUndefined();
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer conversation-test-token",
    );
  });

  it("preserves a safe 404 error without exposing the response body", async () => {
    const fetchMock = stubFetch({
      ok: false,
      status: 404,
      json: vi.fn().mockResolvedValue({
        detail: "private conversation ownership detail",
      }),
    });

    const error = await getConversation(conversationId).catch(
      (reason: unknown) => reason,
    );

    expect(error).toBeInstanceOf(ApiError);
    if (!(error instanceof ApiError)) throw error;
    expect(error).toMatchObject({ kind: "http", status: 404 });
    expect(error.message).not.toContain("private conversation ownership detail");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps network failures to a safe API error without retrying", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValue(new Error("private network diagnostic"));
    vi.stubGlobal("fetch", fetchMock);

    const error = await listConversations().catch(
      (reason: unknown) => reason,
    );

    expect(error).toBeInstanceOf(ApiError);
    if (!(error instanceof ApiError)) throw error;
    expect(error).toMatchObject({ kind: "network" });
    expect(error.message).not.toContain("private network diagnostic");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
