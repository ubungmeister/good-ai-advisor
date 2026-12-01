# App shell, routing, and theme design

**Status:** Approved by the user on 2026-12-01.

## Intent

Move application composition into `src/app/` and adapt the reference
frontend's app boundary so providers, routes, and the theme have clear owners.
Keep this a frontend architecture checkpoint; preserve the current chat request
contract and avoid adding backend authentication behavior.

## Approaches

1. **App boundary only:** move the app entry into `src/app/App.tsx`, preserve
   the inline login/chat screen, and defer routing and theme setup. This has the
   smallest diff but does not match the requested reference structure.
2. **Adopt the reference app responsibilities (chosen):** add `App`,
   `providers`, `router`, and `theme` under `src/app/`; extract the existing
   chat screen into a page; add real routes and a light MUI theme. This matches
   the requested structure while keeping the existing feature implementation
   and chat API unchanged.

## Goals

- `main.tsx` mounts `src/app/App.tsx`; that app composes shared providers and
  React Router.
- Add routes for `/` (chat), `/login` (existing Supabase login/session view),
  and a not-found page.
- Keep navigation possible between chat and login. Do not add a route guard or
  automatic redirect: backend chat authentication is a separate, unfinished
  checkpoint.
- Provide the existing TanStack Query client and a light MUI theme from
  `src/app/providers.tsx` and `src/app/theme.ts`.
- Extract the existing chat UI/state into a chat page without changing its
  request URL, payload, headers, or response handling.

## Non-goals and constraints

- Do not add `/chat/:conversationId` yet: the current UI has no route-driven
  conversation loading behavior.
- Do not rewrite existing native chat/auth components in MUI or redesign the
  UI. `CssBaseline` and the theme establish the app-level boundary only.
- Do not change backend code, chat authentication, Supabase behavior, or the
  existing login mutation as part of this structure change.
- A prior read-only review identified a separate credential-retention issue:
  the password is passed as a React Query mutation variable. Fix and test that
  independently before treating the auth checkpoint as fully approved.
- Browser-history routes work with Vite dev/preview. Confirm SPA fallback
  behavior with the eventual production host before deploying deep links.

## Proposed structure

```text
src/
  app/
    App.tsx
    providers.tsx
    router.tsx
    theme.ts
  pages/
    auth/LoginPage.tsx
    chat/ChatPage.tsx
    not-found/NotFoundPage.tsx
  main.tsx
```

`App` wraps `RouterProvider` in `Providers`. The router maps `/` to the
extracted chat page, `/login` to the existing auth page, and `*` to
`NotFoundPage`. The chat page links to sign-in while unauthenticated; the login
page provides a way back to chat. The current login page continues to show
session status and sign-out controls when already authenticated.

## Dependencies and verification

Add `react-router-dom`, `@mui/material`, `@emotion/react`, and
`@emotion/styled` to the UI. Keep existing CSS and feature dependencies.
Update app/auth tests for route composition, chat presence, login routing, and
unknown routes; run the full UI test suite, lint, and production build. Check
the local browser for both routes and console errors.
