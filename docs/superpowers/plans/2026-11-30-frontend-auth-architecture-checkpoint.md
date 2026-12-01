# Frontend Auth Architecture Checkpoint Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. This is one review checkpoint; stop afterward for the user's review.

**Goal:** Align the existing Supabase login with the reference frontend's focused form, mutation hook, shared auth store, and provider structure.

**Architecture:** Use Supabase JS directly for sign-in; do not add a FastAPI `/api/auth/login` proxy. `useLogin` and `useLogout` wrap Supabase Auth in React Query mutations, while Zustand owns shared auth status/user state through `onAuthStateChange`. `App` remains the current single-page shell and keeps chat behavior unchanged.

**Tech Stack:** React, TypeScript, Vite, Supabase JS, TanStack React Query, Zustand, Vitest, jsdom, React Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-30-frontend-supabase-login-design.md`

## Global Constraints

- Use the existing Supabase URL and publishable key.
- Supabase JS owns session persistence; never store or log raw passwords or tokens.
- Do not add or call FastAPI `/api/auth/login` or `/api/auth/logout`.
- Do not add React Router, `RequireAuth`, MUI, account creation, or scenario selection.
- Do not change `VITE_API_URL`, `/chat` request shape/headers, or backend code.
- Keep the current chat view mounted and behavior unchanged.
- Stop after this architecture checkpoint for user review; Bearer API wiring is separate.

## Review Focus

- `INITIAL_SESSION` with no user: store reaches `unauthenticated` and login form is shown.
- `INITIAL_SESSION` with an existing user: store reaches `authenticated` and displays the email.
- Invalid credentials/network failure: show a safe error and leave the form usable.
- `SIGNED_IN`, `TOKEN_REFRESHED`, and `SIGNED_OUT`: shared store updates the account status.
- Sign-in does not silently alter the existing chat request or imply chat is protected.

---

### Task 1: Refactor the login into the reference auth structure

**Files:**
- Create: `ui/src/app/Providers.tsx`
- Create: `ui/src/lib/query-client.ts`
- Create: `ui/src/hooks/auth/use-login.ts`
- Create: `ui/src/hooks/auth/use-logout.ts`
- Create: `ui/src/store/auth/auth-store.ts`
- Create: `ui/src/forms/auth/LoginForm.tsx`
- Create: `ui/src/pages/auth/LoginPage.tsx`
- Create: `ui/src/pages/auth/LoginPage.test.tsx`
- Create: `ui/src/App.test.tsx`
- Modify: `ui/src/main.tsx`
- Modify: `ui/src/App.tsx`
- Modify: `ui/package.json`
- Modify: `ui/package-lock.json`
- Modify: `docs/knowledge/frontend-patterns.md`
- Modify: `docs/knowledge/decisions.md`
- Modify: `docs/knowledge/technologies.md`
- Delete: `ui/src/auth/LoginPanel.tsx`
- Delete: `ui/src/auth/LoginPanel.test.tsx`

**Interfaces:**
- `AuthStatus = "checking" | "authenticated" | "unauthenticated"`.
- `useAuthStore` exposes `status` and `user: User | null`; a single Supabase
  `onAuthStateChange` listener updates it.
- `useLogin()` returns a React Query mutation that calls
  `supabase.auth.signInWithPassword({ email, password })`.
- `useLogout()` signs out through Supabase JS only; it does not call a backend
  auth endpoint.
- `LoginForm` owns email/password inputs and consumes the login mutation.
- `LoginPage` composes the form and signed-in state from `useAuthStore`.
- `Providers` supplies one stable QueryClient; do not add a theme or router.
- `App` renders `LoginPage` with the existing chat UI unchanged.

- [ ] **Step 1: Write the failing architecture-level tests**

Test that:
- Supabase initial session events produce the correct auth-store state.
- `LoginPage` displays the sign-in form when unauthenticated and the account
  email when authenticated.
- `useLogin` signs in through Supabase, handles invalid credentials/network
  failures, and allows the store to observe the signed-in session.
- `useLogout` signs out through Supabase and the store returns to
  `unauthenticated`.
- The `App` still renders the existing chat composer.

- [ ] **Step 2: Run focused tests and confirm expected failures**

Run from `ui/`:

```bash
npm test -- src/pages/auth/LoginPage.test.tsx src/App.test.tsx
```

Expected: the tests fail because the shared auth store, hooks, page/form
structure, and App composition do not exist yet.

- [ ] **Step 3: Implement the shared auth store and Supabase hooks**

Add Zustand auth state that consumes the Supabase auth-state listener, plus
React Query login/logout mutations. Keep auth credentials out of persistent
application state.

- [ ] **Step 4: Implement the focused form, page, and provider composition**

Move sign-in inputs into `LoginForm`; compose it and signed-in status in
`LoginPage`; provide the stable QueryClient from `main.tsx`. Keep chat requests
and rendering behavior otherwise unchanged.

- [ ] **Step 5: Update the project's frontend knowledge**

Record React Query/Zustand as adopted for this auth slice, update the current
technology inventory, and document that `/api/auth/login` is not used.

- [ ] **Step 6: Run UI verification**

Run from `ui/`:

```bash
npm test
npm run lint
npm run build
```

Expected: all auth/App tests pass; lint and build pass.

- [ ] **Step 7: Browser check and stop**

Open the local app and let the user enter their existing Supabase credentials
directly in the browser. Verify signed-in state, reload restoration, and
sign-out. Do not inspect or capture credential/token request bodies.

Stop for user review. Do not add Router/`RequireAuth` or connect `/chat` to
the session until a later approved checkpoint.
