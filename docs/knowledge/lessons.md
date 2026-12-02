# Lessons

Record only reusable lessons backed by observed behavior or completed
verification. Keep user preferences in `decisions.md`, not as session
transcripts.

## L-001: Supabase login does not authenticate backend requests by itself

- **Status / scope:** verified in this repository's backend code.
- **Lesson:** a successful Supabase browser sign-in creates a session, but the
  FastAPI chat endpoint must separately verify the Bearer JWT and map its
  subject to an active application `User`.
- **Evidence:** `ui/src/store/auth/auth-store.ts` manages shared browser
  session state; `ui/src/lib/api-client.ts` reads the current session when
  making the `/api/users/me` request; `server/app/core/supabase_auth.py`
  verifies ES256 tokens and `server/app/core/identity.py` resolves subjects to
  app users.
- **Verification limit:** automated backend/frontend tests pass; the live
  deployed Supabase/JWKS path has not yet been verified end-to-end.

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
