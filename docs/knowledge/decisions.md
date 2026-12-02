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
- **Source:** previous project's Supabase client/auth store and Supabase
  session guidance.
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

- **Status / scope:** approved; frontend app structure.
- **Decision:** mount `src/app/App.tsx` from `main.tsx`; compose the shared
  QueryClient and light MUI theme in `app/providers.tsx`; register `/`, `/login`,
  and `*` in `app/router.tsx`; keep route pages in `pages/`. Do not add a route
  guard or `/chat/:conversationId` until backend auth and route-driven
  conversation loading are separately implemented.
- **Reason:** match the useful app-boundary structure in the reference without
  importing its unrelated chat stack or changing chat request behavior.
- **Source:** user-approved app-shell design in
  `docs/superpowers/specs/2026-12-01-app-shell-router-theme-design.md`.
- **Verification:** 13 UI tests, lint, build, and production dependency audit
  pass. Local `/`, `/login`, and unknown-route browser checks show the expected
  screens with no console errors.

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
  exist. Keep the selection local to `ChatPage`. Keep chat sending disabled
  until Stage 4 includes the selected `policy_id` in the first request.
- **Reason:** use only backend-owned policy choices and avoid the development
  fallback silently binding a new conversation to a different demo policy.
- **Source:** approved Stage 3 integration design and user confirmation that
  chat remains disabled until Stage 4.
- **Verification:** Stage 3 UI tests cover loading, identity gating, policy
  counts, retry, account changes, and the disabled composer; deployed
  verification remains pending Stage 5.

## D-011: Use mutually exclusive policy/conversation chat identifiers

- **Status / scope:** approved; Stage 4 chat flow.
- **Decision:** represent chat requests as a discriminated union. A first turn
  contains `message` and a policy ID returned by `/api/policies`; a follow-up
  contains `message` and the existing conversation ID. Do not send both IDs or
  automatically retry. After an ambiguous error, leave manual sending available
  with a warning that partial persistence may have occurred; a repeated first
  turn may create another conversation, and a repeated follow-up may duplicate
  a message in the existing conversation.
- **Account state:** key page-local chat state to the authenticated Supabase
  user; account changes clear the transcript/conversation and old in-flight
  responses must not appear in the new account's UI.
- Persist the first-turn policy ID after success so a refreshed policy list
  preserves the conversation's original selection.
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
