# Authenticated API and Chat Integration — Design

**Status:** Proposed; signing-mode strategy selected by the user on
2026-12-01. The user approved the six gated checkpoints on 2026-12-01 and
reported Stage 0 complete. The access-token header showed ES256; no token or
refresh credential is retained in this document.

## Intent

Connect the existing Supabase sign-in flow to the FastAPI identity boundary,
the existing application-user/policy data, and the chat UI. The first
deployed path will use the existing test account and its synthetic policy,
with the policy owned by the application user whose UUID matches the
Supabase Auth user UUID. This is a controlled integration milestone, not an
account-provisioning or production-readiness project.

```text
Supabase sign-in
  -> shared frontend API client attaches the current access token
  -> FastAPI validates the token and resolves its `sub` to `users.id`
  -> `/api/users/me` and `/api/policies` return application-owned data
  -> first chat turn sends `policy_id`
  -> later turns send the returned `conversation_id`
  -> the existing chat service returns an answer and persists its records
```

## Current state

- The browser already signs in through the shared Supabase JS client and keeps
  auth state in the Zustand store.
- `GET /api/users/me`, `GET /api/policies`, and `POST /chat` already exist.
  Their shared identity dependency currently allows only the configured
  development identity and rejects protected requests outside development.
- `users.id` is a UUID primary key. `policies.owner_user_id` references it.
  `seed_dev.py` accepts `SUPABASE_AUTH_USER_ID` and refuses to reuse a
  same-email user whose ID differs, so the existing identity model can use the
  Supabase subject directly.
- The user reports that screenshots confirm the existing test account's
  Supabase Auth ID matches its application `users.id`. The policy's
  `owner_user_id`, active status, and exact Vercel origin were subsequently
  reported as confirmed in Stage 0.
- The policy and conversation services already enforce ownership. A
  successful first chat persists a conversation, user and assistant messages,
  AI-run metadata, and evidence-source rows when evidence is present.
- The frontend currently has no shared authenticated API client or policy
  selection. It posts to `/chat` without a bearer token and stores the
  returned conversation ID only in page state.
- The reference frontend reads the Supabase session at request time and adds
  a bearer header. Its backend uses JWKS verification, but its `/api/auth/me`
  returns an Auth identity rather than resolving the target project's
  application `User`; its fixed ES256 assumption must not be copied blindly.
- The target backend CORS middleware has an explicit local/Vercel allowlist.
  `FRONTEND_URL` exists in settings but is not currently used by that
  middleware. Stage 0 is reported complete; Stage 5 will test the confirmed
  deployed browser origin.

## Goals

- Preserve the configured development-only identity path for local work.
- In deployed environments, require a valid Supabase access token; never fall
  back to a configured demo identity.
- Resolve the verified token subject (`sub`) to an active application `User`
  by UUID. Use the database user as the source for `/api/users/me`; do not
  authorize by email or user-editable metadata.
- Reuse the existing `/api/users/me`, `/api/policies`, and `/chat` contracts.
- Add one shared frontend API client that reads the current Supabase session
  when a request is made, attaches its bearer token, and exposes useful,
  non-sensitive API/network errors.
- Load owned policies, let the user select the policy for a new conversation,
  display a useful empty state when none are available, and prevent a first
  chat send without a selected policy.
- Send the selected `policy_id` for the first turn and the returned
  `conversation_id` for follow-up turns. Display answers and actionable
  errors without exposing internal exception details.
- Verify one successful real chat request in the deployed environment,
  including the CORS origin and expected database records.

## Non-goals

- No public registration, password reset, generated accounts, or policy
  generation. Do not create an Auth user from the application.
- No new user/policy schema, identity-mapping table, or migration if the
  existing application user and policy already use the matching UUID.
- No FastAPI login/refresh proxy; the browser continues to sign in directly
  with Supabase JS.
- No route guard, conversation-ID URL, history list, or loading/reopening old
  conversations in this milestone; those can be a later PR.
- No account signup or per-account synthetic-policy creation in this
  milestone. Decide the onboarding design before adding either.
- No changes to the AI/RAG answer pipeline or database persistence semantics.
- No service-role key, JWT signing secret, access token, password, or private
  chat content in frontend code, logs, test fixtures, or this design.

## Approaches

### 1. Preserve the deployed Supabase signing mode — chosen

Stage 0 confirmed an ES256 access token. Validate it locally against the
project's JWKS with a maintained JWT library and an explicit `ES256`
algorithm allowlist, then resolve the verified subject to the application
`User`. No signing-key change or per-request Auth-server validation is needed.

### 2. Use legacy HS256 validation

For a project still using HS256, Supabase recommends Auth-server validation
rather than verifying with the shared signing secret. This project is
confirmed as ES256, so the HS256 path is not part of this milestone.

## Design details

### Backend identity and application-user lookup

- Keep development behavior isolated to `ENVIRONMENT=development` and retain
  its current server-configured user lookup.
- For every non-development environment, require an Authorization bearer
  token. Validate the ES256 signature via the configured Supabase project's
  JWKS, plus issuer, audience, expiry, not-before when present, and a valid
  UUID subject.
- Derive the issuer/JWKS URL from the configured Supabase project URL.
  Respect JWKS cache/key-rotation guidance and refresh keys safely. Do not
  trust the token's algorithm choice without an `ES256` allowlist.
- Query the existing app user by `User.id == sub`, require `status == ACTIVE`,
  and use that `User` for `/api/users/me`, policy ownership, and chat ownership.
  Missing, disabled, malformed, or invalid identities fail closed without
  revealing whether another account exists.
- Keep policy and conversation ownership checks in their existing services.
  Never accept a client-supplied `user_id`.
- Distinguish invalid credentials from verifier unavailability: invalid
  credentials are unauthorized; a temporary key/Auth service outage must not
  be silently treated as a valid or development identity.

### Test-account and synthetic-policy data

- Before deployment, perform a read-only check that the signed-in test
  account is active and that the expected synthetic policy's
  `owner_user_id` is the same UUID as the Auth user and application user.
  The user reports screenshot evidence for the Auth-user/application-user ID
  match; verify the remaining status and policy-owner relationship.
- Reuse the existing row/policy if present. If either is absent or mismatched,
  stop and ask before changing deployed data. If seeding is approved, use the
  existing seed path with the explicit Auth UUID; do not add registration or
  runtime policy creation.
- No database schema change is expected for this mapping.

### Frontend API and policy flow

- Add a shared transport helper under `ui/src/lib/` and use the existing
  `VITE_API_URL`. It reads `supabase.auth.getSession()` per request, handles
  missing Supabase configuration/session and session-read errors, and adds
  `Authorization: Bearer <access_token>` without logging the token.
- Represent non-2xx responses with a typed error carrying safe status/detail
  information. Callers map common cases such as 401, unavailable service,
  missing policy, network failure, and CORS failure to useful UI messages;
  never render raw traces or arbitrary server exception text.
- Add typed API functions for `/api/users/me` and `/api/policies` first. Use
  `/api/users/me` as the first authenticated smoke check before enabling the
  policy/chat flow.
- Show the returned owned policy choices. Proposed default: preselect the
  sole policy; require an explicit choice if multiple policies exist; if no
  policy is returned, explain that chat is unavailable rather than generating
  a policy. The user can change the policy before the first turn. A
  conversation remains bound to its original policy. Persist the selected
  policy ID after the first successful turn so a later policy-list refresh does
  not clear the conversation's policy.
- During Stage 3, keep the chat composer disabled even when policies are
  loaded and a selection is made. Enable sending only in Stage 4, once the
  selected `policy_id` is included in the first-turn request; this avoids the
  existing development fallback silently binding a conversation to a
  different demo policy.
- Keep chat requests at the existing `/chat` path and response shape. A new
  conversation sends `{ message, policy_id }`; a follow-up sends
  `{ message, conversation_id }` using the ID from the previous response. Do
  not send both identifiers.
- Do not automatically retry chat requests. If an ambiguous request fails,
  keep the composer available for an explicit user submission but show a safe
  warning that the message may already have been saved. For a first-turn
  failure, another send may create a second conversation; for a follow-up
  failure, another send may duplicate the message in the same conversation.
  Stage 5 must inspect partial records before any live retry.
- Preserve the existing route table and page-level chat state unless a
  focused implementation need requires a small change. Do not add a route
  guard or conversation history as part of this integration.

### CORS and deployment configuration

- Keep CORS restricted to explicit frontend origins; do not use `*`.
- Verify the actual deployed frontend's `Origin` against the backend
  allowlist. If configuration needs to change, make the allowed origins
  explicit deployment configuration and retain only necessary local origins
  in development.
- Configure the backend with the Supabase project URL and
  `SUPABASE_JWT_AUDIENCE=authenticated`. Configure the frontend with its API
  URL and existing public Supabase URL/publishable key. Keep database and LLM
  credentials server-side.
- Do not enable the development identity in staging or production.

## Gated checkpoints

Each stage is independently reviewable. After implementing and verifying a
stage, show its diff and results, then pause for explicit user approval before
starting the next one.

| Stage | Scope | Done when |
| --- | --- | --- |
| **0. Read-only preflight** | Confirm Supabase signing mode, the test user's active status, that the policy belongs to that user, and the exact Vercel origin to test. | **Reported complete by the user.** The token header showed ES256; no deployed data is changed. |
| **1. Backend identity** | Validate production Supabase tokens, resolve `sub` to the active application user, and keep the development identity limited to `ENVIRONMENT=development`. | `/api/users/me` accepts a valid test-user token and rejects missing or invalid tokens. Existing development-identity tests still pass. |
| **2. Frontend API connection** | Add the shared token-aware API helper and call only `/api/users/me`. Leave chat UI behavior and requests unchanged. | The signed-in frontend successfully displays or confirms the current application user. |
| **3. Policy loading** | Fetch `/api/policies`; handle zero, one, or multiple policies and require a selection when needed. | The UI offers only policies owned by the signed-in user and disables chat when none are available. |
| **4. One chat flow** | Send `policy_id` on the first turn and the returned `conversation_id` on follow-up turns; show the answer and useful errors. Do not add a history list or old-conversation reopening. | One conversation works end to end. |
| **5. Deployed acceptance** | Check the selected Vercel origin, CORS, environment settings, and one deliberate live chat request; inspect resulting database records read-only. | The deployed test account gets an answer and the expected user, policy, conversation, and message records are linked correctly. |

### Stage-specific verification

- **Stage 0:** inspect configuration and data read-only; do not share passwords,
  tokens, database credentials, or raw private data in chat. If the user/policy
  relationship is missing or mismatched, stop and request direction before
  seeding or editing deployed data.
- **Stage 1:** cover valid, missing, invalid, expired, wrong-issuer/audience,
  malformed-subject, inactive/missing-user, verifier-outage, and development
  cases in backend tests. Keep all existing policy/conversation ownership
  checks.
- **Stage 2:** test request-time Supabase session lookup, bearer header,
  API/network errors, and missing session/config. Do not add policy or chat
  requests in this stage.
- **Stage 3:** test loading, empty, single-policy, multi-policy, and error
  states. A sole policy may be preselected; multiple policies require an
  explicit choice; no policy means chat cannot be sent. Do not send chat from
  this stage, even after selection; Stage 4 adds the policy-bound request.
- **Stage 4:** test both request shapes, safe failure messaging, manual
  first-turn and follow-up failure behavior, and account changes that clear
  page-local chat state and ignore late responses from the previous account.
  Test a policy-list refresh that adds a second policy after a sole-policy
  conversation starts; the original policy must remain selected for follow-ups.
  Verify the backend's existing ownership checks remain in force. Do not add
  automatic retries.
- **Stage 5:** sign in to the existing test account from the confirmed Vercel
  origin, verify `/api/users/me` and `/api/policies`, and make one intentional
  first-turn live chat request. Confirm the conversation is bound to the
  expected user and policy and that the expected user/assistant messages were
  persisted. Also inspect the current chat service's AI-run/evidence records
  when applicable. Check CORS for that exact origin; do not capture or share
  bearer tokens.

Conversation creation and message persistence are verified in Stage 5. The
history list and loading/reopening existing conversations are deliberately
deferred to a later PR.

## Risks and verification limits

- Stage 0 facts (ES256 signing, active test user, matching user/policy
  ownership, and exact browser origin) are user-reported; Stage 5 live
  acceptance remains pending.
- The current chat service commits its conversation and user message before
  answer generation. A failed real model call can therefore leave partial
  records. This milestone verifies a successful path and does not redesign
  transactionality or add chat idempotency; any failed request must be
  inspected before retrying.
- Automated JWT/client tests do not replace the live deployed check. The live
  request uses the existing synthetic test account and may incur normal model
  costs.
- CORS allows a browser origin; it does not authenticate or authorize a user.
