# Frontend Supabase Login Architecture — Design

## Intent

Align the current frontend login with the relevant auth architecture from
`travel-insurance-ai-advisor`. A person signs in to an existing Supabase Auth
account; the UI uses a shared auth store and a focused login mutation. This
checkpoint verifies login/session behavior before connecting the session to
`/chat`.

## Goals

- Use the existing `ui/src/lib/supabase.ts` client and the previous project's
  direct `supabase.auth.signInWithPassword` pattern.
- Move the async sign-in operation to a focused `useLogin` hook using TanStack
  Query's mutation pattern.
- Move shared auth status/user state to a Zustand auth store that listens to
  `onAuthStateChange`.
- Separate the login form from the auth page/state and mount the minimal
  QueryClient provider needed by this auth slice.
- Show email/password inputs, a clear sign-in error, and the signed-in account
  after success.
- Reuse a persisted Supabase session on page load and observe auth state
  changes.
- Let the person sign out so the login can be tested again with the existing
  account.
- Add focused frontend tests before implementation; the current UI package
  does not yet have a test runner.

## Non-goals

- No account creation, generated credentials, password recovery, or
  scenario/user picker in this step.
- Do not change `VITE_API_URL`, the `/chat` request body, or add an
  `Authorization` header yet. Chat wiring is a separate checkpoint.
- No backend authentication changes, database changes, CAPTCHA, or hosted
  Supabase/Vercel/Cloud Run settings.

## Approaches

1. **Reuse the previous project's auth boundaries — chosen.** `LoginPage`
   composes `LoginForm`; `useLogin` uses a React Query mutation to call Supabase
   JS; a Zustand auth store observes session changes. Add only React Query,
   Zustand, and the minimal provider needed for this auth slice.
2. **Keep auth entirely inside one component.** This has fewer dependencies,
   but does not establish the shared auth-state and hook boundaries the user
   asked to reuse.
3. **Copy the previous frontend wholesale.** This would add unrelated routing,
   MUI, and chat architecture to a login-only checkpoint; it is out of scope.

The previous project's frontend uses Supabase JS directly. Its backend
`/api/auth/login` route is not used by that frontend and will not be added here.

## Proposed UI and behavior

- Keep the current `App` shell and chat rendering. Mount a focused
  `LoginPage`, which composes `LoginForm` and reads the shared auth store.
- Do not add React Router, `RequireAuth`, MUI, or chat feature architecture in
  this checkpoint. Add routing/route protection only after backend chat
  authentication is connected.
- When there is no session: show a small email/password sign-in form.
- On successful sign-in: show the signed-in email and a sign-out action.
- On page reload: restore the existing Supabase session and show the same
  signed-in state.
- On invalid credentials: show a concise error and keep the form usable.
- Clear the password field after a successful login. Do not save or log the
  raw password; Supabase JS manages the session tokens using its normal
  browser-session persistence.
- Keep the existing chat request unchanged. A signed-in status in this step
  does not yet mean `/chat` uses that identity.

## Verification and constraints

- Automated tests cover initial unauthenticated state, successful login,
  session restoration, sign-out, invalid credentials, and the shared auth
  store's response to Supabase auth events.
- Browser verification checks the Supabase sign-in request and the restored
  signed-in state; do not send a chat message in this checkpoint.
- Use the existing public Supabase URL and publishable key. Never put a
  service-role/secret key or a user's password in frontend environment
  variables.
- The current backend still needs a separate JWT verification and
  application-user mapping step before authenticated chat will work.
