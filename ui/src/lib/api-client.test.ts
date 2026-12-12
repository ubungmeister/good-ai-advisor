import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

type TestSession = {
  access_token: string;
};

function sessionResult(session: TestSession | null) {
  return { data: { session }, error: null };
}

async function loadApiClient(supabase: unknown) {
  vi.resetModules();
  vi.doMock("./supabase", () => ({ supabase }));
  return import("./api-client");
}

function stubFetch(response: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("shared API client", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_API_URL", "https://api.example");
  });

  afterEach(() => {
    vi.doUnmock("./supabase");
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("reads a fresh session for every request and attaches its bearer token", async () => {
    vi.stubEnv("VITE_API_URL", "https://api.example/");
    const auth = {
      getSession: vi
        .fn()
        .mockResolvedValueOnce(sessionResult({ access_token: "test-token-one" }))
        .mockResolvedValueOnce(sessionResult({ access_token: "test-token-two" })),
    };
    const fetchMock = stubFetch({
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue({ id: "app-user" }),
    });
    const { apiRequest } = await loadApiClient({ auth });

    await apiRequest("/api/users/me");
    await apiRequest("/api/users/me");

    expect(auth.getSession).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [index, expectedToken] of [
      [0, "test-token-one"],
      [1, "test-token-two"],
    ] as const) {
      const [url, init] = fetchMock.mock.calls[index] as [
        string,
        RequestInit,
      ];
      expect(url).toBe("https://api.example/api/users/me");
      expect(new Headers(init.headers).get("Authorization")).toBe(
        `Bearer ${expectedToken}`,
      );
    }
  });

  it("does not fetch when the Supabase client is not configured", async () => {
    const fetchMock = stubFetch(undefined);
    const { apiRequest, ApiError } = await loadApiClient(null);

    const error = await apiRequest("/api/users/me").catch((reason) => reason);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ kind: "configuration" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not fetch when the API base URL is missing", async () => {
    vi.stubEnv("VITE_API_URL", "");
    const auth = {
      getSession: vi
        .fn()
        .mockResolvedValue(sessionResult({ access_token: "test-token" })),
    };
    const fetchMock = stubFetch(undefined);
    const { apiRequest, ApiError } = await loadApiClient({ auth });

    const error = await apiRequest("/api/users/me").catch((reason) => reason);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ kind: "configuration" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not fetch when there is no current session", async () => {
    const auth = { getSession: vi.fn().mockResolvedValue(sessionResult(null)) };
    const fetchMock = stubFetch(undefined);
    const { apiRequest, ApiError } = await loadApiClient({ auth });

    const error = await apiRequest("/api/users/me").catch((reason) => reason);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ kind: "unauthenticated", status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps Supabase session errors without exposing their details", async () => {
    const auth = {
      getSession: vi.fn().mockResolvedValue({
        data: { session: null },
        error: new Error("sensitive session detail"),
      }),
    };
    const fetchMock = stubFetch(undefined);
    const { apiRequest, ApiError } = await loadApiClient({ auth });

    const error = await apiRequest("/api/users/me").catch((reason) => reason);

    expect(error).toBeInstanceOf(ApiError);
    if (!(error instanceof ApiError)) throw error;
    expect(error).toMatchObject({ kind: "session" });
    expect(error.message).not.toContain("sensitive session detail");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("preserves safe HTTP status without exposing the server response body", async () => {
    const auth = {
      getSession: vi
        .fn()
        .mockResolvedValue(sessionResult({ access_token: "test-token" })),
    };
    const fetchMock = stubFetch({
      ok: false,
      status: 401,
      json: vi.fn().mockResolvedValue({ detail: "private backend detail" }),
    });
    const { apiRequest, ApiError } = await loadApiClient({ auth });

    const error = await apiRequest("/api/users/me").catch((reason) => reason);

    expect(error).toBeInstanceOf(ApiError);
    if (!(error instanceof ApiError)) throw error;
    expect(error).toMatchObject({ kind: "http", status: 401 });
    expect(error.message).not.toContain("private backend detail");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps network and malformed JSON failures to safe API errors", async () => {
    const auth = {
      getSession: vi
        .fn()
        .mockResolvedValue(sessionResult({ access_token: "test-token" })),
    };
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("private network detail"))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: vi.fn().mockRejectedValue(new Error("invalid JSON")),
      });
    vi.stubGlobal("fetch", fetchMock);
    const { apiRequest, ApiError } = await loadApiClient({ auth });

    const networkError = await apiRequest("/api/users/me").catch(
      (reason) => reason,
    );
    expect(networkError).toBeInstanceOf(ApiError);
    if (!(networkError instanceof ApiError)) throw networkError;
    expect(networkError).toMatchObject({ kind: "network" });
    expect(networkError.message).not.toContain("private network detail");

    const responseError = await apiRequest("/api/users/me").catch(
      (reason) => reason,
    );
    expect(responseError).toBeInstanceOf(ApiError);
    expect(responseError).toMatchObject({
      kind: "invalid-response",
      status: 200,
    });
  });

  it("normalizes fetch abort reasons without exposing them", async () => {
    const auth = {
      getSession: vi
        .fn()
        .mockResolvedValue(sessionResult({ access_token: "test-token" })),
    };
    const abortReason = new Error("private fetch abort reason");
    abortReason.name = "AbortError";
    const fetchMock = vi.fn().mockRejectedValue(abortReason);
    vi.stubGlobal("fetch", fetchMock);
    const { apiRequest } = await loadApiClient({ auth });

    const error = await apiRequest("/api/users/me").catch((reason) => reason);

    expect(error).toMatchObject({
      name: "AbortError",
      message: "The API request was aborted.",
    });
    if (!(error instanceof Error)) throw error;
    expect(error.message).not.toContain("private fetch abort reason");
  });

  it("normalizes response JSON abort reasons consistently", async () => {
    const auth = {
      getSession: vi
        .fn()
        .mockResolvedValue(sessionResult({ access_token: "test-token" })),
    };
    const abortReason = new Error("private JSON abort reason");
    abortReason.name = "AbortError";
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockRejectedValue(abortReason),
    });
    vi.stubGlobal("fetch", fetchMock);
    const { apiRequest } = await loadApiClient({ auth });

    const error = await apiRequest("/api/users/me").catch((reason) => reason);

    expect(error).toMatchObject({
      name: "AbortError",
      message: "The API request was aborted.",
    });
    if (!(error instanceof Error)) throw error;
    expect(error.message).not.toContain("private JSON abort reason");
  });
});
