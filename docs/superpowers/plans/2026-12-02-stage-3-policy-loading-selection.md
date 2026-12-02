# Stage 3 Policy Loading and Selection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Load only the signed-in user's owned policies, support zero/one/many policy states, and keep chat sending disabled until Stage 4 sends the selected policy.

**Architecture:** Add a typed `/api/policies` function using the existing bearer API client and an account-scoped React Query hook enabled only after `/api/users/me` succeeds. Keep the selected policy as page-local UI state in `ChatPage`; do not store server data in Zustand. The approved design was amended to keep chat sending disabled until Stage 4 wires `policy_id` into the first chat request.

**Tech Stack:** React, TypeScript, TanStack React Query, Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-01-authenticated-api-chat-integration-design.md` — Stage 3 only.

## Global Constraints

- Read policies only through authenticated `GET /api/policies`; the backend returns policies owned by the verified current user.
- Do not accept or send a client-chosen `user_id`; do not add policy generation, registration, onboarding, or database changes.
- Enable the policy query only after the account-scoped `/api/users/me` query succeeds.
- Preselect a sole policy; require an explicit choice among multiple policies; never silently choose the first of several.
- If no policies are returned, explain that chat is unavailable and disable the composer.
- Keep chat sending disabled throughout Stage 3, even after a policy is selected. Stage 4 will send `policy_id` on the first turn.
- Do not change `ui/src/api/chat.ts`, `sendMessage`, chat request payloads, route guards, or conversation history.
- Keep policy server state in React Query and selection state local to the chat page.
- Show safe, retryable API errors; never render backend response details or expose tokens.
- Use synthetic sessions in tests. Do not use or log any real Supabase token.
- Show the Stage 3 diff and verification, then pause for user approval; do not push.

## Review Focus

- Signed-out, session-checking, or unverified users make no `/api/policies` request — test auth and `/api/users/me` failure gating.
- A pending `/api/policies` request shows a loading status and disabled composer — test with a held response.
- An empty list shows an unavailable state and disables both the input and Send — test the empty response.
- A sole policy is preselected, while multiple policies start with no selection — test one- and multi-policy responses.
- A policy API failure does not expose backend details and can be retried — test a safe error followed by a successful retry.
- Changing Supabase accounts cannot carry the previous account's selection into the new account — test an account switch with different policy lists.
- A selected policy still cannot send chat in Stage 3 — test the composer and assert `sendMessage` is not called.

---

### Task 1: Fetch policies and implement policy-selection states

**Files:**
- Create: `ui/src/api/policies.ts`
- Create: `ui/src/hooks/auth/use-policies.ts`
- Modify: `ui/src/api/index.ts`
- Modify: `ui/src/hooks/auth/index.ts`
- Modify: `ui/src/pages/chat/ChatPage.tsx`
- Modify: `ui/src/app/App.test.tsx`

**Interfaces:**
- `ApiPolicy`: the display fields from `PolicyResponse`: `id: string`, `policy_number: string`, `policy_status: string`, `start_date: string`, and `end_date: string`.
- `getPolicies(signal?: AbortSignal): Promise<ApiPolicy[]>` calls only `GET /api/policies` through `apiRequest`.
- `usePolicies(): UseQueryResult<ApiPolicy[], ApiError>` returns a React Query result keyed by `["policies", authUserId]`, has `retry: false`, and is enabled only when the Supabase auth state is authenticated with an ID and that account's `useCurrentUser()` query succeeded.
- Policy choice state is page-local and account-scoped. One policy is selected automatically; multiple policies require an explicit selection.

- [x] **Step 1: Write the Stage 3 app integration tests**

Extend `App.test.tsx` with synthetic API responses. Cover:

- `/api/policies` is called with GET and the current bearer token only after `/api/users/me` succeeds;
- a `/api/users/me` error prevents the policy request;
- the existing signed-out and session-checking route tests still make no backend request, and the composer is disabled in both states;
- a pending `/api/policies` response displays the loading status and keeps the composer disabled until the response resolves;
- an empty policy list explains the unavailable state and disables the chat input and Send;
- one policy is displayed as preselected; multiple policies show a blank prompt until the user chooses one;
- after any choice, chat input and Send remain disabled, and `sendMessage` is not called in Stage 3;
- a policy API error displays safe text and its retry action retries `/api/policies`;
- changing accounts clears the prior account's multi-policy selection.

- [x] **Step 2: Run the focused tests and verify RED**

From `ui/`, run:

```bash
npm test -- src/app/App.test.tsx
```

Expected: the new policy-flow tests fail because the current page neither requests `/api/policies` nor renders policy-selection states.

- [x] **Step 3: Add the typed policy API and gated query**

Implement `ApiPolicy` and `getPolicies(signal?)` in `ui/src/api/policies.ts`; export the function from the API barrel. Implement `usePolicies()` in `ui/src/hooks/auth/use-policies.ts`, using the auth user ID in the query key, `useCurrentUser().isSuccess` as a prerequisite, the query `AbortSignal`, and `retry: false`. Export the hook from the auth hooks barrel.

- [x] **Step 4: Add policy loading, selection, and Stage 3 sending gate**

Update `ChatPage.tsx` to render loading, error/retry, empty, single-policy, and multi-policy states. Keep choices limited to the API response. Scope an explicit choice to the current Supabase user so it cannot survive an account switch. Keep the input and Send disabled until Stage 4; do not modify `sendMessage` or its request shape.

- [x] **Step 5: Run focused tests and verify GREEN**

From `ui/`, run:

```bash
npm test -- src/app/App.test.tsx
```

Expected: policy states, account scoping, the disabled composer, and existing Stage 2 current-user/chat-preservation tests all pass.

### Task 2: Record the Stage 3 boundary and verify the UI

**Files:**
- Modify: `docs/knowledge/frontend-architecture.md`
- Modify: `docs/knowledge/frontend-patterns.md`
- Modify: `docs/knowledge/decisions.md`

- [x] **Step 1: Update frontend architecture and patterns**

Document `ui/src/api/policies.ts` and `ui/src/hooks/auth/use-policies.ts`, the `/api/users/me` prerequisite, React Query ownership of policy data, page-local selection, and the Stage 3 rule that chat sending remains disabled until the Stage 4 request change.

- [x] **Step 2: Record the approved decision**

Add a scoped decision recording the one/many/zero policy behavior and the user's choice to prevent sending until the selected `policy_id` is wired into Stage 4.

- [x] **Step 3: Run full Stage 3 verification**

From `ui/`, run:

```bash
npm test
npm run lint
npm run build
```

From the repository root, run:

```bash
git diff --check
```

Expected: all UI tests, lint, and build pass; whitespace check reports no errors. The existing Vite chunk-size warning may remain.

- [x] **Step 4: Stage 3 handoff**

Show the Stage 3 diff and verification results, then pause for explicit user review before Stage 4. Do not commit until the user approves this stage; do not push.
