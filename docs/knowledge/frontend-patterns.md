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
- Give each state value one owner. Use component state for local form inputs;
  use the Zustand auth store for shared session status and current user.
- Use React Query mutations for asynchronous Supabase login/logout operations.
  Use queries for backend server state when those flows are added; do not
  mirror query results into Zustand.
- Use React Hook Form for field registration, validation, and form submission.
  Clear password fields after sign-in submission. Keep login credentials out of
  React Query mutation variables and do not return sessions from the mutation;
  auth state comes from the Supabase listener.
- Use React Router for the current `/`, `/login`, and not-found routes. Do not
  add an auth guard until a separate reviewed step; client-side routing is not
  backend authorization.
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
  `policy_id`. The backend resolves the user from the verified JWT and enforces
  policy ownership; chat may send only a policy ID returned by `/api/policies`
  for the authenticated account.
- Stage 2 uses the client for `GET /api/users/me`; Stage 3 loads
  `GET /api/policies` only after that account's user query succeeds. Keep policy
  server data in React Query and selected-policy UI state local to `ChatPage`.
- `ui/src/api/chat.ts` uses the shared client with a discriminated request:
  send only `policy_id` on a first turn, or only `conversation_id` on a
  follow-up. Persist the first-turn policy ID so policy-list refreshes do not
  clear the active conversation's selection. Keep the policy fixed for an
  existing conversation; “New conversation” begins a new policy choice.
- Keep page-local chat state scoped to the current Supabase user. Clear the
  transcript and conversation ID on account changes, and do not display a late
  response from the prior account.
- Do not automatically retry chat requests. For an ambiguous failed turn, warn
  that the message may have been saved; another first turn may create a second
  conversation, while another follow-up may duplicate a message in the current
  conversation. Login state alone does not authenticate `/chat`.
- Never log or put access/refresh tokens in query data, app stores, error
  messages, or application-owned storage.

## Tests and browser checks

- Add a focused test before changing behavior. Keep automated auth tests
  isolated from real Supabase accounts and credentials.
- Use the browser for the real Supabase sign-in only with credentials entered
  directly by the user. Inspect request URL, method and status; do not capture
  request bodies or tokens.
- Verify the whole UI with `npm test`, `npm run lint`, and `npm run build`.

## Collaboration checkpoint

Implement one agreed, reviewable change at a time. After its tests and browser
check, show the diff and pause for the user's review before starting the next
checkpoint. Do not expand a login task into account provisioning or chat/API
rewrites.
