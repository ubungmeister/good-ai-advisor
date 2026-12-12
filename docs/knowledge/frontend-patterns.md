# Frontend patterns

**Scope:** React + TypeScript UI for Good AI Advisor. Borrow the useful
patterns from `travel-insurance-ai-advisor`; keep changes proportional to this
project's current size.

## Component and state boundaries

- Keep `app/App.tsx` focused on global provider/router composition. Put each
  route's screen in `pages/` and keep forms/components focused.
- Keep backend requests in `ui/src/api/`; do not duplicate URLs or auth headers
  across views.
- Use hierarchical `index.ts` barrels at public feature-group boundaries
  (`api`, `forms`, `hooks`, `pages`, and `store`) and import across groups
  through the nearest barrel. Keep same-folder, `app/`, and `lib/` imports
  direct; don't add barrels just to every physical folder or re-export tests.
- Keep pure transformations outside React components when they have no state
  or lifecycle dependency.
- Give each state value one owner: Supabase owns session persistence, the auth
  store owns shared session status/user, React Hook Form owns composer fields,
  React Query owns backend server data, the URL owns the active saved UUID, and
  the Zustand draft slice owns only unsent drafts.
- Use React Query mutations for asynchronous Supabase login/logout operations.
  Use React Query queries for backend server state; do not mirror query results
  into Zustand.
- Use React Hook Form for login and chat field registration, validation, and
  submission. Clear password fields after sign-in submission. Keep login
  credentials out of React Query mutation variables and do not return sessions
  from the mutation; auth state comes from the Supabase listener.
- Persist only unsent chat text and the new-chat policy choice in the
  account/slot-scoped Zustand draft slice backed by `sessionStorage`. Never
  persist sent transcripts, assistant answers, auth objects, or tokens.
- Use React Router for `/` (draft/history redirect), `/chat/new`,
  `/chat/:conversationId`, `/login`, and not-found routes. There is no client
  auth guard; routing is not backend authorization.
- Use the MUI theme and `CssBaseline` at the app boundary. Existing feature
  screens can remain native React/HTML/CSS; do not migrate them wholesale to
  MUI without a separate need.

## Supabase authentication

- Use the single client in `ui/src/lib/supabase.ts`.
- Sign in directly through `supabase.auth.signInWithPassword`; the reference
  frontend uses this path. Do not add or call a FastAPI `/api/auth/login`
  proxy for this flow.
- Keep Supabase operations in focused hooks (`useLogin`, `useLogout`) and
  render them through page/form components.
- Keep one auth-state subscription in `ui/src/store/auth/auth-store.ts`; UI
  reads that store instead of creating independent auth listeners in views.
- Let Supabase JS persist and refresh its session. Observe auth changes through
  `onAuthStateChange` when UI state must follow login, refresh, or sign-out.
- Never save the raw password in app-owned storage, frontend environment
  variables, or logs. Never display or log access/refresh tokens.
- The browser-facing publishable key is public configuration. A service-role
  key or other Supabase secret must remain server-side.

## API authentication

- Use `ui/src/lib/api-client.ts` for backend requests. It reads the current
  Supabase session at request time and sends
  `Authorization: Bearer <access_token>`.
- Build API URLs from `VITE_API_URL`; do not hard-code a deployment host in a
  view.
- The browser must not supply a client-chosen `user_id` or invent an arbitrary
  `policy_id`. Outside development, the backend resolves the user from the
  verified JWT; in explicit development mode it uses server-configured
  `DEV_USER_ID`. Policy and conversation ownership remain backend-enforced;
  chat may send only a policy ID returned by `/api/policies`.
- Load `GET /api/users/me` after Supabase authentication, then load
  `GET /api/policies` only after that account's user query succeeds. Keep all
  policy and conversation list/detail data in account-scoped React Query caches.
- `/` resumes the current account's `new` draft if present, otherwise opens the
  most recently active saved conversation, or redirects to `/chat/new`.
  `/chat/new` creates no conversation until Send. `/chat/:conversationId` loads
  that exact UUID; malformed, missing, and foreign conversations share one
  unavailable state and never fall back to another chat.
- The `/chat` POST has mutually exclusive targets. Outside
  `ENVIRONMENT=development`, send exactly one of `policy_id` or
  `conversation_id`. Development may omit both only when the server has a
  valid `DEV_POLICY_ID`; supplying both is rejected in every environment.
- `ui/src/api/chat.ts` uses the shared client with a discriminated request:
  send only `policy_id` on a first turn, or only `conversation_id` on a
  follow-up. The new-chat policy choice is restored only if it remains in the
  latest owned-policy response. A saved conversation remains bound to its
  original policy; starting a new chat begins a new policy choice.
- `useSendChatMessage` owns send mutation status, safe error/persistence
  warnings, explicit offline blocking, aborts, and account-generation checks.
  Configure chat mutations with `networkMode: "always"` and `retry: false`;
  invalidate account-scoped history/detail reads on settlement, including
  failures; never queue or replay a request on mount. A failed attempted
  message is not persisted as an unsent draft; it remains in the mounted form
  until edited.
- Clear account-scoped draft and server-state caches at auth boundaries, and do
  not allow stale responses or cached messages from another account to render.
  In non-development environments, the backend verifies the bearer token;
  client-side login state alone is not authorization.
- Never log or put access/refresh tokens in query data, app stores, error
  messages, or application-owned storage.

## Tests and browser checks

- Add a focused test before changing behavior. Keep automated auth tests
  isolated from real Supabase accounts and credentials.
- Use a synthetic/test session or mocked API responses for browser checks of
  drafts and saved-chat routes; do not send a production chat request during
  verification.
- Use the browser for the real Supabase sign-in only with credentials entered
  directly by the user. Inspect request URL, method and status; do not capture
  request bodies or tokens.
- Verify the whole UI with `npm test`, `npm run lint`, and `npm run build`.

## Collaboration checkpoint

Implement one agreed, reviewable change at a time. After its tests and browser
check, show the diff and pause for the user's review before starting the next
checkpoint. Do not expand a login task into account provisioning or chat/API
rewrites.
