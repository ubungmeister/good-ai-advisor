# Chat Draft and History Continuity Implementation Plan

**Status:** Draft for user review; no application code has been changed.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve same-tab unsent chat drafts and let users reopen sent conversations from backend history.

**Architecture:** RHF owns the active composer; a small Zustand draft slice persists only unsent text and new-chat policy choice in account/slot-scoped `sessionStorage`. Authenticated conversation-history/detail reads populate account-scoped React Query caches, and the URL owns the saved conversation UUID. The backend database remains authoritative for sent messages.

**Tech Stack:** React 19, TypeScript, React Router 7, React Hook Form, Zustand, TanStack Query, FastAPI, Pydantic, SQLAlchemy, PostgreSQL, Alembic.

**Spec:** `docs/superpowers/specs/2026-12-02-chat-draft-history-design.md`

## Global Constraints

- Follow D-004: implement one reviewable task at a time, show its diff and
  verification results, and pause for explicit user approval before the next
  task. Do not commit until approved.
- Keep the target `/chat` wire format: first turn sends only `policy_id`; follow-up sends only `conversation_id`; both are UUIDs.
- Reject both identifiers server-side. Outside development, require one.
  Preserve the current server-configured development policy fallback when
  neither is supplied; if it is missing or malformed, fail closed.
- Conversation reads derive ownership from `get_current_user`; never accept a client-supplied `user_id`.
- Use `sessionStorage` for unsent draft text and selected policy only; never store auth/session tokens or sent transcripts there.
- Keep history/detail data in React Query with account- and conversation-scoped keys.
- No automatic retry or pending-send replay. Preserve the current ambiguous-failure warning; request idempotency is a separate design.
- Do not add registration, policy creation, route guards, LLM/RAG changes, or a full visual redesign.
- Do not delete the Stage 5 partial conversation. It is an existing user-only record and should be rendered as stored if returned by history.
- Verify the SPA serves `index.html` for `/chat/*` on the deployed host before relying on direct route refresh.

## Review Focus

- A restored draft must not POST or create a conversation until the user explicitly submits.
- A foreign or missing UUID must show unavailable and must never fall back to another conversation.
- Logout/account changes must not expose old draft or cached transcript data under another account.
- A 503 or lost response can leave a user message in the database; no mount/navigation path may automatically resend it.
- An offline click must not queue a POST for automatic delivery after reconnect.
- The route ID, query key ID, and backend-owned conversation ID must remain the same UUID across first send, reload, and history selection.

---

### Task 1: Make API-client tests independent of local configuration

**Files:**
- Modify: `ui/src/lib/api-client.test.ts`

**Interface:**
- Tests that exercise a valid session and request set a dummy test-only
  `VITE_API_URL`; the missing-URL case explicitly overrides it with an empty
  value. No `.env` file is required.

- [x] **Step 1: Verify the focused baseline fails**

Run from `ui/`:

```powershell
npm test -- src/lib/api-client.test.ts
```

Expected: valid-session tests fail early with `ApiError(kind="configuration")`
because four tests do not set `VITE_API_URL`.

- [x] **Step 2: Add explicit test environment setup**

Set `VITE_API_URL` to `https://api.example` in this test file's `beforeEach`.
Keep the missing-URL test's explicit empty override and the trailing-slash
normalization case.

- [x] **Step 3: Run the focused API-client tests**

Run:

```powershell
npm test -- src/lib/api-client.test.ts
```

Expected: all nine API-client tests pass without local `.env` configuration.

- [x] **Step 4: Run the full UI suite**

Run:

```powershell
npm test
```

Expected: the full UI baseline passes; no production code or dependency
versions change in this preflight task.

### Task 2: Enforce the chat target invariant

**Files:**
- Modify: `server/app/schemas/chat.py`
- Modify: `server/app/api/chat.py`
- Test: `server/tests/services/test_identity_access.py`

**Interfaces:**
- `ChatRequest` keeps optional fields for the development fallback.
- The `/chat` route rejects both targets, and requires one outside development. In development, retain the configured server-only `DEV_POLICY_ID` fallback.
- Existing first-turn and follow-up response shapes do not change.

- [x] **Step 1: Write request-validation tests**

Add tests proving:
- `policy_id` alone reaches the service as a first turn.
- `conversation_id` alone reaches the service as a follow-up.
- Supplying both identifiers returns 422 and does not invoke the chat service.
- The 422 response does not echo the submitted message or identifiers.
- Supplying neither outside development returns 422 and does not invoke the chat service.
- The existing configured development fallback test continues to pass.
- A development request with neither target and no valid configured
  `DEV_POLICY_ID` fails closed with 503 and does not invoke the chat service.
- The production no-target test overrides authentication with a valid test user,
  so it exercises request validation rather than failing first at auth.

- [x] **Step 2: Run the focused backend test and verify RED**

Run from `server/`:

```powershell
.\.venv\Scripts\python.exe -m pytest tests\services\test_identity_access.py -q
```

Expected: the both-ID and production no-ID cases fail because the current
Pydantic model treats both fields as optional and the route forwards them.

- [x] **Step 3: Add server-side validation**

Keep `ChatRequest` fields optional for the development fallback, but document
that the `/chat` route owns target validation. Reject both IDs with a generic
422 before invoking the service; require one outside development. If neither
is supplied in development, use only a valid server-configured
`DEV_POLICY_ID`; if it is missing or invalid, return the generic 503
configuration response. Never echo the body or IDs in validation errors.

- [x] **Step 4: Run the focused backend tests**

Run the same command. Expected: all request-shape, production no-target, and
development-fallback cases pass.

### Task 3: Add owner-scoped conversation history/detail APIs

**Files:**
- Create: `server/app/schemas/conversation.py`
- Create: `server/app/api/conversations.py`
- Modify: `server/app/main.py`
- Modify: `server/app/services/conversation_service.py`
- Modify: `server/app/repositories/conversation_repository.py`
- Modify: `server/app/repositories/message_repository.py`
- Test: `server/tests/services/test_conversation_routes.py`
- Test: `server/app/services/test/test_conversation_service.py`
- Create: `server/migrations/versions/<revision>_add_chat_history_indexes.py`
  using the revision ID generated by Alembic

**Interfaces:**
- `GET /api/conversations -> list[ConversationSummaryResponse]`, scoped to the verified current user.
- `GET /api/conversations/{conversation_id: UUID} -> ConversationDetailResponse`, returning that conversation's policy summary and chronological messages.
- Summary fields: `conversation_id`, nullable `policy_id`/`policy_number`, `created_at`, and `last_activity_at`.
- Message fields: UUID `id`, `role`, `content`, and `created_at`.
- Missing and foreign conversation IDs both return 404 without revealing ownership.

- [x] **Step 1: Write API/service tests**

Cover authenticated list scoping, detail message ordering, policy summary,
missing/foreign 404 equivalence, and verify that a client-supplied `user_id`
cannot change the authenticated owner. Add service/repository coverage for
activity ordering and empty-conversation fallback to `created_at`.

- [x] **Step 2: Run focused backend tests and verify RED**

Run:

```powershell
.\.venv\Scripts\python.exe -m pytest tests\services\test_conversation_routes.py app\services\test\test_conversation_service.py -q
```

Expected: the new conversation routes/schemas and activity-ordering behavior
are not implemented yet.

- [x] **Step 3: Implement summary/detail schemas and routes**

Use the existing `ConversationService.get_user_conversations` and
`get_messages` ownership boundary. Translate inaccessible/missing records to
one generic 404. Register the router in `server/app/main.py`; do not add a
create-conversation endpoint because the existing first POST creates it.

- [x] **Step 4: Track and order latest activity**

Derive `last_activity_at` from the maximum message `created_at`, falling back to
the conversation's `created_at` when it has no messages. Order descending by
that value, then by conversation UUID for stable ties. Keep message detail
ordered by `created_at` and message UUID; do not change message commit behavior.

- [x] **Step 5: Add narrowly scoped indexes**

From `server/`, create the revision with
`.\.venv\Scripts\python.exe -m alembic revision -m "add chat history indexes"`.
Add `ix_conversations_user_created` on `(user_id, created_at)` and
`ix_messages_conversation_created_id` on `(conversation_id, created_at, id)`.
History ordering derives the latest message timestamp, falling back to
conversation creation time for empty chats. Verify upgrade/downgrade on a local
disposable database; do not add unrelated indexes.

- [ ] **Step 6: Run focused backend tests and migration checks**

Run from `server/` using a local disposable database:

```powershell
.\.venv\Scripts\python.exe -m pytest tests\services\test_conversation_routes.py app\services\test\test_conversation_service.py -q
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m alembic downgrade -1
.\.venv\Scripts\python.exe -m alembic upgrade head
```

Expected: ownership/404 behavior, activity ordering, and migration upgrade
and downgrade pass. Use `EXPLAIN` on the owner-history and message-detail reads;
do not add further indexes without query-plan evidence.

PostgreSQL upgrade/downgrade and EXPLAIN remain pending until `DATABASE_URL`
points to a local disposable PostgreSQL database. The configured URL currently
targets a remote Supabase pooler; it was not used. Alembic DDL was compiled
offline for PostgreSQL, and the migration was exercised on disposable SQLite.

### Task 4: Add frontend conversation APIs and account-scoped queries

**Files:**
- Create: `ui/src/api/conversations.ts`
- Modify: `ui/src/api/index.ts`
- Create: `ui/src/hooks/chat/chat-query-keys.ts`
- Create: `ui/src/hooks/chat/use-conversations.ts`
- Create: `ui/src/hooks/chat/use-conversation.ts`
- Modify: `ui/src/hooks/index.ts`
- Test: `ui/src/api/conversations.test.ts`

**Interfaces:**
- `listConversations(signal?: AbortSignal): Promise<ConversationSummary[]>`
- `getConversation(id: string, signal?: AbortSignal): Promise<ConversationDetail>`
- Query keys include the authenticated Supabase user ID; detail keys also include the exact UUID.
- API functions use `apiRequest`; no user ID is sent in the URL or body.

- [x] **Step 1: Write API transport tests**

Verify the exact GET paths, abort-signal forwarding, bearer transport through
the shared API client, and safe handling of 404/network errors. Do not capture
or assert on a real access token.

- [x] **Step 2: Run the focused API test and verify RED**

Run from `ui/`:

```powershell
npm test -- src/api/conversations.test.ts
```

Expected: the conversation API module is missing.

- [x] **Step 3: Implement typed conversation reads and query hooks**

Use the response shapes from Task 2. Enable reads only after the current
application user is verified; disable automatic query retry for auth/404
errors.

- [x] **Step 4: Run focused API and hook tests**

Run:

```powershell
npm test -- src/api/conversations.test.ts
```

Expected: API paths, account-scoped keys, and exact-ID query behavior pass.

### Task 5: Persist only unsent drafts and add the RHF composer

**Files:**
- Create: `ui/src/store/chat/chat-draft-store.ts`
- Create: `ui/src/store/chat/index.ts`
- Modify: `ui/src/store/index.ts`
- Create: `ui/src/forms/chat/ChatForm.tsx`
- Create: `ui/src/forms/chat/index.ts`
- Modify: `ui/src/forms/index.ts`
- Modify: `ui/src/store/auth/auth-store.ts`
- Modify: `ui/src/hooks/auth/use-logout.ts`
- Create: `ui/src/lib/chat-account-boundary.ts`
- Test: `ui/src/store/chat/chat-draft-store.test.ts`
- Test: `ui/src/forms/chat/ChatForm.test.tsx`
- Modify: `ui/src/pages/auth/LoginPage.test.tsx` for auth-boundary integration

**Interfaces:**
- Draft slot: `"new"` or a saved conversation UUID.
- Draft shape: `{ text: string; policyId?: string }`.
- Store actions: `getDraft(userId, slot)`, `setDraft(userId, slot, draft)`,
  `clearDraft(userId, slot)`, and `clearAccountDrafts(userId)`.
- RHF owns active field validation/submission; changes update the persisted
  draft snapshot. On mount, RHF initializes from the current account/slot draft.
- `clearChatServerState()` invalidates callbacks, cancels queries, and clears
  React Query query/mutation caches at logout/account boundaries; ordinary
  route navigation does not clear the app-wide cache.

- [x] **Step 1: Write storage and form tests**

Cover restore after unmount/remount, same-tab storage, per-account/per-slot
isolation, selected-policy restoration, clearing on logout/account switch, and
storage-unavailable behavior (typing remains in the mounted form and the UI
warns that it will not survive navigation). Verify RHF submission trims the
message and does not submit an empty draft.

- [x] **Step 2: Run focused tests and verify RED**

Run from `ui/`:

```powershell
npm test -- src/store/chat/chat-draft-store.test.ts src/forms/chat/ChatForm.test.tsx
```

Expected: the draft store and chat form are not implemented.

- [x] **Step 3: Implement the draft store and form adapter**

Persist only the account/slot draft map using `sessionStorage`. Do not persist
conversation messages, assistant answers, auth state, or tokens. Validate a
restored `policyId` against the latest owned-policy response before sending.

- [x] **Step 4: Wire auth-boundary cleanup**

Clear the affected account's draft on explicit logout or account change. Do not
clear a same-account draft merely because auth is checking or temporarily
expired. Cancel requests and clear query/mutation caches separately from draft
storage; account-scoped query keys remain mandatory.

- [x] **Step 5: Run focused draft/form tests**

Run the same command. Expected: draft restoration and account isolation pass.

No browser check was run for this checkpoint: the new form is not yet wired into
a routed screen; Task 6 owns that visible integration.

### Task 6: Route saved chats and compose the chat page

**Files:**
- Modify: `ui/src/app/router.tsx`
- Modify: `ui/src/pages/chat/ChatPage.tsx`
- Modify: `ui/src/api/chat.ts`
- Test: `ui/src/api/chat.test.ts`
- Create: `ui/src/hooks/chat/use-send-chat-message.ts`
- Test: `ui/src/hooks/chat/use-send-chat-message.test.tsx`
- Create: `ui/src/pages/chat/ChatHistory.tsx`
- Create: `ui/src/pages/chat/ChatTranscript.tsx`
- Modify: `ui/src/pages/chat/index.ts`
- Modify: `ui/src/hooks/index.ts`
- Modify: `ui/src/app/App.test.tsx`

**Interfaces:**
- `/chat/new` represents a local new-chat draft; it creates no conversation before Send.
- `/chat/:conversationId` uses a UUID route parameter and loads that exact detail.
- `/` resumes an existing new-chat draft, otherwise the most recent saved chat, otherwise `/chat/new`.
- History selection navigates to the selected UUID; “New chat” navigates to `/chat/new`.
- First sends keep `{message, policy_id}`; follow-ups keep `{message, conversation_id}`.
- `sendMessage(request, signal?)` forwards an `AbortSignal` without changing the
  JSON request shape.
- Sending uses a React Query mutation with `networkMode: "always"`,
  `retry: false`, and an explicit offline guard; stale account callbacks cannot
  update the new account's cache/UI.

- [x] **Step 1: Write route and integration tests**

Cover:
- A draft survives `/` ↔ `/login` and `/chat/new` navigation and same-tab refresh.
- No POST occurs from restoring a draft or mounting a route.
- First-turn success navigates to the returned UUID and displays the server-loaded transcript.
- A saved UUID refresh loads only that conversation; malformed, missing, and
  foreign UUIDs are unavailable, with no fallback.
- History selection reopens the selected exact chat; “New chat” preserves prior history.
- Follow-ups use only `conversation_id`; policy remains bound to the conversation.
- Logout/account changes clear the relevant draft and prevent cached messages from another account appearing.
- An in-flight old-account response is ignored after an account switch.
- Ambiguous failures do not auto-retry; preserve the current persistence warning.
- Offline Send creates no queued mutation or POST.
- History/new-chat/navigation controls are disabled while a POST is in flight.

- [x] **Step 2: Run the focused app tests and verify RED**

Run from `ui/`:

```powershell
npm test -- src/app/App.test.tsx
```

Expected: saved-chat routes, history reads, and draft restoration are not
implemented.

- [x] **Step 3: Implement the route/session composition**

Replace page-owned transcript/conversation ID state with the route parameter
and conversation query result. Keep the new-chat draft in the account/slot
store and keep chat sections focused. Move send status/error handling into
`useSendChatMessage`; configure its mutation with `networkMode: "always"`,
`retry: false`, an offline guard, and an account-generation check. Forward its
abort signal through `sendMessage`, abort/ignore stale callbacks at account
boundaries, and remember that an abort cannot prove the server rolled back.
Disable internal history/new-chat navigation while a POST is in flight; never
replay a request on mount.

- [x] **Step 4: Run focused app tests and verify GREEN**

Run:

```powershell
npm test -- src/app/App.test.tsx
```

Expected: route, history, draft, account-boundary, and request-shape tests
pass.

### Task 7: Update documentation and verify the feature

**Files:**
- Modify: `README.md`
- Modify: `docs/knowledge/frontend-architecture.md`
- Modify: `docs/knowledge/frontend-patterns.md`
- Modify: `docs/knowledge/decisions.md`
- Modify: `server/docs/DATA_MODEL_ERD.md` only if the final migration changes the schema beyond indexes

- [x] **Step 1: Document state ownership, routes, and API contract**

Document which state belongs to RHF, the Zustand draft slice, React Query, the
URL, and the database. Record the development-only no-ID fallback separately
from the production exactly-one contract. Keep Stage 5 acceptance history and
this feature's verification scope distinct.

- [x] **Step 2: Run the frontend checks and safe maintained backend suite**

From `ui/`:

```powershell
npm test
npm run lint
npm run build
```

From `server/`:

```powershell
.\.venv\Scripts\python.exe -m pytest tests app
```

Use the maintained `tests/` and `app/` suites explicitly. Running bare
`pytest` from `server/` also collects CLI utilities named `scripts/test_*.py`
and currently fails collection because those scripts import from the server
root.

From the repository root:

```powershell
git diff --check
```

Expected: tests, lint, build, and whitespace checks pass. Record any existing
warnings separately.

> The seeded PostgreSQL integration test
> `app/services/test/test_rag_two_versions_integration.py` was excluded because
> `DATABASE_URL` points to the hosted Supabase pooler; it requires a disposable
> local PostgreSQL database and was not run against the remote project.

- [ ] **Step 3: Verify browser navigation without a live chat request**

Using a synthetic/test session or mocked API responses, verify same-tab draft
restoration, history selection, exact saved-route refresh, unavailable foreign
UUID behavior, and auth-boundary cleanup. Verify the production host's SPA
fallback for a direct `/chat/<uuid>` load; do not send a new production chat
request as part of this verification.

> Local synthetic-session browser checks passed for draft restore/refresh,
> history selection, exact-route refresh, unavailable foreign/malformed IDs,
> and logout draft cleanup. The public Vercel alias serves `/` but returned 404
> for a direct `/chat/<uuid>` request; the preview alias is protected by Vercel
> authentication. `ui/vercel.json` now contains Vercel's SPA fallback rewrite;
> the public direct route still returned 404 after the config commit. Confirm
> the Vercel Root Directory is `ui/`, redeploy, then recheck the direct route.
