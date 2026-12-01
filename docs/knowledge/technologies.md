# Frontend technology inventory

Package files are authoritative; this is a snapshot to help choose patterns,
not an upgrade mandate.

## Current UI

- React and React DOM 19
- TypeScript 6
- Vite 8
- `@supabase/supabase-js` 2.x
- TanStack React Query 5 for auth mutations
- React Hook Form 7 for login form state and validation
- `react-router-dom` 7 for browser routes
- MUI 9 and Emotion 11 for the app theme/provider
- Zustand 5 for shared auth status/user state
- Vitest, jsdom, and React Testing Library for UI tests

The UI uses MUI only for the app-level theme and baseline; existing screens
remain native components. Do not install the reference project's broader chat
stack just to match it; add dependencies only for a reviewed need.

## Backend

- Python / FastAPI
- SQLAlchemy and Alembic
- PostgreSQL

Inspect the current backend contract and tests before adapting the reference
project's API or user model.
