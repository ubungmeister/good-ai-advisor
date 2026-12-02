# Frontend architecture

**Scope:** the current Vite/React UI and its next authentication/API steps.
This is an adapted version of the reference project's architecture guidance,
not a request to copy its full folder tree or dependency stack.

## Current structure

- `ui/src/main.tsx` mounts the React root and global CSS.
- `ui/src/app/App.tsx` composes shared providers and the browser router.
- `ui/src/app/providers.tsx` provides the shared QueryClient and light MUI
  theme/CssBaseline.
- `ui/src/app/router.tsx` owns routes for `/` (chat), `/login`, and `*`.
- `ui/src/app/theme.ts` owns the MUI theme.
- `ui/src/pages/chat/ChatPage.tsx` owns chat-page state and UI.
- `ui/src/pages/not-found/NotFoundPage.tsx` renders unknown routes.
- `ui/src/pages/auth/LoginPage.tsx` composes the signed-in state or login form.
- `ui/src/forms/auth/LoginForm.tsx` owns email/password inputs.
- `ui/src/hooks/auth/` owns login/logout mutations and the current-user/policy
  queries.
- `ui/src/store/auth/auth-store.ts` owns shared Supabase auth status/user state.
- `ui/src/lib/supabase.ts` creates the shared Supabase JS client.
- `ui/src/lib/query-client.ts` owns the shared QueryClient.
- `ui/src/api/chat.ts` owns the chat HTTP request; `ui/src/api/users.ts` and
  `ui/src/api/policies.ts` own current-user and owned-policy requests.
- `ui/src/lib/api-client.ts` attaches the current Supabase bearer token to
  authenticated backend requests.
- `index.ts` barrels define the public exports for `api`, `forms`, `hooks`,
  `pages`, and `store`, with nested exports for their feature folders.

Use the nearest feature-group barrel for imports across folders. Keep
same-folder imports direct, and keep `app/` and `lib/` infrastructure imports
direct. Barrels are public API boundaries, not a requirement for every
physical directory; tests are not re-exported.

The current frontend uses React Query and Zustand for the auth slice, React
Router for page navigation, and MUI for the app-level light theme and baseline.
The chat and login routes are not guarded. The shared API client confirms the
application user through `/api/users/me`, then loads owned policies through
`/api/policies`. Policy data stays in React Query and the selected policy stays
local to `ChatPage`. Stage 3 keeps chat sending disabled until Stage 4 wires the
selected `policy_id` into the first request. The Stage 4 chat API uses the
shared client, sends `policy_id` only on a first turn and `conversation_id`
only on follow-ups, and keeps each conversation bound to its original policy.
Chat state remains page-local and is keyed to the authenticated user; changing
accounts clears the old transcript/conversation and prevents late responses
from appearing under the new account. Conversation history and route-driven
reopening remain deferred.

## Target boundaries

| Area | Responsibility |
| --- | --- |
| `app` | Compose global providers, theme, and route table |
| `pages` | Compose feature screens for each route |
| `forms` | Own controlled auth inputs and their local state |
| `auth` hooks | Own login/logout mutations and account-scoped current-user/policy queries |
| `auth` store | Own shared authentication status and current user |
| `api` helpers | Build backend requests and attach the current access token |
| backend auth dependency | Verify the Supabase JWT and resolve it to an application user |

Prefer one owner for each state value. Do not duplicate the Supabase session in
an unrelated store or parse tokens in UI components. Read shared account state
from `ui/src/store/auth/auth-store.ts`; do not add independent auth listeners
to pages or forms.

## Request flow

```text
Login form
  -> Supabase JS sign-in
  -> Supabase-managed persisted session
  -> shared API helper reads access_token for `/api/users/me`
  -> backend verifies JWT and resolves application user
  -> `/api/policies` loads after identity verification
  -> chat API sends selected policy_id on the first turn
  -> later turns send the returned conversation_id
```

The login/auth-store checkpoint implements Supabase sign-in and persisted
session state. Backend verification/mapping is implemented in code, and the
frontend client calls `/api/users/me` followed by `/api/policies` after
identity verification. Stage 3 owns policy loading and selection; Stage 4
enables policy-bound chat with the existing ownership checks. Live deployed
verification remains pending Stage 5; do not describe the deployed path as
accepted until the CORS and test-account checks have been completed.
Browser-history routes also require the production host to provide SPA
fallback behavior.

## Reference project

The previous project's current frontend uses a Supabase client, a focused
`useLogin` mutation, an auth store listening to `onAuthStateChange`, and a
shared API client that attaches `Authorization: Bearer ...`. Its backend
`/api/auth/login` route is not used by that frontend flow. Reuse these
boundaries as they become useful; do not add that proxy route here.
