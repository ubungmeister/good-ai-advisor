# Frontend barrel exports design

**Status:** Approved by the user on 2026-12-01.

## Intent

Make the frontend's cross-feature imports clearer by adopting the reference
project's hierarchical `index.ts` export pattern and updating imports to use
those public boundaries.

## Approaches

1. **Reference-style feature barrels (chosen):** add root and nested
   `index.ts` files for the UI's public feature groups and route cross-folder
   imports through them. Keep same-folder and infrastructure imports direct.
   This follows the reference's actual convention.
2. **Barrel every physical directory:** also add indexes for `app`, `lib`, and
   tests. This is more exhaustive but does not match the reference and would
   expose internals without creating useful public APIs.

## Scope

Add these barrels:

- `ui/src/api/index.ts` → chat API exports.
- `ui/src/forms/index.ts` → auth forms; `forms/auth/index.ts` → `LoginForm`.
- `ui/src/hooks/index.ts` → auth hooks; `hooks/auth/index.ts` → login/logout.
- `ui/src/pages/index.ts` → auth, chat, and not-found pages; each existing
  page folder gets an index exporting its page component.
- `ui/src/store/index.ts` → auth store; `store/auth/index.ts` → auth store and
  its exported types.

Use the nearest group barrel for cross-folder imports (for example
`../../hooks`, `../../store`, or `../pages`). Keep same-folder imports direct
to avoid self-import cycles. Keep app bootstrap imports within `app/` direct,
and keep `lib/supabase` and `lib/query-client` direct: the reference has no
barrel for its app or library infrastructure either. Do not create indexes for
tests or an empty `components` directory.

## Goals and constraints

- Update all eligible cross-folder imports in `ui/src`, including tests.
- Preserve behavior, routes, auth, and chat request contracts.
- Add no dependencies or path aliases.
- Export only intended public modules; never export `*.test.tsx`.
- Keep barrel dependencies acyclic: group indexes re-export their children,
  while child modules do not import back through their own group index.
- Update frontend knowledge to document the barrel convention.

## Verification

Run the complete UI test suite, lint, and production build. Search `ui/src`
for remaining eligible deep imports and inspect the resulting import graph for
cycles.
