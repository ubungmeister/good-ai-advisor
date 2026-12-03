# Chat Draft and History Continuity — Design

**Status:** Approved for implementation planning on 2026-12-02; application
changes are not yet approved.

## Intent

Let a signed-in user leave the chat page and return without losing an unsent
draft, and reopen sent conversations with their persisted messages. Keep the
backend database authoritative for sent messages; use browser storage only for
the current account's unsent draft and selected policy.

## Goals

- Preserve unsent message text and the selected policy across same-tab route
  navigation and refresh.
- Reopen the exact sent conversation from a URL or conversation-history list.
- Keep the chat composer in React Hook Form and use a small Zustand draft slice
  persisted to `sessionStorage`.
- Load conversation history and details from authenticated backend read routes
  through account-scoped React Query queries.
- Continue using UUID conversation/policy identifiers and the current
  `/chat` POST request shapes.
- Enforce conversation and policy ownership on the backend, independent of
  client-side route or store state.

## Non-goals

- Do not persist a second copy of the sent transcript in Zustand,
  `sessionStorage`, or `localStorage`.
- Do not add cross-device or cross-tab draft synchronization. Sent history is
  available across devices through the backend; unsent drafts are tab-scoped.
- Do not add request receipts, idempotency keys, automatic retry, or pending
  send replay. The existing ambiguous-failure warning remains.
- Do not add registration, account provisioning, policy creation, a route
  guard, or changes to the AI/RAG answer pipeline.
- No new tables or columns are expected. Add only the narrow owner-history and
  message-read indexes in the implementation plan; do not add unrelated
  indexes.

## Current state

- `ui/src/pages/chat/ChatPage.tsx` owns the editable text, transcript,
  conversation ID, loading/error state, and policy selection in component
  state. The router has `/`, `/login`, and `*`, so unmounting the page loses the
  visible chat state.
- `POST /chat` persists the conversation and messages, but the UI has no API
  for reading conversation history or a saved conversation. The backend already
  has user-scoped conversation and message read methods in
  `ConversationService`.
- The reference at `C:\Users\Artem\Documents\React\ai-advisor\frontend` keeps
  unsent drafts in account/chat-scoped `sessionStorage` and loads sent
  transcripts from the backend using history/detail reads. Its IDs and
  `/api/v1` request contract differ from this project and must not be copied.
- `ui/package.json` already includes Zustand and React Hook Form. The login form
  uses RHF; the chat composer currently does not.
- The Stage 5 acceptance left one user-only partial conversation after a 503.
  It is not deleted by this feature and will be visible in history as stored.

## Approaches

1. **Persist the full transcript in Zustand/browser storage.** Rejected:
   it duplicates database state, can become stale, and does not provide an
   authoritative reload or cross-device history.
2. **Persist only the unsent draft; read sent history from the backend.**
   Selected: Zustand plus tab-scoped `sessionStorage` holds unsent text and
   new-chat policy selection; React Query reads sent conversation data from the
   backend.
3. **Persist drafts only and defer history.** Rejected for this scope because
   it does not let the user reopen a sent conversation.

## Data ownership and lifecycle

| Data | Owner |
| --- | --- |
| Supabase auth state/user | Existing Zustand auth store |
| Active composer fields/validation | React Hook Form |
| Unsent text and new-chat policy choice | Account/slot-scoped Zustand draft slice persisted to `sessionStorage` |
| Conversation list and sent transcript | Backend database, read/cached with React Query |
| Active saved conversation ID | URL route parameter |
| Send/loading/error state | A React Query mutation with `networkMode: "always"` and `retry: false`, guarded before submission when offline |

Draft slots are `new` or a conversation UUID. Draft storage contains no access
tokens, refresh tokens, user objects, sent transcript, or assistant answers.
Restore the selected policy only if it still appears in the current
authenticated `/api/policies` response. Clear drafts on explicit logout or
account change; do not purge a same-account draft solely because the session is
temporarily checking or expired.

`/` is proposed to resume an unsent new-chat draft if one exists, otherwise
the most recently active saved conversation, or `/chat/new` when history is
empty. `/chat/new` is a browser draft and creates no conversation until Send.
`/chat/{conversation_id}` loads that exact UUID; missing and foreign IDs show
the same unavailable state and never fall back to another conversation.
`/login` remains available, and backend authorization remains authoritative.

## API and persistence contract

- Add authenticated `GET /api/conversations` for summaries owned by the
  verified user and `GET /api/conversations/{conversation_id}` for one exact
  owned conversation and its messages in chronological order.
- Responses use this project's UUID identifiers and expose only the selected
  policy summary needed by the chat UI. Ownership always comes from the
  authenticated user; a client-supplied `user_id` never affects the result.
- Malformed UUIDs may return 422 from FastAPI; the UI maps malformed,
  missing, and foreign saved-chat routes to the same unavailable screen.
- The intended chat request contract remains exactly one identifier:
  `{message, policy_id}` for a first turn or
  `{message, conversation_id}` for a follow-up. The current frontend TypeScript
  union enforces this, but the backend schema currently has two independent
  optional fields and accepts both. Add server-side validation: reject both
  identifiers; require one outside development; preserve the existing
  configured, development-only `DEV_POLICY_ID` fallback when neither is
  supplied. If that fallback is missing or malformed, fail closed instead of
  creating an unbound conversation. Validate at the route boundary so the
  response does not echo the submitted message or IDs.
- History order is latest message activity first, falling back to conversation
  creation time for an empty conversation, with a stable UUID tie-break. Add
  indexes for owner-filtered history and chronological message reads; no new
  tables or columns are required.
- A successful first turn navigates to the returned UUID route and loads its
  persisted detail. Follow-ups use only the UUID from the current route.
- An ambiguous POST failure may already have persisted the user message.
  Preserve the existing warning and do not replay requests automatically.
  Safe persisted retry requires a separate target-specific idempotency design.
- Guard internal chat navigation while a POST is in flight. Late responses from
  an account that is no longer active must not update the new account's UI or
  query cache; an aborted/uncertain POST is never replayed automatically.
- Offline submission is blocked explicitly; a mutation is never silently
  paused and sent later after connectivity returns.

## Acceptance criteria

1. A typed unsent draft and selected policy survive same-tab route navigation
   and refresh, but no conversation is created before Send.
2. A new successful send opens the exact saved UUID route; refresh and history
   selection show the backend-persisted messages.
3. Missing/foreign UUID routes do not show another conversation, and the API
   returns the same 404 for both. Malformed route IDs show unavailable without
   falling back to another conversation.
4. First-turn and follow-up POSTs continue to use mutually exclusive IDs.
   The backend rejects both IDs and rejects neither outside the configured
   development fallback.
5. Account changes/logout clear the applicable draft and server-state caches;
   no old account's draft or transcript is rendered for another account.
6. Ambiguous failures are not automatically resent. Direct conversation URL
   refresh is checked against the production SPA fallback before deployment.
