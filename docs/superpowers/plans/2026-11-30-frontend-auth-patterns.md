# Frontend Auth Patterns Checkpoint Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. This is one review checkpoint; stop afterward for the user's code review.

**Goal:** Restructure the working Supabase login into the reference frontend's focused form, mutation hook, and shared auth-store pattern.

**Architecture:** Keep the existing Supabase JS client and direct `signInWithPassword` flow. A Zustand auth store observes Supabase session events; `useLogin` owns the React Query mutation; `LoginPage` composes the focused form and signed-in state. `App` remains the current single-page shell, with no router or backend chat changes.

**Tech Stack:** React, TypeScript, Supabase JS, TanStack React Query, Zustand, Vitest, React Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-30-frontend-supabase-login-design.md`

## Global Constraints

- Do not add or call a FastAPI `/api/auth/login` or `/api/auth/logout` route.
- Supabase JS owns session persistence; never store/log raw passwords or tokens.
- Do not change `VITE_API_URL`, `/chat` request body/headers, or backend code.
- Do not add React Router, `RequireAuth`, MUI, account creation, or scenario selection in this checkpoint.
- Keep each login/auth responsibility in the corresponding `app`, `pages`, `forms`, `hooks`, `store`, or `lib` layer.
- Stop after this checkpoint for user review; do not proceed to the Bearer API client.

## Review Focus

- Existing persisted session: auth store reaches `authenticated` and displays the account.
- No session: auth store reaches `unauthenticated` and the login form is available.
- Invalid credentials/network error: display a safe error and keep the form usable.
- Supabase `INITIAL_SESSION`, `SIGNED_IN`, `SIGNED_OUT`, and `TOKEN_REFRESHED`
  events update shared auth state.
- The App shell still renders chat without changing its request URL, body, or headers.

---

### Task 1: Align login with the reference auth architecture

**Files:**
- Create: `ui/src/app/Providers.tsx`
- Create: `ui/src/lib/query-client.ts`
- Create: `ui/src/hooks/auth/use-login.ts`
- Create: `ui/src/hooks/auth/use-logout.ts`
- Create: `ui/src/store/auth/auth-store.ts`
- Create: `ui/src/forms/auth/LoginForm.tsx`
- Create: `ui/src/pages/auth/LoginPage.tsx`
- Test: `ui/src/pages/auth/LoginPage.test.tsx`
- Modify: `ui/src/main.tsx`
- Modify: `ui/src/App.tsx`
- Modify: `ui/package.json`
- Modify: `ui/package-lock.json`
- Modify: `docs/knowledge/frontend-architecture.md`
- Modify: `docs/knowledge/frontend-patterns.md`
- Modify: `docs/knowledge/decisions.md`
- Modify: `docs/knowledge/technologies.md`
- Delete: `ui/src/auth/LoginPanel.tsx`
- Delete: `ui/src/auth/LoginPanel.test.tsx`

**Interfaces:**
- `AuthStatus = "checking" | "authenticated" | "unauthenticated"`.
- `useAuthStore` exposes `status` and `user: User | null`; one Supabase
  `onAuthStateChange` subscription updates it.
- `useLogin()` returns a TanStack Query mutation that calls
  `supabase.auth.signInWithPassword({ email, password })`.
- `useLogout()` returns a TanStack Query mutation that calls
  `supabase.auth.signOut()` directly; it does not call a backend endpoint.
- `LoginForm` owns input state and consumes `useLogin`.
- `LoginPage` reads `useAuthStore`, renders `LoginForm` when signed out, and
  shows the signed-in account plus Supabase sign-out when signed in.
- `Providers` creates one `QueryClient` and wraps children in
  `QueryClientProvider`; do not add a theme or router.
- `queryClient` is created once in `ui/src/lib/query-client.ts` and imported by
  both `Providers` and tests as needed.
- `App` renders `LoginPage` alongside the existing chat screen; it does not
  guard, reroute, or alter chat requests in this checkpoint.

- [x] **Step 1: Add test/dependency setup**

Add `@tanstack/react-query` and `zustand` as UI runtime dependencies. Keep the
existing Vitest/jsdom script. Do not add production auth components before the
tests.

- [x] **Step 2: Write the failing architecture-level auth tests**

Add these tests:
- `restores_auth_status_from_initial_session`: authenticated and signed-out
  session events update the store.
- `updates_auth_status_after_token_refresh`: the same user remains
  authenticated on `TOKEN_REFRESHED`.
- `signs_in_through_supabase_and_updates_auth_store`: `useLogin` calls
  `signInWithPassword` and the session event updates `LoginPage`.
- `shows_safe_error_for_invalid_credentials` and
  `shows_safe_error_for_auth_network_failure`: errors are generic and the
  form remains usable.
- `signs_out_through_supabase_and_clears_auth_store`: `useLogout` calls
  `signOut` and the store becomes unauthenticated.
- `keeps_existing_chat_composer_in_app`: the auth refactor leaves chat mounted.

- [x] **Step 3: Run focused tests and verify the expected failures**

Run from `ui/`:

```bash
npm test -- src/pages/auth/LoginPage.test.tsx
```

Expected: the tests fail because the auth-store, hook, and page architecture
does not exist yet.

- [x] **Step 4: Implement the auth store, login hook, and focused form/page**

Follow the interfaces above and the reference project's Supabase JS session
flow. Keep logout in its focused hook and call Supabase directly; the old
backend login/logout proxies are not used.

- [x] **Step 5: Update the project knowledge**

Record React Query/Zustand as adopted for this auth slice, update the current
frontend architecture and technology inventory, and retain the rule that
`/api/auth/login` is not used.

- [x] **Step 6: Run UI verification**

Run from `ui/`:

```bash
npm test
npm run lint
npm run build
```

Expected: auth tests, existing UI tests, lint, and build all pass.

- [ ] **Step 7: Browser check and stop**

Open the local UI. The user enters their existing test credentials directly
in the browser; do not ask for or capture them. Verify the signed-in page and
sign-out state. Do not send a chat message or inspect tokens.

Stop for user review. Bearer-token API wiring and backend JWT verification are
separate future checkpoints.

Browser page-load verification passed: login form and existing chat composer
are visible, with no console errors. A real Supabase sign-in against the
refactored architecture remains pending user entry of their credentials.
