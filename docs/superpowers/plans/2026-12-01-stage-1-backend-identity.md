# Stage 1 Backend Supabase Identity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Validate deployed Supabase ES256 access tokens and resolve their subject to an active application user while preserving the development-only identity path.

**Architecture:** Keep `get_current_user` as the shared FastAPI identity dependency. In development it continues using the configured demo UUID; elsewhere it requires a Bearer token, verifies it against the Supabase project's JWKS, and loads the active `User` whose `id` matches the verified `sub`.

**Tech Stack:** Python, FastAPI, SQLAlchemy, PyJWT with cryptographic support, pytest.

**Spec:** `docs/superpowers/specs/2026-12-01-authenticated-api-chat-integration-design.md` — Stage 1 only.

## Global Constraints

- Stage 0 is reported complete; the project's access tokens use ES256.
- Accept only `ES256`; verify signature, issuer, audience `authenticated`, expiry, `nbf` when present, and UUID `sub`.
- Require PyJWT `>=2.14.0` so unknown-`kid` JWKS refreshes use the library's cooldown; configure a 30-second cooldown.
- Map the verified `sub` to `User.id`; require `User.status == "ACTIVE"`. Do not authorize by email or user metadata.
- Keep the server-configured identity path available only when `ENVIRONMENT == "development"`. Never fall back to it in staging or production.
- Invalid/missing credentials and missing/inactive app users fail closed. JWKS/configuration outages must not authenticate a request.
- No frontend, CORS, chat-payload, database-schema, or migration changes in Stage 1.
- Never log, store, test-fixture, or share real access/refresh tokens.
- Commit the approved Stage 1 changes locally; do not push. Stop before Stage 2.

## Review Focus

- Missing and malformed Bearer credentials return generic 401 responses — test the protected `/api/users/me` endpoint.
- Wrong signature, algorithm, issuer, audience, expiry, `nbf`, or malformed `sub` are rejected — parameterized JWT-verification tests.
- A valid token resolves by `sub` to the matching active `User`, not to an email or token metadata — test `/api/users/me`.
- Missing or inactive application users are denied without exposing account existence — route-level tests.
- JWKS/network/configuration failure fails closed as a temporary authentication-service error — test the failure mapping and ensure no development fallback occurs.

---

### Task 1: Add ES256 verification and application-user resolution

**Files:**
- Create: `server/app/core/supabase_auth.py`
- Modify: `server/app/core/config.py`
- Modify: `server/app/core/identity.py`
- Modify: `server/requirements.txt`
- Modify: `server/.env.example`
- Create: `server/tests/services/test_supabase_auth.py`
- Modify: `server/docs/SECURITY.md`
- Modify: `README.md`
- Modify: `docs/knowledge/decisions.md`
- Modify: `docs/knowledge/lessons.md`

**Interfaces:**
- `verify_supabase_access_token(token: str) -> uuid.UUID` in
  `server/app/core/supabase_auth.py` returns the verified UUID `sub`.
- `InvalidSupabaseToken` and `SupabaseVerifierUnavailable` distinguish
  invalid credentials from verifier/configuration unavailability, without
  retaining the token.
- `get_current_user` remains the dependency consumed by
  `/api/users/me`, `/api/policies`, `/chat`, and `/api/llm/test`:

  ```python
  def get_current_user(
      request: Request,
      credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
      db: Session = Depends(get_db),
  ) -> User: ...
  ```

  Its development branch retains existing behavior.

- [x] **Step 1: Add the JWT runtime dependency**

Add `PyJWT[crypto]>=2.14,<3.0` to `server/requirements.txt`. PyJWT 2.14.0
includes the unknown-`kid` JWKS refresh cooldown. Keep
`requirements-dev.txt` unchanged because it already includes
`requirements.txt`.

- [x] **Step 2: Write failing ES256 verifier and route tests**

In `server/tests/services/test_supabase_auth.py`, use a generated ES256 test
keypair and a stubbed JWKS lookup. Add tests named:

- `test_verify_supabase_access_token_returns_verified_subject`
- `test_verify_supabase_access_token_rejects_invalid_signature`
- `test_verify_supabase_access_token_rejects_invalid_claims` (wrong issuer,
  audience, expiry, `nbf`, malformed UUID subject, and non-ES256 algorithm)
- `test_get_current_user_returns_matching_active_user`
- `test_get_current_user_rejects_missing_or_invalid_token`
- `test_get_current_user_rejects_missing_or_inactive_app_user`
- `test_get_current_user_returns_503_when_jwks_is_unavailable`
- `test_get_current_user_returns_503_when_supabase_url_is_missing`
- `test_get_current_user_accepts_es256_through_jwks_and_maps_subject`
- `test_get_current_user_returns_503_for_unusable_jwks_response`
- `test_get_current_user_returns_503_for_malformed_jwks_json`
- `test_get_current_user_rejects_unknown_signing_key`
- `test_repeated_unknown_kid_does_not_repeat_jwks_refresh`
- `test_pyjwt_requirement_excludes_versions_without_unknown_kid_cooldown`
- The missing/invalid-token test also covers empty Bearer and wrong-scheme headers.

The route tests should include both a verifier-isolated mapping case and a
full path using a generated ES256 token, a stubbed JWKS response, and a
FastAPI test app. Override the database dependency and assert the returned
`User.id` is the verified JWT subject. Assert invalid or missing credentials
do not trigger the development-user lookup.

- [x] **Step 3: Run focused tests and verify RED**

From `server/`, run:

```bash
.\.venv\Scripts\python.exe -m pytest tests/services/test_supabase_auth.py -q
```

Expected: tests fail because the verifier module and production token
resolution are not implemented yet.

- [x] **Step 4: Implement the ES256 verifier**

In `server/app/core/config.py`, add `SUPABASE_URL` and
`SUPABASE_JWT_AUDIENCE` settings (default audience: `authenticated`). In
`supabase_auth.py`, build the JWKS endpoint from the configured project URL,
use a PyJWT JWKS client with a 5-minute key-set cache, 5-second timeout, and
30-second unknown-`kid` refresh cooldown. Pin allowed algorithms to `ES256`,
and require/validate issuer, audience, expiry, and subject claims. Map
unusable/malformed JWKS responses and transport/configuration failures to
verifier unavailability; preserve 401 for invalid tokens and unknown key IDs.

- [x] **Step 5: Connect the verified subject to `get_current_user`**

Preserve the current `ENVIRONMENT == "development"` branch. For every other
environment, require Bearer credentials, call
`verify_supabase_access_token`, load the app user through
`get_user_by_id(db, user_id=sub)`, and require `status == "ACTIVE"`. Return
generic 401 responses for missing/invalid credentials or an unavailable app
user; return a generic 503 for verifier/configuration unavailability. Do not
fall back to `DEV_USER_ID`.

- [x] **Step 6: Run focused tests and verify GREEN**

From `server/`, run:

```bash
.\.venv\Scripts\python.exe -m pytest tests/services/test_supabase_auth.py tests/services/test_identity_access.py -q
```

Expected: the new JWT tests and the existing development-identity/ownership
tests pass.

- [x] **Step 7: Update runtime configuration and security documentation**

Add only non-secret Supabase URL/audience placeholders to
`server/.env.example`. Update `server/docs/SECURITY.md` and the root README to
describe ES256 bearer verification as implemented in code, while clearly
marking deployed configuration/live verification as pending. Update D-003
and L-001 in `docs/knowledge/` to distinguish the backend identity work from
the still-pending frontend API client.

- [x] **Step 8: Run Stage 1 verification**

From `server/`, run:

```bash
.\.venv\Scripts\python.exe -m pytest tests app/services/test --ignore=app/services/test/test_rag_two_versions_integration.py
```

The RAG integration fixture writes temporary rows inside a transaction. Do
not run it while the configured database is non-local or unset; it can be run
separately after a local test database is confirmed. Then run `git diff
--check` from the repository root. Expected: all non-database tests and the
whitespace check pass. Do not use the access/refresh token from the
conversation; a live-token smoke check must use a freshly authenticated
session without exposing its token.

- [x] **Step 9: Stage 1 handoff**

Show the Stage 1 diff and test results. After explicit user approval, commit
only the Stage 1 files locally and pause before Stage 2. Do not push.
