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

import { sendMessage } from "./chat";

describe("sendMessage", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_API_URL", "https://api.example");
    auth.getSession.mockReset();
    auth.getSession.mockResolvedValue({
      data: { session: { access_token: "stage-4-test-token" } },
      error: null,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("posts a first turn with only the selected policy ID", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue({
        answer: "Your policy covers trip delays.",
        conversation_id: "conversation-1",
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      sendMessage({
        message: "What is covered for trip delays?",
        policy_id: "policy-1",
      }),
    ).resolves.toEqual({
      answer: "Your policy covers trip delays.",
      conversation_id: "conversation-1",
    });

    expect(auth.getSession).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.example/chat");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer stage-4-test-token",
    );
    expect(JSON.parse(String(init.body))).toEqual({
      message: "What is covered for trip delays?",
      policy_id: "policy-1",
    });
  });

  it("posts a follow-up with only the existing conversation ID", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue({
        answer: "The waiting period is 12 hours.",
        conversation_id: "conversation-1",
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      sendMessage({
        message: "How long is the waiting period?",
        conversation_id: "conversation-1",
      }),
    ).resolves.toEqual({
      answer: "The waiting period is 12 hours.",
      conversation_id: "conversation-1",
    });

    expect(auth.getSession).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.example/chat");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer stage-4-test-token",
    );
    expect(JSON.parse(String(init.body))).toEqual({
      message: "How long is the waiting period?",
      conversation_id: "conversation-1",
    });
  });

  it("forwards an abort signal without changing the chat request body", async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue({
        answer: "Your policy covers baggage loss.",
        conversation_id: "conversation-1",
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await sendMessage(
      { message: "What happens if my bag is lost?", policy_id: "policy-1" },
      controller.signal,
    );

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.example/chat");
    expect(init.method).toBe("POST");
    expect(init.signal).toBe(controller.signal);
    expect(JSON.parse(String(init.body))).toEqual({
      message: "What happens if my bag is lost?",
      policy_id: "policy-1",
    });
  });
});
