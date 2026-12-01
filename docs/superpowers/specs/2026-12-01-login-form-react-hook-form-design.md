# Login form and mutation design

**Status:** Approved by the user on 2026-12-01.

## Intent

Replace local `useState` form handling with React Hook Form and simplify the
login call site, while retaining the recent fix that keeps passwords and
Supabase sessions out of React Query's mutation cache.

## Approaches

1. **Copy the reference mutation verbatim:** pass `{ email, password }` as
   mutation variables and return Supabase's response. This is concise, but
   React Query retains mutation variables/data, reintroducing the reviewed
   credential and session-retention issue.
2. **React Hook Form with a transient credential bridge (proposed):** RHF owns
   field registration, validation, and reset. `useLogin` still uses React
   Query, but receives no sensitive mutation variables and returns no session
   data. A `void` `authenticate(values)` method places credentials in a
   short-lived hook ref and starts the mutation; React Query's pending/error
   state remains available to the form. This avoids `.catch()` in the form and
   preserves the cache protection.

## Scope and behavior

- Add `react-hook-form` and replace `useState`/manual `FormEvent` handling in
  `ui/src/forms/auth/LoginForm.tsx` with `useForm`, `register`, and
  `handleSubmit`.
- Keep email required and typed as email; keep password required. Show RHF
  required-field messages on blur while preserving native email input
  validation.
- `LoginForm` submits RHF values to `login.authenticate(values)` and clears the
  password field with RHF's `resetField("password")`.
- Make `authenticate(values): void`; internally call `mutation.mutate` with
  no credential variables. Keep the Supabase password only in transient hook
  memory while sign-in is in flight, then clear it.
- Return no Supabase session/user payload from the mutation. The auth store's
  Supabase event listener remains the source of signed-in UI state.
- Keep generic user-facing auth errors and the current pending/disabled
  behavior.
- Preserve optional Supabase configuration handling and all routing/chat
  behavior.

## Tests and documentation

Test RHF required-field errors, successful sign-in with trimmed email,
password-field clearing, safe auth failures, and that the mutation cache has
neither credential variables nor session data. Update the technology inventory,
frontend patterns, and auth decision to document React Hook Form and the
credential-safe mutation interface.

Run the full UI test suite, lint, and production build. Do not enter real
Supabase credentials in automated tests or chat.
