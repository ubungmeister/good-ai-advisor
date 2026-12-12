# Good AI Advisor

**An evidence-grounded AI assistant for travel insurance.**

Good AI Advisor is a portfolio and research prototype that helps a policyholder understand **what they purchased** and **what the applicable insurance terms say**. It combines structured contract data with hybrid retrieval over policy documents, then checks generated answers against the evidence before returning them.

> **Scope:** Technical demonstration using synthetic customer data. Not insurance advice or a production-ready insurance system.

## Why this project exists

Consider a customer asking:

> **“My baggage was stolen from a car. Am I covered?”**

A generic chatbot could give a confident but incorrect answer. To respond responsibly, this assistant must establish three different things:

1. **Customer-specific facts:** Does this policy include baggage coverage? What are its dates and limits?
2. **Contractual conditions:** What do the relevant insurance terms say about theft from a vehicle, storage, and exclusions?
3. **Evidence sufficiency:** Is there enough information about this particular incident to give a definite answer, or should the assistant ask for details?

This is why the project separates **intent understanding**, **controlled data access**, **document retrieval**, **answer generation**, and **independent answer validation**. Each layer has one responsibility; the LLM does not choose arbitrary database queries or decide which services it may access.

## System architecture

```mermaid
flowchart TD
    UI["React chat client"] --> API["FastAPI / ChatService"]
    API --> ENTRY["Safety check + intent planning"]
    ENTRY -->|Critical situation| CRITICAL["Critical response flow"]
    ENTRY -->|Normal request| ROUTER["Deterministic task routing"]
    ROUTER --> POLICY["PolicyService: purchased contract facts"]
    ROUTER --> RAG["Hybrid RAG: official policy terms"]
    DB[("PostgreSQL + pgvector")] --> POLICY
    DB --> RAG
    POLICY --> EVIDENCE["Evidence / context assembly"]
    RAG --> EVIDENCE
    EVIDENCE --> GENERATE["Model A: answer generation"]
    GENERATE --> VERIFY["Model B + deterministic checks"]
    VERIFY -->|Pass| ANSWER["Customer-facing answer"]
    VERIFY -->|Fail| FALLBACK["One correction attempt or safe fallback"]
    FALLBACK --> ANSWER
    CRITICAL --> ANSWER
    ANSWER --> UI
```

**The main design principle:** AI interprets a question; backend rules control execution; trusted sources provide evidence; a separate validation step decides whether generated claims are supported.

There are deliberate shortcuts. A broad **recorded-policy overview** can be rendered from validated contract facts using a deterministic template, without answer-generation or semantic-validation calls. A clarification or critical situation may also terminate the ordinary flow early. The diagram above describes the normal **generated-answer path**, not every possible branch.

### Why the components are separate

| Layer | Responsibility |
| --- | --- |
| Safety classifier + router | Recognize critical situations and select a controlled response path; **not** authentication or authorization. |
| Query planner | Identify user intent and produce typed tasks. |
| Task router | Deterministically map tasks to approved sources; the LLM cannot freely execute tools. |
| PolicyService | Read the customer's own contract, coverages, dates, options, and limits after ownership checks. |
| RetrievalService | Find relevant conditions and exclusions in version-scoped insurance documentation. |
| Model A | Explain retrieved evidence and structured policy facts in natural language. |
| Model B + backend guards | Check material claims against source evidence; accept, regenerate once, or use a safe fallback. |

**Examples of routing:**

| Customer question | Required evidence |
| --- | --- |
| “When does my insurance expire?” | **POLICY** — the recorded end date. |
| “What documents are needed for a baggage claim?” | **RETRIEVAL** — claim procedures in the policy terms. |
| “Is theft of baggage from my car covered?” | **POLICY + RETRIEVAL** — purchased coverage **and** applicable conditions. |

## How the RAG retrieval works

```text
User question
    ├─ E5 semantic search + pgvector       (top 20)
    ├─ Original lexical search + pg_trgm   (top 20)
    └─ Stanza-assisted lexical search      (top 20)
                    ↓
             RRF rank fusion
                    ↓
         Up to 12 protected candidates
                    ↓
          CrossEncoder reranking
                    ↓
        Top 5 chunks + source metadata
```

Document ingestion is separate from chat: policy text is split into **article-preserving, token-bounded chunks**, embedded, and saved in PostgreSQL. At request time the system embeds the **question**, retrieves and reranks already-indexed chunks, and limits retrieval to the relevant **product version**.

For the complete implementation and experimental history, see [retrieval pipeline notes](server/docs/retrieval-pipeline.md). Some sections document earlier experiments rather than the latest runtime settings; the source code is authoritative for current configuration.

## An example request, end to end

For **“My baggage was stolen from a car. Am I covered?”**:

1. Safety and intent processing classify the request as a **coverage check**.
2. The backend retrieves the user's purchased baggage coverage and applicable contract dates.
3. Hybrid RAG retrieves relevant vehicle-theft conditions from the policy documents.
4. Model A receives those facts and excerpts. It should **not** infer eligibility just because a baggage option was purchased.
5. Model B checks factual claims against the same trusted source results, while backend guards enforce structural rules.
6. If facts such as the theft date or how the baggage was secured are missing, the answer should state the uncertainty and request the missing details instead of guaranteeing reimbursement.

See [detailed runtime flow](server/docs/architecture/ai_insurance_advisor_runtime_flow.md) and [response validation design](server/docs/architecture/response-validator-architecture-current.md) for class-level details. Those documents include historical design discussion; the high-level description here reflects the current intended behavior.

## Evaluation and performance

The project includes a **26-question Czech retrieval evaluation** with article-level reference labels, plus a separate **22-scenario AI evaluation dataset** for chat behavior and validator decisions.

| Metric | Reported local retrieval run (26 questions) |
| --- | ---: |
| Hit@1 | 69.23% (18/26) |
| Hit@3 | 84.62% (22/26) |
| Hit@5 | 100% (26/26) |
| Mean reciprocal rank (MRR) | 0.8038 |

These are results from one locally reported evaluation run, **not** an independently reproduced or production accuracy claim. They measure whether at least one expected **article** is retrieved; they do not prove that all required insurance conditions are present or that the final answer is correct. The reported retrieval time for one query was **1.315 seconds**; it is not the mean across the dataset or the full chat response time.

Run the evaluation from `server`:

```powershell
python -m scripts.run_retrieval_eval
python -m scripts.test_retrieval_latency
python -m scripts.run_ai_eval --check
```

Read [interactive chat latency](server/docs/chat-latency.md) for measured request scenarios and the distinction between template and generated-answer paths.

## Security and project boundaries

The backend validates Supabase ES256 bearer tokens outside development and resolves the verified subject to an active application user. In explicit `ENVIRONMENT=development`, the server still selects a configured synthetic user; the client cannot supply arbitrary user identity. Policy and conversation ownership checks are enforced. Deployed environment configuration and full live-path verification are still pending; this remains a synthetic-data prototype, not a production-ready insurance system.

The assistant also applies separate **AI-safety controls**: critical-situation routing, source-grounding validation, controlled retries, and safe fallback responses. These are **not substitutes for** authentication, authorization, privacy controls, or security testing. Runtime diagnostics avoid printing message content and other sensitive response data; deployment access-log configuration remains a separate concern.

Further security work includes threat modeling, prompt-injection tests, privacy
and retention policies, and broader operational monitoring. Live deployed
Supabase/API acceptance remains pending as noted above. This repository should be
used with **synthetic data only**.

## Chat history, drafts, and request contract

The backend database is authoritative for sent conversations and messages. The
browser persists only unsent composer drafts in the current tab.

| State | Owner |
| --- | --- |
| Supabase session | Supabase JS; shared auth status/user in the Zustand auth store |
| Active composer fields and validation | React Hook Form in `ChatForm` |
| Unsent text and new-chat policy choice | Account/slot-scoped Zustand draft slice in `sessionStorage` |
| Conversation list and transcript detail | FastAPI reads cached by React Query |
| Active saved conversation | URL UUID route |
| Send status, errors, offline guard, and abort/account checks | `useSendChatMessage` React Query mutation |
| Sent messages and conversation-policy binding | Backend database |

`/` resumes a new-chat draft if one exists, otherwise opens the most recently
active saved conversation, or redirects to `/chat/new`. `/chat/new` does not
create a conversation until Send. For a signed-in account,
`/chat/{conversation_id}` loads that exact UUID; missing, foreign, or malformed
IDs show an unavailable state and never fall back to another conversation. The
history list and transcript come from `GET /api/conversations` and
`GET /api/conversations/{conversation_id}`.
History sorts by latest message activity (creation time for empty threads);
messages in a detail response are chronological.
For Vercel, set the UI project's root directory to `ui/` so `ui/vercel.json`
rewrites direct chat-route loads and refreshes to the SPA entry point.

For `POST /chat`, a first turn sends `{message, policy_id}` using a policy
returned by `GET /api/policies`; a follow-up sends only
`{message, conversation_id}` for the current route. The backend enforces
ownership and rejects both identifiers. Outside `ENVIRONMENT=development`,
exactly one identifier is required. In development, omitting both is permitted
only when the server has a valid `DEV_POLICY_ID`; the server also resolves the
synthetic user from `DEV_USER_ID`. The UI never submits a user ID, and its normal
first-turn flow still selects an owned policy.

`useSendChatMessage` refreshes account-scoped history/detail reads after a send
settles, including failures, so a partially persisted turn can appear without
replaying the POST. Chat sends are not automatically retried or queued while
offline. An ambiguous failure warns that the message may already be saved; draft
persistence does not duplicate that attempted message.

## Data model

For a navigable ERD grouped by policy/catalogue, retrieval documents, and chat evidence, see [Data model ERD](server/docs/DATA_MODEL_ERD.md).

The PostgreSQL schema models users, insured people, policies, coverages, selected options, product/document versions, document chunks, and conversations.

<img width="1536" height="1024" alt="Good AI Advisor entity-relationship diagram" src="https://github.com/user-attachments/assets/37e5dd9c-b6b9-4778-9c85-8be8970846b9" />

## Tech stack

- **Frontend:** React, TypeScript, Vite
- **Backend:** Python, FastAPI, SQLAlchemy, Alembic, Pydantic
- **Data and retrieval:** PostgreSQL, pgvector, `pg_trgm`, multilingual E5, Stanza, CrossEncoder
- **LLM providers:** Groq or Gemini (configurable)
- **Testing and infrastructure:** pytest, Docker Compose

## Repository layout

```text
good-ai-advisor/
├── server/
│   ├── app/                 # API, domain services, models and repositories
│   ├── data/                # Synthetic fixtures, policy material and eval datasets
│   ├── docs/                # Detailed architecture and experiment notes
│   ├── migrations/          # Alembic migrations
│   ├── scripts/             # Ingestion, seeding and evaluation
│   └── tests/               # Backend tests
├── ui/                      # React client
├── docker-compose.yml      # Local PostgreSQL + pgvector
└── README.md
```

## Run locally

**Prerequisites:** Python 3.11+, Node.js 20+, Docker Desktop, a configured Groq or Gemini API key, and an existing Supabase Auth test account for using the signed-in UI.

1. Start PostgreSQL from the repository root:

   ```powershell
   docker compose up -d
   ```

2. Configure the API from `server`:

   ```powershell
   cd server
   Copy-Item .env.example .env
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements-dev.txt
   alembic upgrade head
   python -m scripts.seed_dev
   ```

   In `server/.env`, set `ENVIRONMENT=development`, `LLM_PROVIDER=groq` or `LLM_PROVIDER=gemini`, and the matching provider API key. Copy `DEV_USER_ID` and `DEV_POLICY_ID` printed by seeding into `.env`. The demo identity is not authentication and must never be used with real customer data.

3. Prepare and index the insurance documents:

   ```powershell
   python -m scripts.validate_chunking
   python -m scripts.ingest_vpp_cp_2021
   python -m scripts.check_demo_setup
   ```

   Ingestion processes the included structured JSON derived from the source policy PDF. Re-ingestion **replaces existing chunks** for the chosen document; use a disposable development database when experimenting. If you have multiple versions, specify `--product-version-id <UUID>` where required.

4. Start the backend:

   ```powershell
   uvicorn app.main:app --reload
   ```

   API: `http://localhost:8000` · OpenAPI docs: `http://localhost:8000/docs`.

5. Start the frontend from the repository root in a separate terminal:

   ```powershell
   cd ui
   Copy-Item .env.example .env
   npm install
   npm run dev
   ```

   Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `ui/.env`, then open `http://localhost:5173` and sign in with the existing test account. The development backend resolves `DEV_USER_ID`; the UI does **not** choose a user identity. The optional no-target `DEV_POLICY_ID` fallback applies to development API requests that omit both chat identifiers, not the normal UI first-turn flow.

**Run tests** from `server`:

```powershell
python -m pytest tests app
```

Use the maintained `tests/` and `app/` suite roots; bare `pytest` also collects
CLI utilities under `scripts/test_*.py`, which are not part of this suite. The
seeded database integration test requires a properly initialized local
database. For a reproducibility check, test migrations, seed data and ingestion
on a fresh demo database, not only on an already populated one.

## Current limitations and planned improvements

- Deployed Supabase auth configuration and full live authentication/API verification are still pending, along with broader deployment hardening.
- Retrieval evaluation uses a small, article-labelled dataset; independent label review and end-to-end answer-quality evaluation are still needed.
- A hosted demo, automated CI and broader integration/security tests remain future work.

This project prioritizes **traceable evidence, explicit backend decisions and honest uncertainty** over producing a confident answer for every question.

