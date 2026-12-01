# Frontend Supabase Login Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. This is one review checkpoint; stop afterward and wait for the user's comments before changing chat behavior.

**Goal:** Sign in to one existing Supabase Auth user from the current UI and show the persisted session state.

**Architecture:** Reuse the existing Supabase browser client and call `supabase.auth.signInWithPassword`. Let Supabase JS persist and refresh the session; the UI only observes it. Do not proxy login through FastAPI or connect this session to `/chat` in this checkpoint.

**Tech Stack:** React, TypeScript, Vite, Supabase JS, Vitest, jsdom, React Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-30-frontend-supabase-login-design.md`

## Global Constraints

- Use the existing `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
- Do not store or log the raw password; Supabase JS owns session persistence.
- Do not expose a service-role/secret key in frontend code or `VITE_*` variables.
- Do not change `VITE_API_URL`, `/chat` request shape/headers, or backend code.
- Do not add account creation, generated credentials, scenario selection, CAPTCHA, or hosted configuration.
- Stop after this login-only checkpoint for user review.

## Review Focus

- No existing session: show the sign-in form.
- Existing persisted session: restore and show the signed-in account without requiring another login.
- Invalid credentials or Auth network errors: show a usable error and keep the form available.
- Successful login: clear the password input and show only the account identity, not tokens.
- Sign-out/Auth-state event under React Strict Mode: keep displayed status synchronized without duplicate subscriptions or stale state.

---

### Task 1: Add the login-only UI and tests

**Files:**
- Create: `ui/src/auth/LoginPanel.tsx`
- Create: `ui/src/auth/LoginPanel.test.tsx`
- Modify: `ui/src/App.tsx`
- Modify: `ui/package.json`
- Modify: `ui/package-lock.json`

**Interfaces:**
- `LoginPanel` consumes the existing `supabase` client from `ui/src/lib/supabase.ts`.
- It displays a sign-in form when there is no session and the signed-in email plus a sign-out button when there is a session.
- It calls `supabase.auth.signInWithPassword({ email, password })`, `getSession()`, `onAuthStateChange()`, and `signOut()`; it does not call the chat API.

- [x] **Step 1: Add the minimal UI test runner**

Add Vitest, jsdom, `@testing-library/react`, and the required
`@testing-library/dom` peer dependency. Add an `npm test` script that runs
Vitest with jsdom. Keep exact resolved versions in `package-lock.json`.

- [x] **Step 2: Write the failing `LoginPanel` tests**

Test these behaviors:
- `shows the sign-in form without a current session`
- `requires email and password before sign-in`
- `restores and displays an existing Supabase session`
- `ignores a rejected session lookup after an auth event updates state`
- `signs in and displays the account after valid credentials`
- `shows an error and keeps the form usable after invalid credentials`
- `shows a safe error after a Supabase network failure`
- `signs out and returns to the sign-in form`
- `cleans up auth subscriptions under React Strict Mode`

Mock the Supabase client boundary; never use a real account or credentials in
automated tests.

- [x] **Step 3: Run the focused tests and confirm the expected failures**

Run from `ui/`:

```bash
npm test -- src/auth/LoginPanel.test.tsx
```

Expected: the tests fail because `LoginPanel` does not exist yet.

- [x] **Step 4: Implement the minimal `LoginPanel`**

Keep password state only for the active form submission; clear it after
success. Restore the session on mount, subscribe to auth changes, unsubscribe
on cleanup, and show safe error text without logging tokens or credentials.

- [x] **Step 5: Mount `LoginPanel` in `App` without changing chat behavior**

Render the login panel with the existing chat UI. Do not attach the Supabase
token to chat requests or change the API base URL in this step.

- [x] **Step 6: Run UI verification**

Run from `ui/`:

```bash
npm test
npm run lint
npm run build
```

Expected: all login tests pass; lint and build pass.

- [x] **Step 7: Browser check and stop**

Run the UI locally. The user enters their existing test account credentials
directly in the browser (never in chat). Verify Supabase sign-in succeeds and
the session is restored after reload. Inspect only request URL, method, and
status; do not capture or display request bodies, passwords, or tokens.

Stop here for user review. Do not modify `/chat` until the user approves this
checkpoint.

Browser verification: page-load check passed (`http://localhost:5173/`, no
console errors); user confirmed real Supabase sign-in succeeds.
