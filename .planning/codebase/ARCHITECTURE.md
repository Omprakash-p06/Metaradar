---
last_mapped_commit: 6ae5eed54790f275b48bebadf43b28acbb305bb6
last_mapped_at: 2026-12-03
---
<!-- refreshed: 2026-12-03 -->

# Architecture

**Analysis Date:** 2026-12-03

## System Overview

```text
┌──────────────────────────────────────────────────────────────────────────┐
│  Frontend — Next.js 16 App Router (React 19, TypeScript, Tailwind 4)      │
│  frontend/app/layout.tsx → providers (Theme, Auth)                       │
│  frontend/app/page.tsx (redirect /login)                                 │
│  frontend/app/[section]/page.tsx  ← switch-router to workspaces          │
│  frontend/components/metaradar.tsx (Shell + pages, 3140 lines)           │
│  frontend/components/<feature>/*.tsx (SignalList, workspaces, widgets)   │
│  frontend/lib/api.ts (apiFetch, CSRF, cold-start retry)                  │
└───────────────────────────────┬──────────────────────────────────────────┘
                                │ HTTPS + cookie session + X-CSRF-Token
                                ▼
┌──────────────────────────────────────────────────────────────────────────┐
│  API Layer — FastAPI (backend/app/api/)                                  │
│  v1/endpoints/{health,auth,signals,intelligence,registry,observability,  │
│                cache,pipeline,ingestion,search,feedback}.py              │
│  deps.py: get_current_user / require_role / require_csrf / rate limits   │
│  schemas/: Pydantic v2 response models (contract source w/ frontend)     │
└───────┬───────────────────────┬───────────────────────┬──────────────────┘
        │                       │                       │
        ▼                       ▼                       ▼
┌─────────────────┐  ┌──────────────────────┐  ┌──────────────────────────┐
│ Services        │  │ LangGraph Pipeline   │  │ Connectors (ingest)      │
│ backend/app/    │  │ backend/app/workflows│  │ backend/app/connectors/  │
│ services/       │  │ graph.py (11 nodes)  │  │ ALL_CONNECTORS registry  │
│ scoring, routing│  │ runner.py (persist)  │  │ base.SourceConnector     │
│ calibration,    │  │ state.MetaRadarState │  │ → raw_signals_bronze     │
│ vector_query,   │  │ nodes/*.py           │  └────────────┬─────────────┘
│ embeddings, pii │  └──────────┬───────────┘               │
└───────┬─────────┘             │                           │
        │                       ▼                           │
        │        ┌──────────────────────────────────┐       │
        └───────►│ PostgreSQL 16 + pgvector          │◄──────┘
                 │ bronze: raw_signals_bronze       │
                 │ silver: signals (+embedding col) │
                 │ gold:   developments, confluences│
                 │ audit_log (append-only, blocked   │
                 │   UPDATE/DELETE via ORM events)  │
                 └──────────────────────────────────┘
                          ▲
┌─────────────────────────┴────────────────────────────────────────────┐
│ Providers — backend/app/providers/  ProviderFactory fallback chain:  │
│ local Gemma → Gemini → Grok → BART degraded (summarize-only)         │
│ privacy gate: PII/PHI scrub (services/pii.py) before any cloud call  │
└──────────────────────────────────────────────────────────────────────┘
```

## Component Responsibilities

| Component | Responsibility | File |
|-----------|----------------|------|
| FastAPI app | Router wiring, middleware order, global exception handler, lifespan (seed + scheduler start) | `backend/app/main.py` |
| API dependencies | Session auth, RBAC factory, session-bound CSRF, origin checks, rate limits | `backend/app/api/deps.py` |
| Endpoint modules | HTTP handlers + `response_model` contract | `backend/app/api/v1/endpoints/*.py` |
| Pydantic schemas | Request/response contract mirrored by `frontend/types/api.ts` | `backend/app/schemas/` |
| LangGraph graph | Builds/compiles the 11-node linear StateGraph | `backend/app/workflows/graph.py` |
| Pipeline runner | Run orchestration, `PipelineRun` lifecycle, bronze→silver→gold persistence | `backend/app/workflows/runner.py` |
| Graph state | TypedDict + channel reducers (`operator.add`, `replace_list`, `merge_dicts`) | `backend/app/workflows/state.py` |
| Nodes | One function per stage, returns partial state delta | `backend/app/workflows/nodes/*.py` |
| Domain services | Scoring, routing, calibration, confluence, dedup, embeddings, vector search, PII scrub | `backend/app/services/*.py` |
| Connectors | Source adapters (PubMed, CT.gov, FDA, EMA, NewsAPI, 4 RSS) → bronze table | `backend/app/connectors/*.py` |
| LLM providers | Capability/privacy-gated generation with fallback chain | `backend/app/providers/*.py` |
| Scheduler | Per-connector asyncio tasks, jitter/backoff, PG advisory locks, triggers pipeline only on new data | `backend/app/services/scheduler.py` |
| ORM models | SQLAlchemy 2.0 declarative tables incl. WORM audit events | `backend/app/models/__init__.py`, `backend/app/models/auth.py` |
| DB session | Async engine, `get_db` yield-session, advisory lock helpers | `backend/app/db/session.py` |
| Frontend shell | App chrome, nav, health polling, ⌘K search, manual ingest | `frontend/components/metaradar.tsx` (`Shell`) |
| Frontend API client | `apiFetch` with CSRF attach, cold-start retry, `ApiError` mapping | `frontend/lib/api.ts`, `frontend/lib/errors.ts` |
| Live data hook | Visibility-aware polling with AbortController dedupe | `frontend/lib/hooks.ts` (`useLiveData`) |
| Auth context | Login/demo-login/logout, role, route guard | `frontend/context/AuthContext.tsx` |
| Contract types | TS mirror of Pydantic schemas | `frontend/types/api.ts` |
| Mappers | Raw payload → UI `Signal`, text sanitization | `frontend/lib/mappers.ts` |

## Pattern Overview

**Overall:** Layered monorepo with a medallion (bronze→silver→gold) data pipeline and a LangGraph orchestration core.

**Key Characteristics:**
- Two deployable services (`backend/` FastAPI, `frontend/` Next.js) in one repo, contract-synced via `contracts/openapi.json`.
- Ingestion decoupled from intelligence: connectors only write `raw_signals_bronze`; `PipelineRunner` promotes unpromoted bronze rows through the graph.
- Linear state-machine pipeline (no conditional edges) — every stage always runs; failures accumulate in `state["errors"]` instead of aborting.
- Singleton service instances exported at module bottom (`embedding_service`, `priority_scorer`, `vector_query_service`, `provider_factory`).
- Deterministic-first design: priority scoring, routing, fingerprints, and action suggestions are computed in application code; LLMs only fill narrative fields.

## Layers

**API layer (`backend/app/api/`):**
- Purpose: HTTP contract, auth/RBAC/CSRF enforcement, validation.
- Location: `backend/app/api/v1/endpoints/`, shared deps in `backend/app/api/deps.py`.
- Contains: routers with `response_model`, Pydantic request models defined locally in some modules (e.g. `search.py` `SearchRequest`).
- Depends on: `app.db.session.get_db`, `app.models`, `app.schemas`, `app.services`, `app.workflows.runner`.
- Used by: `backend/app/main.py` router registration.

**Workflow layer (`backend/app/workflows/`):**
- Purpose: 11-node intelligence pipeline orchestration.
- Location: `graph.py` (wiring), `state.py` (contract), `runner.py` (DB lifecycle), `nodes/` (stages).
- Contains: `node_ingest → node_validate → node_embed → node_nlp_extract → node_ontology_enrich → node_confluence → node_lifecycle → node_redteam → node_missing_signal → node_synthesize → node_calibrate → END`.
- Depends on: services, providers, models.
- Used by: `pipeline.py` endpoint, `ingestion.py` `/ingestion/sync-live`, `services/scheduler.py`.

**Service layer (`backend/app/services/`):**
- Purpose: reusable domain logic shared by nodes and endpoints.
- Location: `backend/app/services/`.
- Contains: `scoring.py`, `routing.py`, `calibration.py`, `confluence.py`, `deduplication.py`, `embeddings.py`, `vector_query.py`, `redteam.py`, `authority.py`, `relevance.py`, `pii.py`, `provenance_urls.py`, `source_independence.py`, `ingestion.py`, `auth_service.py`, `scheduler.py`.
- Depends on: models, providers, config.
- Used by: nodes and endpoints both (one contract, two consumers — see `search.py` docstring).

**Ingestion layer (`backend/app/connectors/`):**
- Purpose: fetch from public sources into bronze with per-source health telemetry.
- Location: `backend/app/connectors/`, base class `base.py` (`SourceConnector`, `RawSignalPayload`, `ProfileRunResult`).
- Registry: `ALL_CONNECTORS` list in `connectors/__init__.py` (instantiated at import).
- Used by: `services/ingestion.py`, `services/scheduler.py`.

**Provider layer (`backend/app/providers/`):**
- Purpose: LLM execution with capability + privacy gates and fallback.
- Location: `base.py` (abstract `LLMProvider`, `ProviderCapability`, `DataClassification`), `factory.py` (`provider_factory`), impls `gemma.py`, `gemini.py`, `grok.py`, `degraded.py`.
- Depends on: `core/config.py` settings, `services/pii.py` scrubbing.

**Persistence (`backend/app/models/`, `backend/alembic/`):**
- Purpose: single declarative metadata source for all tables; migrations in `backend/alembic/versions/` numbered `001_…` to `015_…`.
- Note: most tables live in `backend/app/models/__init__.py` (one large module); auth tables in `backend/app/models/auth.py`.

**Frontend presentation (`frontend/`):**
- Purpose: role-persona workspace UI.
- Location: routes in `frontend/app/`, components in `frontend/components/<feature>/`, data access only through `frontend/lib/api.ts`.
- Depends on: REST API via `NEXT_PUBLIC_API_URL` (default `http://localhost:8000/api/v1`).

## Data Flow

### Primary Request Path (signal → UI)

1. Connector fetch: `backend/app/connectors/*.py` → `RawSignalPayload` → bronze insert in `backend/app/services/deduplication.py` (`check_and_persist_bronze`).
2. Promotion: `backend/app/api/v1/endpoints/ingestion.py:trigger_ingest_and_pipeline_sync` → `PipelineRunner.run` (`backend/app/workflows/runner.py:44`) reads unpromoted `raw_signals_bronze` rows.
3. Graph execution: `self._graph.ainvoke(initial_state)` (`backend/app/workflows/runner.py:136`) runs all 11 nodes over `MetaRadarState`.
4. Persistence: `PipelineRunner._persist_state_to_db` (`backend/app/workflows/runner.py:178`) upserts `signals` (pgvector embedding, fingerprint conflict key), inserts `developments`/`confluences`, marks bronze rows promoted only when silver insert succeeded.
5. API read: `GET /api/v1/signals` in `backend/app/api/v1/endpoints/signals.py:407` → `_serialize_signal` → `SignalSchema`.
6. UI: `frontend/lib/api.ts` `apiFetch` → `frontend/components/signals/SignalList.tsx` local state render.

### Ingestion + Intelligence Sync (manual or scheduled)

1. Entry: `POST /api/v1/ingestion/sync-live` (`backend/app/api/v1/endpoints/ingestion.py:61`) or scheduler tick (`backend/app/services/scheduler.py`, one asyncio task per connector with PG advisory lock).
2. `IngestionService.run_connectors` (`backend/app/services/ingestion.py:31`) executes each connector's profiles → bronze + `SourceHealthLog`.
3. `PipelineRunner.run` promotes bronze → silver/gold (only if new/changed records exist in the scheduler path).
4. Response derives honest status from per-source results (`success`/`partial`), never unconditional success.

### Ask Athena (RAG) path

1. `POST /api/v1/athena` (`backend/app/api/v1/endpoints/signals.py:1539`) or SSE `/athena/stream` (`:1641`).
2. `_retrieve_athena_evidence` (`:1420`) → `vector_query_service.search` hybrid cosine retrieval over `signals.embedding`.
3. `provider_factory.execute_task` fills the answer; `node_synthesize` uses the same factory (`backend/app/workflows/nodes/synthesize.py:131`).

**State Management:**
- Backend: no server session state; per-run state is the `MetaRadarState` TypedDict passed through the graph; singleton services are stateless or self-contained.
- Frontend: React local state per component + `AuthContext` (`frontend/context/AuthContext.tsx`) + `useLiveData` polling (`frontend/lib/hooks.ts`); no global store library (TanStack Query is NOT installed despite `AGENTS.md` claiming it — the custom hook is the actual mechanism).

## Key Abstractions

**`SourceConnector` (connectors/base.py):**
- Purpose: uniform fetch/dedup/telemetry contract for every source.
- Examples: `backend/app/connectors/pubmed.py`, `clinical_trials.py`, `fda.py`, `ema.py`, `newsapi.py`, `fierce_pharma.py`, `et_pharma.py`, `biopharma_dive.py`.
- Pattern: subclass with `source_id`, query blocks loaded from `config/haemophilia.yaml`; registry list `ALL_CONNECTORS`.

**`MetaRadarState` (workflows/state.py):**
- Purpose: the single data contract flowing through all 11 nodes.
- Pattern: TypedDict with `Annotated[list, operator.add]` for accumulating collections and explicit `replace_list`/`merge_dicts` reducers where whole-value replacement is required (`validated_signals` must NOT append — see docstring at `backend/app/workflows/state.py:13`).

**`LLMProvider` (providers/base.py):**
- Purpose: capability- and classification-gated generation.
- Pattern: `supports(capability)` + `generate_intelligence(...)`; `ProviderFactory.execute_task` walks the fallback chain and calls `validate_privacy_gate(classification)` before any cloud provider.

**`PipelineRunner` (workflows/runner.py):**
- Purpose: DB-aware execution wrapper around the compiled graph.
- Pattern: module-level `asyncio.Lock` (`_pipeline_concurrency_lock`) serializes all pipeline runs in-process; run lifecycle rows in `pipeline_runs`.

**`apiFetch` (frontend/lib/api.ts:246):**
- Purpose: one transport for every frontend→backend call.
- Pattern: attaches `credentials: 'include'`, injects `X-CSRF-Token` on mutations (fetching `/auth/csrf` on demand), retries idempotent requests on cold-start statuses (502/503/504) with backoff, raises `ApiError` with `x-request-id`.

## Entry Points

**Backend API (dev):**
- Location: `backend/app/main.py` (`app = FastAPI(...)`)
- Triggers: `python start.py` (local orchestrator), `uvicorn app.main:app`, `docker-compose up` `backend` service.
- Responsibilities: lifespan loads domain config, auto-seeds demo users/canonical sources, starts `SourceScheduler`; registers 11 routers under `/api/v1`.

**Backend API (production, Render):**
- Location: `backend/run.py`
- Triggers: container start command (see `render.yaml`).
- Responsibilities: runs `alembic upgrade head` + `app.db.seed`, then binds uvicorn to `$PORT` even if migrations fail (so health endpoints stay reachable).

**Frontend:**
- Location: `frontend/app/layout.tsx` (providers), `frontend/app/page.tsx` (redirect `/login`), `frontend/app/[section]/page.tsx` (workspace switch), `frontend/app/signals/[signalId]/page.tsx` (detail), `frontend/app/login/page.tsx`.
- Triggers: `pnpm --prefix frontend dev` / Netlify build (`netlify.toml`, base `frontend`).

**Pipeline (programmatic):**
- Location: `backend/app/workflows/runner.py` `PipelineRunner.run`.
- Triggers: `POST /api/v1/pipeline/run`, `POST /api/v1/ingestion/sync-live`, `SourceScheduler` (background).

**Launcher/orchestration:**
- `start.py` (root): boots Docker Postgres/Redis + backend + frontend with telemetry and graceful shutdown.
- `setup.py` (root): environment wizard.

## Architectural Constraints

- **Threading:** Single asyncio event loop per backend process; pipeline runs serialized in-process via `asyncio.Lock`; connector fan-out capped by `asyncio.Semaphore(4)` (`backend/app/services/scheduler.py:19`); cross-process safety via PostgreSQL advisory locks (`backend/app/db/session.py`).
- **Global state:** `provider_factory` (`backend/app/providers/factory.py:88`), `embedding_service`, `priority_scorer`, `vector_query_service` module singletons; `SourceScheduler._instance` singleton; rate-limit buckets as module dicts in `backend/app/api/deps.py:24`. All are treated as stateless.
- **Circular imports:** none detected; nodes import services/providers, services import models, endpoints import runner/services — direction is strictly downward.
- **Audit immutability:** `AuditLog` UPDATE/DELETE blocked by SQLAlchemy `before_update`/`before_delete` events (`backend/app/models/__init__.py`) plus a DB trigger (`block_audit_log_mutation`).
- **Pipeline serialization:** only one pipeline execution per process at a time; concurrent API triggers queue on the lock.
- **Contract lockstep:** Pydantic (`backend/app/schemas/`) and TS (`frontend/types/api.ts`) must stay in sync; regenerate via `python scripts/export_openapi.py`.
- **Redis optional:** backend must boot with `REDIS_URL` unset/empty; no required Redis usage in app code paths.

## Anti-Patterns

### Frontend god-file

**What happens:** `frontend/components/metaradar.tsx` (3140 lines) contains `Shell` (app chrome, health polling, ingest button) plus ~15 exported page components (`DashboardPage`, `LifecyclePage`, `ConfluencePage`, `SignalsPage`, …), modals, and primitives (`Badge`, `Card`).
**Why it's wrong:** Any workspace change touches this file; merge conflicts and review burden grow linearly; feature folders already exist but this file competes with them.
**Do this instead:** New page/workzone code goes in `frontend/components/<feature>/<Name>Workspace.tsx` (pattern of `frontend/components/signals/SignalList.tsx`, `frontend/components/confluence/ConfluenceWorkspace.tsx`) and is imported by the switch in `frontend/app/[section]/page.tsx`. Only shared primitives (`Badge`, `Card`, `SectionTitle`) and `Shell` belong in `metaradar.tsx`.

### Oversized endpoint module

**What happens:** `backend/app/api/v1/endpoints/signals.py` is 1838 lines mixing signal CRUD, review/approval state machine, audit history, overview aggregation, and the entire Ask Athena RAG (incl. SSE streaming).
**Why it's wrong:** Violates the one-router-per-domain layout used by the other 10 endpoint modules; hard to navigate and test.
**Do this instead:** Keep handlers thin and delegate to `backend/app/services/`; when extending Athena, add a dedicated router module (e.g. `endpoints/athena.py`) registered in `backend/app/main.py` rather than growing `signals.py`.

### Doc/config drift vs. actual graph

**What happens:** Docs disagree on node count — `graph.py` docstring says 11 nodes (correct: 11 `add_node` calls), while `state.py:28` says "10-node", `pipeline.py` route description says "10-Node", and `runner.py:52` says "10-node". `AGENTS.md` claims TanStack Query v5, which is absent from `frontend/package.json`.
**Why it's wrong:** Executors following stale docs write incorrect assumptions.
**Do this instead:** Trust executable facts: 11 nodes in `backend/app/workflows/graph.py`; data fetching via `useLiveData` in `frontend/lib/hooks.ts`.

### Nodes carry an optional DB session they mostly ignore

**What happens:** `node_ingest(state, session=None)` accepts a session (`backend/app/workflows/nodes/ingest.py:40`), but the graph wires nodes as plain callables and `PipelineRunner` persists everything after `ainvoke`.
**Why it's wrong:** Two competing persistence paths (in-node vs post-graph) invite duplicated writes.
**Do this instead:** Treat nodes as pure state transforms; all DB reads/writes belong in `PipelineRunner` (`backend/app/workflows/runner.py`) or pre-graph fetches.

## Error Handling

**Strategy:** Fail soft inside the pipeline (accumulate), fail loud at the HTTP boundary (structured JSON), preserve CORS headers on unhandled errors.

**Patterns:**
- Global handler `backend/app/main.py:92` maps DB-flavored exceptions to 503 with a free-tier diagnostic message, everything else to 500; re-emits `Access-Control-Allow-*` so browsers don't mask errors as `TypeError: Failed to fetch`.
- Nodes append `{node, error}` dicts to `state["errors"]` and set `node_statuses[node] = "FAILED"|"SUCCESS"`; pipeline status derived from error count (`completed`/`partial`/`failed` in `pipeline.py`).
- `PipelineRunner` marks `pipeline_runs.status = failed` and re-raises (`backend/app/workflows/runner.py:165`).
- Connectors raise `ConnectorFetchError` after retries; status resolved to `RunStatus` literal (`SUCCESS|PARTIAL|DEGRADED|FAILED|…`) per source.
- Frontend: `ApiError` (`frontend/lib/errors.ts`) carries status/retryable/requestId; `formatError` renders titled messages; `apiFetch` retries idempotent cold-start failures before surfacing.
- Per-row persistence failures in `_persist_state_to_db` are collected (`failed_signal_ids`) so bronze rows stay unpromoted and get retried next run.

## Cross-Cutting Concerns

**Logging:** structlog JSON logs configured in `backend/app/core/logging.py` (`configure_structlog(json_logs=True)` called at `backend/app/main.py:27`); per-module `logging.getLogger(__name__)` elsewhere. Correlation IDs injected by `CorrelationIdMiddleware` (`backend/app/core/middleware.py`), surfaced as `x-request-id` (consumed by frontend `apiFetch`).

**Validation:** Pydantic v2 request/response models; endpoint `response_model=` enforcement; `field_validator` normalization (e.g. `DATABASE_URL` → `postgresql+asyncpg://` in `backend/app/core/config.py:34`); frontend `types/api.ts` mirrored by contract export.

**Authentication:** Signed session cookie (`SESSION_COOKIE_NAME`) + optional Bearer, enforced by `get_current_user` (`backend/app/api/deps.py:86`) with 8h absolute / 1h idle timeouts; RBAC via `require_role(...)` factory (`:154`); session-bound HMAC CSRF on mutations (`require_csrf`, `:166`); pre-auth origin validation + login rate limit (`:45`, `:68`); optional `X-API-Key` for mutations when `METARADAR_API_KEY` set.

**Security headers/PII:** `SecurityHeadersMiddleware` (`backend/app/core/middleware.py:76`); text redaction helpers in `backend/app/core/redact.py`; PII/PHI pattern scrubbing in `backend/app/services/pii.py` before any provider call.

**Domain configurability:** Disease area, assets, confluence thresholds, and connector query blocks live in `config/haemophilia.yaml`, loaded through `backend/app/core/domain_config.py` (Pydantic models).

---

*Architecture analysis: 2026-12-03*
