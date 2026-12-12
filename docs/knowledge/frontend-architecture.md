# Frontend architecture

**Scope:** the current Vite/React UI, authentication, and chat API integration.
This is an adapted version of the reference project's architecture guidance,
not a request to copy its full folder tree or dependency stack.

## Current structure

- `ui/src/main.tsx` mounts the React root and global CSS.
- `ui/src/app/App.tsx` composes shared providers and the browser router.
- `ui/src/app/providers.tsx` provides the shared QueryClient and light MUI
  theme/CssBaseline.
- `ui/src/app/router.tsx` owns `/` (draft/history redirect), `/chat/new`,
  `/chat/:conversationId`, `/login`, and `*`.
- `ui/src/app/theme.ts` owns the MUI theme.
- `ui/src/pages/chat/ChatPage.tsx` composes the active route, account and policy
  state, transcript, history, composer, and send navigation.
- `ui/src/pages/chat/ChatHistory.tsx` renders backend conversation summaries;
  `ChatTranscript.tsx` renders one backend-loaded detail.
- `ui/src/pages/not-found/NotFoundPage.tsx` renders unknown routes.
- `ui/src/pages/auth/LoginPage.tsx` composes the signed-in state or login form.
- `ui/src/forms/auth/LoginForm.tsx` owns email/password inputs.
- `ui/src/forms/chat/ChatForm.tsx` owns composer fields and validation through
  React Hook Form.
- `ui/src/hooks/auth/` owns login/logout mutations and the current-user/policy
  queries.
- `ui/src/hooks/chat/` owns account-scoped history/detail queries and the
  abortable send mutation.
- `ui/src/store/auth/auth-store.ts` owns shared Supabase auth status/user state.
- `ui/src/store/chat/chat-draft-store.ts` owns only account/slot-scoped unsent
  drafts persisted in `sessionStorage`.
- `ui/src/lib/supabase.ts` creates the shared Supabase JS client.
- `ui/src/lib/query-client.ts` owns the shared QueryClient.
- `ui/src/api/chat.ts` owns the chat HTTP request; `ui/src/api/users.ts` and
  `ui/src/api/policies.ts` own current-user and owned-policy requests;
  `ui/src/api/conversations.ts` owns history/detail reads.
- `ui/src/lib/api-client.ts` attaches the current Supabase bearer token to
  authenticated backend requests.
- `index.ts` barrels define the public exports for `api`, `forms`, `hooks`,
  `pages`, and `store`, with nested exports for their feature folders.

Use the nearest feature-group barrel for imports across folders. Keep
same-folder imports direct, and keep `app/` and `lib/` infrastructure imports
direct. Barrels are public API boundaries, not a requirement for every
physical directory; tests are not re-exported.

The current frontend uses React Query for backend server state, Zustand for
shared auth state and unsent drafts, React Hook Form for chat fields, React
Router for page navigation, and MUI for the app-level theme and baseline. The
chat and login routes are not guarded; backend authentication and ownership
checks remain authoritative.

The shared API client confirms the application user through
`GET /api/users/me`, then loads owned policies through `GET /api/policies`.
Conversation summaries and details come from the authenticated,
owner-scoped `GET /api/conversations` and
`GET /api/conversations/{conversation_id}` endpoints. React Query caches these
responses by Supabase account. The URL owns the active saved conversation ID,
while the backend remains authoritative for sent messages.

`ChatForm` keeps active fields in React Hook Form. Zustand plus
`sessionStorage` stores only unsent text and a new-chat policy selection under
an account and slot (`new` or a conversation UUID); it never stores a sent
transcript, response, session, or token. `/` resumes a new-chat draft if one
exists, otherwise opens the most recently active saved conversation, or
redirects to `/chat/new`. A successful first turn navigates to the returned
UUID route, which loads the persisted detail. Follow-ups send only the route's
`conversation_id` and remain bound to the conversation's original policy.

`useSendChatMessage` owns mutation status, safe send-error messages, the offline
guard, draft clearing/restoration, abort handling, and account-generation
checks. It uses `networkMode: "always"` and `retry: false`, and invalidates
history/detail reads for the current account after settlement, including
failures that may have partially persisted. Requests are never queued or
replayed automatically. Account changes clear account-scoped drafts and
query/mutation caches, and stale responses cannot update the next account.

## Target boundaries

| Area | Responsibility |
| --- | --- |
| `app` | Compose global providers, theme, and route table |
| `pages` | Compose feature screens for each route |
| `forms` | Own login inputs and RHF chat composer fields/validation |
| `auth` hooks | Own login/logout mutations and account-scoped current-user/policy queries |
| `chat` hooks | Own account-scoped history/detail queries and send lifecycle |
| `auth` store | Own shared authentication status and current user |
| `chat` store | Persist only account/slot-scoped unsent drafts in session storage |
| URL | Own the active saved conversation UUID |
| React Query | Cache backend-owned policies, history, and transcript details |
| Backend database | Remain authoritative for sent conversations and messages |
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
  -> `/` resumes a new-chat draft, latest saved conversation, or `/chat/new`
  -> first turn sends selected policy_id
  -> returned UUID route loads persisted conversation detail
  -> later turns send only that route's conversation_id
```

Supabase JS owns browser session persistence and refresh; the app's single auth
store reflects auth events. In non-development environments, FastAPI verifies
the bearer JWT and resolves its subject to an active application user. In
`ENVIRONMENT=development`, the backend uses its server-configured synthetic
`DEV_USER_ID`; the UI still does not submit a client-selected user ID.

Stage 5 deployed CORS/test-account acceptance remains pending. Local tests and
browser checks do not prove the deployed auth/API path. Browser-history routes
require a production SPA fallback. `ui/vercel.json` provides the Vercel rewrite
when the project's Root Directory is `ui/`; the deployed deep route must be
checked again after redeploy.

## Reference project

The previous project's current frontend uses a Supabase client, a focused
`useLogin` mutation, an auth store listening to `onAuthStateChange`, and a
shared API client that attaches `Authorization: Bearer ...`. Its backend
`/api/auth/login` route is not used by that frontend flow. Reuse these
boundaries as they become useful; do not add that proxy route here.
