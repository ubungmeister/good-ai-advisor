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
- The browser must not choose a database `user_id` or `policy_id`. The backend
  verifies the JWT and resolves the authenticated Supabase subject to the
  application's user.
- Stage 2 uses the client only for `GET /api/users/me`. Do not change
  `ui/src/api/chat.ts` until its separate chat-integration checkpoint; login
  state alone still does not authenticate `/chat`.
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
