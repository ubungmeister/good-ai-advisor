# Stage 4 Policy-Bound Chat Flow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable one authenticated policy-bound chat in which the first turn sends the selected `policy_id`, follow-ups send only the returned `conversation_id`, and answers and safe errors appear in the existing chat page.

**Architecture:** Change the existing `sendMessage` API function to use the shared bearer API client and a discriminated request union that permits exactly one identifier. Keep conversation/message state in `ChatPage`; enable sending only for a verified user with an owned, selected policy, and lock the policy after the first successful turn. Do not add a chat mutation hook, automatic retries, history, or backend changes.

**Tech Stack:** React, TypeScript, Vitest, Testing Library, existing `apiRequest` transport.

**Spec:** `docs/superpowers/specs/2026-12-01-authenticated-api-chat-integration-design.md` — Stage 4 only.

## Global Constraints

- Keep the existing `POST /chat` path and response shape.
- Read the current Supabase session per request through `ui/src/lib/api-client.ts`; do not log or persist bearer tokens.
- A new conversation sends `{ message, policy_id }` only; a follow-up sends `{ message, conversation_id }` only.
- Send only a selected policy ID returned by `/api/policies`; never send a client-chosen `user_id` or an invented `policy_id`.
- Enable the composer only after the backend user is verified, policies are loaded, and one policy is selected.
- Keep each successful conversation bound to its original policy. Disable policy changes until the user starts a new conversation.
- Persist the first-turn policy ID after a successful response so a policy-list refresh cannot lose the active conversation's selection.
- Show answers and safe, useful errors; never render raw backend exception details.
- Do not automatically retry chat requests. After an ambiguous failure, leave manual sending available but warn that the message may have been saved; a repeated first turn may create a second conversation, while a repeated follow-up may duplicate a message in the same conversation.
- Do not add a route guard, conversation history/reopening, schema changes, deployment changes, or changes to backend ownership enforcement.
- Use synthetic sessions in tests. Do not use or log a real Supabase token or make a live chat request; that belongs to Stage 5.
- Show the Stage 4 diff and verification, then pause for user approval; do not commit until approved and do not push.

## Review Focus

- A new turn contains exactly `message` and `policy_id`; a follow-up contains exactly `message` and `conversation_id`, with a fresh bearer token — API transport and page tests.
- No request can be sent while signed out, identity/policy loading or error, no policy, or multiple policies without an explicit choice — app integration tests.
- After a successful first response, the selected policy cannot change within that conversation; “New conversation” permits a new first-turn selection — app test.
- If a one-policy list refreshes to multiple policies during a conversation, the original policy remains selected and follow-ups stay enabled — app test.
- Ambiguous first-turn and follow-up 503/network failures do not auto-retry, surface safe text plus the appropriate partial-persistence warning, and leave manual sending available — app tests.
- Switching Supabase accounts clears the prior transcript/conversation ID and an old in-flight response cannot repopulate the new account's page — app integration tests.
- Backend ownership and immutable-policy checks remain enforced — rerun the existing `test_identity_access.py` coverage.

---

### Task 1: Make the chat API bearer-authenticated and type-safe

**Files:**
- Modify: `ui/src/api/chat.ts`
- Create: `ui/src/api/chat.test.ts`

**Interfaces:**
- `ChatRequest` is a discriminated union:
  - `{ message: string; policy_id: string; conversation_id?: never }`
  - `{ message: string; conversation_id: string; policy_id?: never }`
- `ChatResponse` remains `{ answer: string; conversation_id: string }`.
- `sendMessage(request: ChatRequest): Promise<ChatResponse>` posts to `/chat` through `apiRequest`.

- [x] **Step 1: Write API transport tests**

Create `chat.test.ts` using a synthetic Supabase session and the real shared API client. Cover:

- first-turn `POST /chat` serializes exactly `{ message, policy_id }`;
- follow-up `POST /chat` serializes exactly `{ message, conversation_id }`;
- both requests use `Authorization: Bearer <synthetic-token>` and return the API response.

- [x] **Step 2: Run the focused API tests and verify RED**

From `ui/`, run:

```bash
npm test -- src/api/chat.test.ts
```

Expected: the tests fail because the current function uses raw `fetch`, does not attach the bearer token, and accepts only the old message/conversation arguments.

- [x] **Step 3: Implement the request union and shared transport**

Replace the old positional `sendMessage(message, conversationId)` interface with `sendMessage(request: ChatRequest)`. Use `apiRequest<ChatResponse>("/chat", { method: "POST", body: JSON.stringify(request) })`; do not add retries or parse/render arbitrary server details.

- [x] **Step 4: Run API tests and verify GREEN**

From `ui/`, run:

```bash
npm test -- src/api/chat.test.ts
```

Expected: both request shapes, bearer authorization, and response parsing pass.

### Task 2: Enable the policy-bound chat page flow

**Files:**
- Modify: `ui/src/pages/chat/ChatPage.tsx`
- Modify: `ui/src/app/App.test.tsx`

**Interfaces:**
- `ChatPage` consumes `useCurrentUser()` and `usePolicies()` as in Stage 3.
- It calls `sendMessage(request: ChatRequest)` with exactly one identifier.
- `canSendMessage` requires authenticated status, successful backend identity, a successful policy query, a selected policy, and no active send.

- [x] **Step 1: Write the failing chat-flow integration tests**

Update and extend `App.test.tsx` to cover:

- a sole policy enables the composer; first send calls `sendMessage({ message, policy_id })`, displays the answer, and records the returned conversation ID;
- a follow-up calls `sendMessage({ message, conversation_id })` with no `policy_id` and displays the follow-up answer;
- when the policy list expands from one policy to multiple after a first-turn success, the original policy remains selected and a follow-up still sends;
- with multiple policies, send stays disabled until an explicit choice; after the first response the policy selector is disabled; “New conversation” resets conversation state and lets the user choose a different policy for its first turn;
- first-turn and follow-up 503/network errors show safe text and warnings describing the corresponding duplicate risk; the composer remains available, but `sendMessage` is not called again until the user explicitly submits another message;
- a pending `/api/users/me` request prevents both the policy request and chat sending; a policy API error also keeps chat disabled;
- signed-out, identity-error, loading, empty-policy, and policy-error states remain unable to send;
- after a successful turn, switching accounts clears the old transcript and conversation ID; a pending old-account response is ignored after the switch.

- [x] **Step 2: Run the focused app tests and verify RED**

From `ui/`, run:

```bash
npm test -- src/app/App.test.tsx
```

Expected: the new request-object assertions fail because `ChatPage` still passes positional arguments and keeps chat disabled.

- [x] **Step 3: Implement first-turn/follow-up state transitions**

Remove the Stage 3 `POLICY_BOUND_CHAT_ENABLED` gate. Derive send availability from auth, current-user success, policy-query success, selection, and loading state. Build the first-turn request with `policy_id`; build follow-ups with `conversation_id`. After a successful first turn, store that request's policy ID in the account-scoped selection state and set the conversation ID; disable policy changes while sending or while a conversation ID exists. Scope page-local transcript/conversation state to the authenticated user so an account switch remounts a clean chat page and late responses from the old page cannot appear under the new account. Keep “New conversation” resetting the local conversation and message state.

- [x] **Step 4: Map safe chat errors and preserve manual-send behavior**

Map 401, 404, 503, and network/invalid-response failures to concise safe messages. For any ambiguous failure that may have reached the server, append the approved persistence warning: a first-turn retry may create a second conversation, while a follow-up retry may duplicate a message in the current conversation. Keep the composer available after failure; do not replay requests automatically or expose raw exception text.

- [x] **Step 5: Run focused app tests and verify GREEN**

From `ui/`, run:

```bash
npm test -- src/app/App.test.tsx
```

Expected: first/follow-up request shapes, answer rendering, policy lock/reset, safe errors, and all Stage 3 gating states pass.

### Task 3: Record Stage 4 and verify the full flow

**Files:**
- Modify: `docs/knowledge/frontend-architecture.md`
- Modify: `docs/knowledge/frontend-patterns.md`
- Modify: `docs/knowledge/decisions.md`

- [x] **Step 1: Update frontend architecture and patterns**

Document that chat now uses the shared bearer client, the mutually exclusive request shapes, the selected-policy binding, and the no-automatic-retry/manual-warning behavior.

- [x] **Step 2: Record the Stage 4 decision and verification status**

Update D-003 and add a scoped decision for the request union and policy-bound chat behavior. Keep deployed acceptance explicitly pending Stage 5.

- [x] **Step 3: Run Stage 4 verification**

From `ui/`, run:

```bash
npm test
npm run lint
npm run build
```

From `server/`, run:

```bash
.\.venv\Scripts\python.exe -m pytest tests/services/test_identity_access.py
```

From the repository root, run:

```bash
git diff --check
```

Expected: all UI and targeted backend tests pass, lint/build pass, and the whitespace check reports no errors. The existing Vite chunk-size warning may remain.

- [ ] **Step 4: Stage 4 handoff**

Show the Stage 4 diff and verification results, then pause for explicit user review before Stage 5. Do not commit until the user approves this stage; do not push.
