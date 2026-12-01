# Frontend Barrel Exports Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add reference-style hierarchical `index.ts` barrels for public UI groups and route cross-folder imports through those barrels.

**Architecture:** Each public group re-exports its children; leaf feature folders re-export their public modules. Same-folder imports and app/library infrastructure imports stay direct to avoid self-import cycles and unnecessary public APIs.

**Tech Stack:** React 19, TypeScript 6, Vite 8, Vitest/Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-01-frontend-barrel-exports-design.md`

## Global Constraints

- Preserve all UI behavior, routes, auth, and chat request contracts.
- Add no dependencies or path aliases.
- Export only intended public modules; never export `*.test.tsx`.
- Keep same-folder and `lib` imports direct; `app/`, `lib/`, and test folders get no barrels.
- Prevent barrel cycles: group indexes re-export children, and child modules do not import back through their own group index.

## Review Focus

- Auth store values and types remain available through `../../store` — existing auth tests and TypeScript build.
- Chat API functions/types remain available through `../../api` — existing chat submission test and TypeScript build.
- Route pages resolve through `../pages` — route tests for `/`, `/login`, and not-found.
- Same-folder imports do not form self-barrel cycles — full test suite and build.
- Barrels do not expose test modules or unrelated infrastructure — review each explicit export list.

---

### Task 1: Add public barrels and migrate imports

**Files:**
- Create: `ui/src/api/index.ts`
- Create: `ui/src/forms/index.ts`
- Create: `ui/src/forms/auth/index.ts`
- Create: `ui/src/hooks/index.ts`
- Create: `ui/src/hooks/auth/index.ts`
- Create: `ui/src/pages/index.ts`
- Create: `ui/src/pages/auth/index.ts`
- Create: `ui/src/pages/chat/index.ts`
- Create: `ui/src/pages/not-found/index.ts`
- Create: `ui/src/store/index.ts`
- Create: `ui/src/store/auth/index.ts`
- Modify: `ui/src/app/App.test.tsx`
- Modify: `ui/src/app/router.tsx`
- Modify: `ui/src/forms/auth/LoginForm.tsx`
- Modify: `ui/src/pages/auth/LoginPage.tsx`
- Modify: `ui/src/pages/auth/LoginPage.test.tsx`
- Modify: `ui/src/pages/chat/ChatPage.tsx`
- Modify: `docs/knowledge/frontend-architecture.md`
- Modify: `docs/knowledge/frontend-patterns.md`
- Modify: `docs/knowledge/decisions.md`

**Interfaces:**
- `api/index.ts` re-exports `sendMessage`, `ChatRequest`, and `ChatResponse`.
- `forms/index.ts` re-exports the auth group; `forms/auth/index.ts` re-exports
  `LoginForm`.
- `hooks/index.ts` re-exports the auth group; `hooks/auth/index.ts` re-exports
  `useLogin` and `useLogout`.
- `pages/index.ts` re-exports auth, chat, and not-found groups; each nested
  group exports its page component.
- `store/index.ts` re-exports the auth group; `store/auth/index.ts` re-exports
  `useAuthStore`, `AuthStatus`, and its public types.
- Cross-group consumer imports use the nearest group barrel; same-folder and
  `lib` imports remain direct.

- [x] **Step 1: Change existing tests to use the intended public imports**

In `App.test.tsx`, import `sendMessage` from `../api` and `useAuthStore` from
`../store`. In `LoginPage.test.tsx`, import `useAuthStore` from `../../store`.
Do not add production barrels yet.

- [x] **Step 2: Run focused tests and verify the expected failure**

From `ui/`, run:

```bash
npm test -- src/app/App.test.tsx src/pages/auth/LoginPage.test.tsx
```

Expected: test modules fail to resolve the not-yet-created `../api` or
`../store` barrels.

- [x] **Step 3: Add barrels and migrate eligible cross-folder imports**

Add the eleven explicit barrel files listed above. Update app router to import
pages from `../pages`; chat page to import API/store from `../../api` and
`../../store`; login page to import form/hooks/store from `../../forms`,
`../../hooks`, and `../../store`; login form to import `useLogin` from
`../../hooks`. Keep app-local imports, same-folder test imports, and imports
from individual `lib` modules direct.

- [x] **Step 4: Verify focused and full checks**

From `ui/`, run:

```bash
npm test -- src/app/App.test.tsx src/pages/auth/LoginPage.test.tsx
npm test
npm run lint
npm run build
```

Expected: all tests, lint, and build pass. Search `ui/src` for remaining
cross-feature imports that bypass an available barrel; confirm only
same-folder, app-local, and `lib` infrastructure imports remain direct.

- [x] **Step 5: Update frontend knowledge**

Document the barrel convention in
`docs/knowledge/frontend-architecture.md` and
`docs/knowledge/frontend-patterns.md`, and add an approved barrel-export
decision to `docs/knowledge/decisions.md`. Document that barrels expose public
feature APIs but are not required in every physical directory.

- [x] **Step 6: Handoff**

Leave the implementation uncommitted on `main` for the user's review.
