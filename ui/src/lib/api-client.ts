import { supabase } from "./supabase";

export type ApiErrorKind =
  | "configuration"
  | "session"
  | "unauthenticated"
  | "http"
  | "network"
  | "invalid-response";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status?: number;

  constructor(
    kind: ApiErrorKind,
    status?: number,
  ) {
    super(messageFor(kind, status));
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
  }
}

function messageFor(kind: ApiErrorKind, status?: number): string {
  switch (kind) {
    case "configuration":
      return "The application API is not configured.";
    case "session":
      return "The current sign-in session could not be read.";
    case "unauthenticated":
      return "A signed-in session is required.";
    case "http":
      return `The application API returned status ${status ?? "unknown"}.`;
    case "network":
      return "The application API could not be reached.";
    case "invalid-response":
      return "The application API returned an invalid response.";
  }
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    error.name === "AbortError"
  );
}

function makeAbortError(): Error {
  const error = new Error("The API request was aborted.");
  error.name = "AbortError";
  return error;
}

/**
 * Sends one backend request with a fresh Supabase access token. The token is
 * read from Supabase at request time, attached only to this fetch, and never
 * returned, cached, or included in errors.
 */
export async function apiRequest<TResponse>(
  path: string,
  options: RequestInit = {},
): Promise<TResponse> {
  if (!supabase) {
    throw new ApiError("configuration");
  }

  let session;
  try {
    const {
      data: { session: currentSession },
      error,
    } = await supabase.auth.getSession();
    if (error) {
      throw new ApiError("session");
    }
    session = currentSession;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError("session");
  }

  if (!session?.access_token) {
    throw new ApiError("unauthenticated", 401);
  }

  const apiUrl = import.meta.env.VITE_API_URL?.replace(/\/+$/, "");
  if (!apiUrl) {
    throw new ApiError("configuration");
  }

  const requestHeaders = new Headers(options.headers);
  requestHeaders.set("Authorization", `Bearer ${session.access_token}`);
  requestHeaders.set("Accept", "application/json");
  if (options.body && !requestHeaders.has("Content-Type")) {
    requestHeaders.set("Content-Type", "application/json");
  }

  const requestPath = path.startsWith("/") ? path : `/${path}`;
  let response: Response;
  try {
    response = await fetch(`${apiUrl}${requestPath}`, {
      ...options,
      headers: requestHeaders,
    });
  } catch (error) {
    if (isAbortError(error)) {
      throw makeAbortError();
    }
    throw new ApiError("network");
  }

  if (!response.ok) {
    throw new ApiError("http", response.status);
  }

  try {
    return (await response.json()) as TResponse;
  } catch (error) {
    if (isAbortError(error)) {
      throw makeAbortError();
    }
    throw new ApiError("invalid-response", response.status);
  }
}
