# App Shell, Router, and Theme Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Put the UI bootstrap in `src/app/` with shared providers, real routes, and a light MUI theme while preserving existing chat request behavior.

**Architecture:** `main.tsx` mounts `app/App.tsx`. `App` wraps a browser router in shared React Query/MUI providers. The router maps `/` to an extracted `ChatPage`, `/login` to the existing auth page, and `*` to a not-found page; it does not guard chat.

**Tech Stack:** React 19, React Router, TanStack Query, MUI with Emotion, Zustand, Vitest/Testing Library, Vite.

**Spec:** `docs/superpowers/specs/2026-12-01-app-shell-router-theme-design.md`

## Global Constraints

- Keep chat request URL, payload, headers, and response handling unchanged.
- Keep current Supabase login/session behavior; no new auth guard or backend changes.
- Add only `/`, `/login`, and `*`; do not add `/chat/:conversationId`.
- Use the existing shared `QueryClient`.
- Use a light MUI theme and `CssBaseline`; do not migrate existing feature components to MUI or redesign them.
- Preserve the current chat composer and make chat/login navigation reachable.
- Production hosting must provide SPA fallback for browser-history routes before deep links are deployed.
- The separately reviewed raw-password mutation-cache issue is out of scope for this architecture change and remains to be fixed before auth is considered fully approved.

## Review Focus

- Unauthenticated users can still load `/` and see chat — test the root route with an unauthenticated auth event.
- `/login` remains a separate route and displays the current sign-in form — test direct route load with no session.
- Chat-to-login and login-to-chat navigation works — test both links.
- Unknown paths show the not-found page — test a path outside the route table.
- Extracting the chat screen does not alter its request arguments or response rendering — test submission with a mocked `sendMessage`.

---

### Task 1: Create the app shell and route-based pages

**Files:**
- Create: `ui/src/app/App.tsx`
- Create/rename: `ui/src/app/providers.tsx` (replace `Providers.tsx`)
- Create: `ui/src/app/router.tsx`
- Create: `ui/src/app/theme.ts`
- Create: `ui/src/pages/chat/ChatPage.tsx`
- Create: `ui/src/pages/not-found/NotFoundPage.tsx`
- Modify: `ui/src/main.tsx`
- Modify: `ui/src/pages/auth/LoginPage.tsx`
- Modify: `ui/src/pages/auth/LoginPage.test.tsx`
- Modify: `ui/src/App.tsx` (remove after migrating its content)
- Modify: `ui/package.json`
- Modify: `ui/package-lock.json`
- Test: `ui/src/app/App.test.tsx`

**Interfaces:**
- `appTheme`: MUI theme created with light palette mode.
- `Providers({ children }: { children: ReactNode })`: wraps `children` with
  the shared `QueryClientProvider`, `ThemeProvider`, and `CssBaseline`.
- `appRoutes`: React Router `RouteObject[]` for `/` (`ChatPage`), `/login`
  (`LoginPage`), and `*` (`NotFoundPage`); export it for memory-router tests.
- `router`: browser router created from `appRoutes`.
- `App()`: renders `Providers` around `RouterProvider`.
- `ChatPage()`: owns the current chat state and markup; keeps
  `sendMessage(currentMessage, conversationId)` unchanged and links to `/login`
  while unauthenticated.

- [x] **Step 1: Add required runtime dependencies**

From `ui/`, add `react-router-dom`, `@mui/material`, `@emotion/react`, and
`@emotion/styled`. Keep existing React, React Query, and Zustand versions.

- [x] **Step 2: Write failing route and chat-preservation tests**

Add tests that use `createMemoryRouter(appRoutes, { initialEntries })` and
`RouterProvider`, with the shared providers:
- `/` renders the chat composer when auth state is unauthenticated.
- chat's sign-in link navigates to `/login`.
- `/login` renders the existing form after `INITIAL_SESSION` with no session;
  its return link navigates to `/`.
- an unknown URL renders `NotFoundPage`.
- submitting a chat message still calls mocked `sendMessage` with the trimmed
  message and current conversation ID and renders the assistant response.

Run: `npm test -- src/app/App.test.tsx`
Expected: FAIL because the new app shell/routes/pages are not implemented.

- [x] **Step 3: Extract the chat page and implement the route shell**

Move the current chat state/rendering from `src/App.tsx` into `ChatPage.tsx`
without changing the chat API call. Add navigation links, the not-found page,
`appRoutes`, and browser `router`. Implement the MUI theme and providers, then
make `main.tsx` mount `App` from `src/app/App.tsx`. Remove the obsolete
`src/App.tsx` and replace the old `src/app/Providers.tsx` with lowercase
`providers.tsx`.

- [x] **Step 4: Run focused and full verification**

From `ui/`, run:

```bash
npm test
npm run lint
npm run build
npm audit --omit=dev
```

Expected: all tests, lint, build pass; production dependency audit reports no
known vulnerabilities. Fix only issues introduced by this checkpoint.

- [x] **Step 5: Update frontend knowledge**

Update `docs/knowledge/frontend-architecture.md`,
`docs/knowledge/frontend-patterns.md`, `docs/knowledge/technologies.md`, and
`docs/knowledge/decisions.md` to reflect the app shell, actual routes, React
Router/MUI/Emotion dependencies, and the absence of an auth guard. Correct the
stale `LoginPanel.tsx` evidence path in `docs/knowledge/lessons.md`. Preserve
the separate pending password-retention finding.

- [x] **Step 6: Browser check and handoff**

Check `/`, `/login`, and an unknown path in the local UI; verify there are no
console errors and that the chat composer remains usable. Stop for user review
before any chat API/authentication work.

Browser verification: `/` shows the composer and sign-in link; `/login` shows
the current sign-in form and back link; an unknown path shows `Page not found`.
No console errors were observed.
