# Frontend engineering decisions

These decisions are scoped to Good AI Advisor. Verification is recorded
separately; approval does not imply that a feature is fully implemented.

## D-001: Sign in directly with Supabase JS

- **Status / scope:** approved; frontend login to existing Supabase Auth users.
- **Decision:** use `supabase.auth.signInWithPassword` through the existing
  browser client. Do not proxy this login through FastAPI `/api/auth/login`.
- **Reason:** this matches the working frontend flow in the reference project
  and avoids maintaining two login paths.
- **Source:** user direction to reuse the reference frontend and omit the
  backend login route; `frontend/src/hooks/auth/use-login.ts` in the reference.
- **Verification:** login-only UI tests pass; real Supabase sign-in is pending
  the user entering credentials in the browser.

## D-002: Supabase owns browser session persistence

- **Status / scope:** approved; frontend authentication.
- **Decision:** rely on Supabase JS to persist/refresh the session and expose
  state through auth events. Do not persist raw passwords or tokens in
  application-owned storage or logs.
- **Reason:** keeps credential handling in the Auth client and supports
  restoring an existing session.
- **Source:** the previous project's Supabase client/auth store and the
  [Supabase User Sessions](https://supabase.com/docs/guides/auth/sessions) and
  [`onAuthStateChange`](https://supabase.com/docs/reference/javascript/auth-onauthstatechange)
  documentation (checked 2026-12-09).
- **Verification:** automated UI tests cover restore, sign-in, sign-out and
  errors; real browser sign-in remains pending.

## D-003: Bearer API client is introduced before chat integration

- **Status / scope:** approved; shared client and `/api/users/me` are
  implemented in Stage 2; policy loading is implemented in Stage 3; policy-bound
  chat integration is implemented in Stage 4.
- **Decision:** a shared API helper reads the current Supabase session and
  attaches its access token as a Bearer header. The backend verifies ES256
  tokens through Supabase JWKS and maps `sub` to an active application user.
  `/api/users/me`, `/api/policies`, and `/chat` use this helper. The first chat
  turn sends a selected `policy_id`; follow-ups send only the returned
  `conversation_id`.
- **Reason:** login UI alone does not authenticate requests to FastAPI.
- **Source:** previous project's `frontend/src/lib/api-client.ts` and
  `backend/app/dependencies/authentication.py`.
- **Verification:** Stage 1 backend tests, Stage 2/3/4 frontend tests, and the
  Stage 4 chat-ownership regression test pass; live deployed acceptance remains
  pending Stage 5.

## D-004: One reviewable implementation checkpoint at a time

- **Status / scope:** approved user preference; all work in this project.
- **Decision:** make one scoped change, run its tests/checks, show the diff,
  then pause for user review before beginning the next change.
- **Reason:** the user wants to inspect and comment on each step instead of
  receiving a whole feature in one implementation batch.
- **Verification:** process rule; follow it at each handoff.

## D-005: Reuse the reference frontend auth boundaries

- **Status / scope:** approved; auth-flow checkpoint (its initial shell
  limitations are superseded by D-006).
- **Decision:** keep the existing Supabase JS client; use a focused React
  Query `useLogin` mutation, a Zustand auth store listening to Supabase auth
  events, a `LoginForm`, and a `LoginPage`. The current `App` remains the
  single-page shell. Do not add the reference project's backend
  `/api/auth/login`, router/`RequireAuth`, MUI, or chat architecture in this
  checkpoint.
- **Reason:** align auth responsibilities and session state with the
  user's established frontend pattern while keeping each change reviewable.
- **Source:** user approval to reuse
  `ubungmeister/travel-insurance-ai-advisor` frontend auth patterns, excluding
  the backend login route.
- **Verification:** auth architecture tests pass; real Supabase sign-in with
  the refactored UI remains pending user-entered credentials. The
  password-retention finding is addressed by D-008 and covered by a mutation
  cache test.

## D-006: Use an app shell with explicit routes and theme providers

- **Status / scope:** approved; frontend app structure. Chat route behavior is
  extended by D-012.
- **Decision:** mount `src/app/App.tsx` from `main.tsx`; compose the shared
  QueryClient and light MUI theme in `app/providers.tsx`; register `/` (chat
  redirect), `/chat/new`, `/chat/:conversationId`, `/login`, and `*` in
  `app/router.tsx`; keep route pages in `pages/`. Do not add a client auth guard.
- **Reason:** match the useful app-boundary structure in the reference without
  importing its unrelated chat stack; the backend remains responsible for
  authentication and ownership.
- **Source:** user-approved app-shell design in
  `docs/superpowers/specs/2026-12-01-app-shell-router-theme-design.md`.
- **Verification:** initial shell verification covered 13 UI tests, lint, build,
  production dependency audit, and local `/`, `/login`, and unknown-route
  screens. Route-driven chat history verification is recorded under D-012.

## D-007: Use hierarchical barrels for public frontend groups

- **Status / scope:** approved; frontend module imports.
- **Decision:** provide `index.ts` barrels for the public `api`, `forms`,
  `hooks`, `pages`, and `store` groups, including nested feature folders.
  Cross-folder consumers import from the nearest group barrel. Keep
  same-folder imports and `app/`/`lib/` infrastructure imports direct; do not
  create barrels for tests or empty directories.
- **Reason:** make public feature exports and cross-folder dependencies easier
  to read, following the reference frontend's actual barrel pattern without
  over-exporting implementation details.
- **Source:** user-approved design in
  `docs/superpowers/specs/2026-12-01-frontend-barrel-exports-design.md` and
  the reference frontend's hierarchical `index.ts` exports.
- **Verification:** 13 UI tests pass, lint and build pass, and the deep-import
  scan finds no remaining cross-group imports that bypass an available barrel.

## D-008: Use React Hook Form and keep login credentials out of mutation cache

- **Status / scope:** approved; frontend Supabase login form.
- **Decision:** use React Hook Form for login registration, validation, submit,
  and password reset. Keep `useLogin` on React Query, but expose a `void`
  `authenticate` action that stores credentials only in transient hook memory;
  mutation variables and data remain empty, and the hook returns no Supabase
  session.
- **Reason:** keep the form declarative while preventing credentials and
  session tokens from persisting in React Query's mutation cache.
- **Source:** user-approved design in
  `docs/superpowers/specs/2026-12-01-login-form-react-hook-form-design.md`.
- **Verification:** 14 UI tests, lint, build, and the production dependency
  audit pass. A mutation-cache test confirms credentials and session data are
  absent.

## D-009: Verify Supabase ES256 tokens and map subjects to active app users

- **Status / scope:** approved; backend identity for non-development
  environments.
- **Decision:** verify only ES256 access tokens using the configured Supabase
  project's JWKS and validate issuer, `authenticated` audience, expiry,
  `nbf` when present, and UUID `sub`. Resolve `sub` to `User.id` and require
  an active app user. Require PyJWT 2.14 or newer for unknown-key JWKS refresh
  cooldown. Preserve the server-configured identity only in
  `ENVIRONMENT=development`.
- **Reason:** connect Supabase sign-in to the existing application user and
  ownership model without trusting email/metadata, accepting a client user ID,
  or sharing a signing secret.
- **Source:** user-approved Stage 1 design and Stage 0 signing-mode result;
  [Supabase JWT](https://supabase.com/docs/guides/auth/jwts) and
  [signing-key](https://supabase.com/docs/guides/auth/signing-keys) guides;
  [PyJWT unknown-`kid` advisory](https://github.com/jpadilla/pyjwt/security/advisories/GHSA-2gx3-rcp4-g85q).
- **Verification:** backend auth and existing identity tests pass; deployed
  configuration and live-token verification remain pending.

## D-010: Load and select owned policies before policy-bound chat

- **Status / scope:** approved; Stage 3 policy loading and selection.
- **Decision:** after `/api/users/me` succeeds, load owned policies through
  `/api/policies` into an account-scoped React Query. Preselect a sole policy,
  require an explicit choice among multiple policies, and explain when none
  exist. Keep new-chat selection in the composer; D-012 defines how an unsent
  selection is restored. Keep chat sending disabled until Stage 4 includes the
  selected `policy_id` in the first request.
- **Reason:** use only backend-owned policy choices and avoid the development
  fallback silently binding a new conversation to a different demo policy.
- **Source:** approved Stage 3 integration design and user confirmation that
  chat remains disabled until Stage 4.
- **Verification:** Stage 3 UI tests cover loading, identity gating, policy
  counts, retry, account changes, and the disabled composer; deployed
  verification remains pending Stage 5.

## D-011: Use mutually exclusive policy/conversation chat identifiers

- **Status / scope:** approved; Stage 4 chat request contract and failure
  behavior. D-012 supersedes its initial page-local chat-state description.
- **Decision:** represent chat requests as a discriminated union. A first turn
  contains `message` and a policy ID returned by `/api/policies`; a follow-up
  contains `message` and the existing conversation ID. Do not send both IDs or
  automatically retry. After an ambiguous error, leave manual sending available
  with a warning that partial persistence may have occurred; a repeated first
  turn may create another conversation, and a repeated follow-up may duplicate
  a message in the existing conversation.
- **Account state:** account changes clear account-scoped server state, and
  old in-flight responses must not appear in the new account's UI. D-012 defines
  the current URL, query-cache, and unsent-draft ownership.
- Persist the first-turn policy ID only with an unsent new-chat draft; after
  success, the backend conversation detail is authoritative for policy binding.
- **Reason:** keep the conversation bound to its original owned policy, avoid
  leaking internal errors, and avoid silently duplicating requests.
- **Source:** approved Stage 4 integration design, user decision on manual
  sending after failure, and review requirement for follow-up persistence
  warnings.
- **Verification:** API tests verify both exact request bodies and bearer
  transport; app tests cover answer display, follow-up, policy locking,
  account switching, policy-list refresh during an active conversation, and
  first-turn/follow-up persistence warnings. Deployed acceptance remains
  pending Stage 5.

## D-012: Keep unsent chat drafts local and read saved history from the backend

- **Status / scope:** approved; Stage 6 chat history and draft continuity.
- **Decision:** use React Hook Form for active composer fields; persist only
  unsent text and a new-chat policy choice in the Zustand draft slice backed by
  `sessionStorage`, scoped to the Supabase account and a `new` or conversation
  UUID slot. Keep conversation summaries/details in account-scoped React Query
  caches and the active saved UUID in the URL. The backend database remains
  authoritative for sent messages.
- **Routing:** `/` resumes an existing new-chat draft, otherwise opens the most
  recently active saved conversation, otherwise `/chat/new`. `/chat/new` does
  not create a conversation until Send. `/chat/:conversationId` loads that exact
  conversation; missing, foreign, and malformed IDs show one unavailable state
  without falling back. Do not add a client auth guard.
- **History API:** authenticated `GET /api/conversations` returns only the
  resolved user's summaries, ordered by latest message activity (creation time
  for empty threads) with a stable UUID tie-break.
  `GET /api/conversations/{conversation_id}` returns that exact owned
  conversation with messages in chronological order. Missing and foreign IDs
  share a 404; malformed UUIDs may return 422 and map to the same UI unavailable
  state.
- **Sending:** `useSendChatMessage` owns mutation status, safe error/persistence
  warnings, draft clear/restore, offline blocking, aborts, and account-generation
  checks. Configure chat mutations with `networkMode: "always"` and
  `retry: false`; invalidate history/detail reads for the current account on
  settlement, including failures. Clear the stored draft when a send attempt
  begins; keep failed text only in the mounted form until the user edits it. An
  offline-blocked attempt preserves the unsent draft. Never queue or replay a
  request on mount.
- **API contract:** first turns send `{message, policy_id}` with a policy from
  `GET /api/policies`; follow-ups send `{message, conversation_id}` for the URL's
  conversation. The backend enforces ownership and rejects both identifiers.
  Outside `ENVIRONMENT=development`, exactly one identifier is required. In
  development, omitting both is allowed only when the server has a valid
  `DEV_POLICY_ID`; a client never chooses `user_id`.
- **Reason:** preserve backend authority for sent history while keeping drafts
  tab-scoped, preventing cross-account cache/render leaks, and avoiding silent
  duplicate sends after ambiguous failures.
- **Source:** approved design in
  `docs/superpowers/specs/2026-12-02-chat-draft-history-design.md` and the
  Stage 6 Task 6 implementation plan.
- **Verification:** Task 7 UI tests, lint, build, and local synthetic-session
  route/draft checks passed. The maintained backend suite passed with the
  hosted-PostgreSQL integration test excluded. The public Vercel alias returned
  404 for a direct saved-chat route even after `ui/vercel.json` was committed.
  Confirm Vercel's Root Directory is `ui/` and redeploy before claiming the SPA
  fallback works. Stage 5 deployed CORS/test-account acceptance remains pending.
