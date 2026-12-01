# Lessons

Record only reusable lessons backed by observed behavior or completed
verification. Keep user preferences in `decisions.md`, not as session
transcripts.

## L-001: Supabase login does not authenticate backend requests by itself

- **Status / scope:** verified in this repository's current code.
- **Lesson:** a successful Supabase browser sign-in creates a session, but the
  FastAPI chat endpoint must separately verify the Bearer JWT and map its
  subject to an application `User`.
- **Evidence:** `ui/src/store/auth/auth-store.ts` manages shared browser
  session state; `server/app/core/identity.py` only accepts the local
  development identity and returns 401 outside development.
- **Verification limit:** real Supabase sign-in and production JWT mapping
  have not yet been tested end-to-end.

## L-002: Reuse the frontend auth flow, not an unused login proxy

- **Status / scope:** verified observation from the reference repository.
- **Lesson:** its current `LoginForm` calls `supabase.auth.signInWithPassword`
  through `useLogin`; the backend `/api/auth/login` route exists but is not
  used by that frontend.
- **Evidence:** `frontend/src/hooks/auth/use-login.ts`,
  `frontend/src/forms/auth/LoginForm.tsx`, and
  `backend/app/api/auth.py` in
  `ubungmeister/travel-insurance-ai-advisor`.
- **Verification limit:** this records the observed reference implementation;
  it does not prove this project's future API integration.
