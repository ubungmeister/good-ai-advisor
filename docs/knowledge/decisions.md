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

## D-003: Bearer API client is a separate checkpoint

- **Status / scope:** approved direction; not yet implemented.
- **Decision:** when connecting chat, a shared API helper will read the current
  Supabase session and attach its access token as a Bearer header. Backend JWT
  verification and mapping to the application user must be implemented before
  production chat can use it.
- **Reason:** login UI alone does not authenticate requests to FastAPI.
- **Source:** previous project's `frontend/src/lib/api-client.ts` and
  `backend/app/dependencies/authentication.py`.
- **Verification:** pending; current chat code sends no token and production
  backend chat returns 401.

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
