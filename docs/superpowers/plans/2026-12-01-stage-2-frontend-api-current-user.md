# Stage 2 Frontend API and Current User Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the shared token-aware frontend API client and use only `GET /api/users/me` to confirm and display the current application user.

**Architecture:** `apiRequest` reads the current Supabase session for each request, adds the access token as a Bearer header, and turns configuration, session, network, and HTTP failures into a safe `ApiError`. A typed current-user API function and account-scoped React Query hook fetch `/api/users/me`; the chat page shows the returned application account without changing chat requests or gating chat.

**Tech Stack:** React, TypeScript, TanStack React Query, Supabase JS, Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-01-authenticated-api-chat-integration-design.md` — Stage 2 only.

## Global Constraints

- Read the Supabase session at request time; never read a token from application-owned storage or copy it to logs.
- Use `VITE_API_URL` for backend requests and the existing shared Supabase client.
- In Stage 2, the only backend endpoint added to the frontend flow is `GET /api/users/me`.
- Do not change `ui/src/api/chat.ts`, the `/chat` payload, chat loading/error behavior, or `sendMessage`.
- Do not call `/api/policies`, add policy selection, add a route guard, or add conversation history.
- Do not expose raw backend exception details or session credentials in UI errors.
- Keep server responses in React Query; do not mirror them into Zustand.
- Keep the chat route available while signed out and when `/api/users/me` fails.
- Commit Stage 2 only after its review pause; do not push.

## Review Focus

- A second API request reads the current session again rather than reusing a stale token — test two requests with different mocked session tokens.
- Missing Supabase configuration/session or a Supabase session-read error fails safely without calling `fetch` — client tests.
- HTTP errors, invalid JSON, network failures, and aborts become safe errors without exposing raw response/server details — client tests.
- Signed-out or session-checking UI does not call `/api/users/me`; the chat composer remains available — rendered app tests.
- A signed-in UI request calls only `/api/users/me`, sends the Bearer token, and displays the application user's response — integration-style app test.

---

### Task 1: Add the shared API client and current-user API function

**Files:**
- Create: `ui/src/lib/api-client.ts`
- Create: `ui/src/lib/api-client.test.ts`
- Create: `ui/src/api/users.ts`
- Modify: `ui/src/api/index.ts`

**Interfaces:**
- `ApiErrorKind`: `"configuration" | "session" | "unauthenticated" | "http" | "network" | "invalid-response"`.
- `ApiError extends Error`: exposes `kind: ApiErrorKind` and optional HTTP `status`; messages are generic and never include token or raw server details.
- `apiRequest<TResponse>(path: string, options?: RequestInit): Promise<TResponse>` reads the Supabase session at call time, adds `Authorization: Bearer <access_token>`, and sends the request to `VITE_API_URL + path`.
- `ApiUser`: the typed `/api/users/me` response (`id`, `email`, `status`, and the `person` fields returned by `UserResponse`).
- `getCurrentUser(signal?: AbortSignal): Promise<ApiUser>` calls only `/api/users/me` through `apiRequest`.

- [x] **Step 1: Write focused API-client tests**

Create `api-client.test.ts` to cover:

- the bearer header and `VITE_API_URL` are used for each request, with a different token observed on a subsequent request;
- missing Supabase client and missing session fail before `fetch`;
- `getSession()` errors do not leak Supabase error details;
- non-2xx, malformed JSON, network failures, and aborts produce safe error
  kinds/messages without exposing raw response or abort-reason details.

Use synthetic token strings only. Also add the signed-in success and safe-error
integration tests in `App.test.tsx` before implementation; these provide the
observable RED gate for the stage.

- [x] **Step 2: Run the app integration test and verify RED**

From `ui/`, run:

```bash
npm test -- src/app/App.test.tsx
```

Expected: the new UI assertions fail because the current chat page does not
call `/api/users/me` or display backend identity/error state. Vite resolves
dynamic imports during transformation, so the API-client unit file cannot be
executed until its module exists; keep those tests written first and run them
after implementation.

- [x] **Step 3: Implement the shared transport and current-user API**

Implement `ApiError` and `apiRequest` in `ui/src/lib/api-client.ts`. Read `supabase.auth.getSession()` for every call; reject absent configuration/session; preserve caller headers and `AbortSignal`; map HTTP/network/response parsing errors without copying raw bodies into messages.

Implement `ApiUser` and `getCurrentUser(signal?)` in `ui/src/api/users.ts`, then export it from the `api` barrel. Do not edit the existing chat API function.

- [x] **Step 4: Run API-client tests and verify GREEN**

From `ui/`, run:

```bash
npm test -- src/lib/api-client.test.ts
```

Expected: all transport tests pass, including the fresh-session-per-request check.

### Task 2: Query and display the application user

**Files:**
- Create: `ui/src/hooks/auth/use-current-user.ts`
- Modify: `ui/src/hooks/auth/index.ts`
- Modify: `ui/src/pages/chat/ChatPage.tsx`
- Modify: `ui/src/app/App.test.tsx`
- Modify: `docs/knowledge/frontend-architecture.md`
- Modify: `docs/knowledge/frontend-patterns.md`
- Modify: `docs/knowledge/decisions.md`
- Modify: `docs/knowledge/lessons.md`

**Interfaces:**
- `useCurrentUser()` returns a React Query result for `ApiUser`, keyed by the Supabase user ID and enabled only when the shared auth store is authenticated with a user ID.
- The chat page displays the backend application's user email on success and a concise, retryable error on failure. It does not guard or disable chat.

- [x] **Step 1: Write the failing signed-in current-user UI test**

Extend `App.test.tsx` with a signed-in Supabase session and a stubbed successful `/api/users/me` response. Assert the backend user email is displayed, the request is a GET to `/api/users/me` with the Bearer header, and neither `/api/policies` nor `/chat` is called by the identity check.

- [x] **Step 2: Run the focused UI test and verify RED**

From `ui/`, run:

```bash
npm test -- src/app/App.test.tsx
```

Expected: the new application-user display assertion fails because the chat page currently displays only the Supabase auth-store user.

- [x] **Step 3: Implement the account-scoped current-user query**

Add `useCurrentUser()` using `useQuery`, `getCurrentUser`, `AbortSignal`, and a query key containing the Supabase user ID. Set `retry: false`; enable the query only for an authenticated account.

- [x] **Step 4: Display success and safe error states**

Update `ChatPage.tsx` to show the backend application's user email after `/api/users/me` succeeds, a loading status while it is being checked, and concise auth/API error text with a retry action. Leave the existing chat form, `sendMessage` call, and route behavior unchanged.

- [x] **Step 5: Run the focused app test and verify GREEN**

From `ui/`, run:

```bash
npm test -- src/app/App.test.tsx
```

Expected: the signed-in test confirms the backend user and the existing chat submission test still passes unchanged.

- [x] **Step 6: Update frontend knowledge**

Update the architecture, patterns, D-003, and L-001 documentation to record that the shared API client and `/api/users/me` flow are implemented, while chat still does not use the client and remains a later checkpoint.

- [x] **Step 7: Run Stage 2 verification**

From `ui/`, run:

```bash
npm test
npm run lint
npm run build
```

Expected: all UI tests, lint, and build pass. No real access token is logged or copied; live verification requires the user's fresh browser session after the exposed session is revoked.

- [x] **Step 8: Stage 2 handoff**

Show the Stage 2 diff and test results, then pause for explicit user review before Stage 3. Commit only after the user approves the Stage 2 handoff; do not push.
