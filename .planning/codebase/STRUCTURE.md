---
last_mapped_commit: 6ae5eed54790f275b48bebadf43b28acbb305bb6
last_mapped_at: 2026-12-03
---
# Codebase Structure

**Analysis Date:** 2026-12-03

## Directory Layout

```
Metaradar/
├── backend/                 # FastAPI service (Python 3.11+, async)
│   ├── app/
│   │   ├── main.py          # App factory, middleware, router registration
│   │   ├── api/
│   │   │   ├── deps.py      # Auth/RBAC/CSRF/rate-limit dependencies
│   │   │   └── v1/endpoints/  # 11 router modules (one domain each)
│   │   ├── connectors/      # Source adapters → raw_signals_bronze
│   │   ├── core/            # config, security, middleware, logging, redact, domain_config
│   │   ├── db/              # session.py (async engine), seed.py
│   │   ├── models/          # SQLAlchemy tables (__init__.py + auth.py)
│   │   ├── providers/       # LLM providers + ProviderFactory fallback chain
│   │   ├── schemas/         # Pydantic v2 contract (sync w/ frontend types)
│   │   ├── services/        # Domain services (scoring, routing, calibration, …)
│   │   └── workflows/       # LangGraph graph/state/runner + nodes/
│   ├── alembic/versions/    # 15 numbered migrations (001…015)
│   └── run.py               # Production entry (migrations → uvicorn $PORT)
├── frontend/                # Next.js 16 App Router (React 19, TS, Tailwind 4)
│   ├── app/                 # Routes: layout, page→/login, [section], login, signals/[signalId]
│   ├── components/          # Feature folders + metaradar.tsx (Shell + legacy pages)
│   ├── context/AuthContext.tsx
│   ├── lib/                 # api.ts, hooks.ts, mappers.ts, errors.ts, utils.ts
│   ├── types/api.ts         # TS mirror of Pydantic schemas
│   └── next.config.mjs
├── tests/                   # Flat pytest suite (38 files) + conftest.py
├── scripts/                 # export_openapi.py, check-banned-classes.mjs, e2e scripts
├── config/haemophilia.yaml  # Domain ontology, assets, thresholds, connector queries
├── contracts/openapi.json   # Exported OpenAPI contract
├── data/synthetic_signals.json  # Fixture fallback for empty bronze queue
├── docs/                    # Master plan, rules/, standards, deployment runbook
├── .github/workflows/ci.yml # CI: pytest + contract sync + frontend build
├── start.py                 # Unified local launcher (Docker + backend + frontend)
├── setup.py                 # Environment setup wizard
├── docker-compose.yml       # postgres(pgvector) + redis + backend + frontend + ollama
├── netlify.toml             # Frontend hosting config
├── render.yaml              # Backend hosting blueprint
├── pytest.ini               # asyncio_mode=auto, testpaths=tests
├── AGENTS.md / CLAUDE.md / GEMINI.md  # Agent entry points → docs/rules/
├── .env / .env.example      # Env config (existence noted only — never read)
└── .planning/               # GSD planning artifacts (codebase/, phases/, STATE.md)
```

## Directory Purposes

**`backend/app/api/`:**
- Purpose: HTTP surface only — routing, validation, auth enforcement.
- Contains: `deps.py` (shared dependencies), `v1/endpoints/*.py` (11 modules: `health`, `auth`, `signals`, `intelligence`, `registry`, `observability`, `cache`, `pipeline`, `ingestion`, `search`, `feedback`).
- Key files: `backend/app/api/deps.py` (get_current_user, require_role, require_csrf).

**`backend/app/services/`:**
- Purpose: domain logic shared by pipeline nodes and endpoints.
- Contains: ~20 modules; singleton exports at module bottom (`embedding_service`, `priority_scorer`, `vector_query_service`, `confluence_engine`).
- Key files: `scoring.py`, `routing.py`, `calibration.py`, `deduplication.py`, `vector_query.py`, `pii.py`, `scheduler.py`, `auth_service.py`.

**`backend/app/workflows/`:**
- Purpose: the 11-node LangGraph intelligence pipeline.
- Key files: `graph.py` (build_graph), `state.py` (MetaRadarState + reducers), `runner.py` (PipelineRunner + DB persistence), `nodes/ingest.py` … `nodes/calibrate.py`.

**`backend/app/connectors/`:**
- Purpose: fetch public biomedical/news data into bronze.
- Key files: `base.py` (SourceConnector, RawSignalPayload), `__init__.py` (`ALL_CONNECTORS` registry), one file per source (`pubmed.py`, `clinical_trials.py`, `fda.py`, `ema.py`, `newsapi.py`, `fierce_pharma.py`, `et_pharma.py`, `biopharma_dive.py`).

**`backend/app/providers/`:**
- Purpose: LLM execution with privacy gates and fallback.
- Key files: `factory.py` (`provider_factory`), `base.py` (LLMProvider ABC), `gemma.py` (local), `gemini.py`, `grok.py`, `degraded.py` (BART summarize-only).

**`backend/app/models/`:**
- Purpose: SQLAlchemy declarative tables.
- Key files: `__init__.py` (PipelineRun, Source, Signal, Development, Confluence, AuditLog + WORM events, …), `auth.py` (User, Session).

**`frontend/app/`:**
- Purpose: file-based routes. `page.tsx` redirects to `/login`; `[section]/page.tsx` is a switch mapping URL section → workspace component; `signals/[signalId]/page.tsx` is the deep-link detail page; `login/page.tsx` auth screen.

**`frontend/components/`:**
- Purpose: UI by feature. Feature folders: `signals/`, `confluence/`, `contradictions/`, `missing-signals/`, `developments/`, `intelligence/`, `calibration/`, `sources/`, `observability/`, `functions/`, `settings/`, `auth/`, `common/`, `ui/`, `theme/`, `effects/`.
- Key file: `frontend/components/metaradar.tsx` — `Shell` (nav chrome) + legacy page components + `Badge`/`Card`/`SectionTitle` primitives.

**`frontend/lib/`:**
- Purpose: all backend data access and formatting.
- Key files: `api.ts` (apiFetch + every endpoint function), `hooks.ts` (`useLiveData` polling), `mappers.ts` (raw → `Signal`, sanitizers), `errors.ts` (`ApiError`, `formatError`).

**`tests/`:**
- Purpose: flat pytest suite (no nested dirs); `conftest.py` provides fixtures/db setup.
- Key files: `test_privacy_boundary.py`, `test_contract_drift.py`, `test_intelligence_nodes.py`, `test_security.py`, `test_rbac.py`, `test_signals_endpoints.py`.

**`docs/`:**
- Purpose: specification + process rules. Canonical spec: `docs/METARADAR_MASTER_PLAN_v5.0.md`; mandatory rules in `docs/rules/` (mirrored in `.agents/rules/`); `docs/DEPLOYMENT.md` cloud runbook.

## Key File Locations

**Entry Points:**
- `backend/app/main.py`: FastAPI app, lifespan (seed + scheduler), global exception handler.
- `backend/run.py`: production entry — alembic upgrade → seed → uvicorn on `$PORT`.
- `start.py`: local unified launcher (Docker services, backend `:8000`, frontend `:3000`).
- `frontend/app/layout.tsx`: root layout with Theme/Auth providers.
- `frontend/app/[section]/page.tsx`: workspace router (switch on section string).

**Configuration:**
- `backend/app/core/config.py`: Pydantic Settings (reads root `.env`, never quote contents).
- `backend/app/core/domain_config.py`: loader for `config/haemophilia.yaml`.
- `frontend/next.config.mjs`, `frontend/tsconfig.json` (`@/*` path alias).
- `netlify.toml` (frontend host), `render.yaml` (backend host), `docker-compose.yml` (local infra).
- `.env.example`: documented env vars (`.env` present at root — existence noted only).

**Core Logic:**
- `backend/app/workflows/graph.py`: 11-node pipeline wiring.
- `backend/app/workflows/runner.py`: execution + bronze→silver→gold persistence.
- `backend/app/services/scoring.py` + `backend/app/services/routing.py`: deterministic priority and function routing.
- `frontend/lib/api.ts`: single API transport (CSRF, retries, error mapping).

**Testing:**
- `tests/`: all pytest files (flat).
- `scripts/test_e2e_vertical_slice.py`, `scripts/test_demo_scenarios_e2e.py`, `scripts/test_live_ingestion_e2e.py`: E2E scripts.
- `scripts/check-banned-classes.mjs`: frontend styling gate.
- `scripts/export_openapi.py`: contract sync check.

## Naming Conventions

**Files:**
- Python: snake_case, singular domain nouns — `vector_query.py`, `deduplication.py`, `auth_service.py`; connectors named after source (`fda.py`, `pubmed.py`).
- Endpoints: plural domain name per router — `signals.py`, `intelligence.py`, `registry.py`.
- LangGraph nodes: one function `node_<stage>` per file matching filename — `nodes/redteam.py` exports `node_redteam`.
- React components: PascalCase `.tsx` — `SignalList.tsx`, `ConfluenceWorkspace.tsx`; lowercase exceptions in `frontend/components/ui/` (`button.tsx` shadcn-style).
- React routes: always `page.tsx` / `layout.tsx`.
- Tests: `test_<area>.py` flat under `tests/`.
- Migrations: `NNN_snake_description.py` zero-padded (`015_approval_requests.py`).

**Directories:**
- Python packages: lowercase snake_case (`workflows/nodes/`, `api/v1/endpoints/`).
- Frontend feature folders: lowercase plural or kebab (`signals/`, `missing-signals/`, `observability/`).
- Route folders: kebab-case segments (`[section]`, `[signalId]`, `signals`).

**Symbols:**
- Classes: PascalCase (`PipelineRunner`, `SourceConnector`, `EmbeddingService`); service singletons: snake_case instance at module bottom (`embedding_service = EmbeddingService()`).
- Async functions: `async def`; endpoint handlers named `verb_noun` (`list_signals`, `trigger_pipeline_run`).
- State dict keys: snake_case, plural collections (`scored_signals`, `redteam_flags`).
- Roles/functions enums: SCREAMING_SNAKE strings (`MEDICAL_AFFAIRS`, `CLINICAL_TRIAL`).

## Where to Add New Code

**New API endpoint:**
- Route: add to the matching module in `backend/app/api/v1/endpoints/` (or a new module registered in `backend/app/main.py`).
- Request/response models: `backend/app/schemas/` (then run `python scripts/export_openapi.py` and update `frontend/types/api.ts`).
- Auth: compose `deps.py` dependencies (`get_current_user`, `require_role(...)`, `require_csrf`, `mutation_rate_limit`).

**New pipeline stage:**
- Node function: `backend/app/workflows/nodes/<stage>.py` exporting `node_<stage>`; re-export in `nodes/__init__.py`.
- Wire: `backend/app/workflows/graph.py` (`add_node` + `add_edge`, keep linear order).
- State fields: add to `MetaRadarState` in `backend/app/workflows/state.py` with an explicit reducer.

**New domain service:**
- `backend/app/services/<name>.py`, class + snake_case singleton export; import from nodes or endpoints (not the reverse).

**New data source:**
- Connector: `backend/app/connectors/<source>.py` subclassing `SourceConnector`; register instance in `ALL_CONNECTORS` (`connectors/__init__.py`); add query block to `config/haemophilia.yaml`.

**New frontend workspace/page:**
- Component: `frontend/components/<feature>/<Name>Workspace.tsx` (PascalCase).
- Route: add a `case` in the switch in `frontend/app/[section]/page.tsx`.
- Data: add typed fetch function in `frontend/lib/api.ts` + type in `frontend/types/api.ts`; poll with `useLiveData` from `frontend/lib/hooks.ts`.
- Do NOT add new pages inside `frontend/components/metaradar.tsx`.

**New DB table:**
- Model: `backend/app/models/__init__.py` (or new module imported there).
- Migration: `alembic revision --autogenerate -m "..."` → `backend/alembic/versions/`; verify `alembic upgrade head`. Never edit historical migrations.

**New test:**
- `tests/test_<area>.py` (flat), pytest with `asyncio_mode = auto`; live-service tests marked `@pytest.mark.live`.

## Special Directories

**`.planning/`:**
- Purpose: GSD planning artifacts — `codebase/` (these maps), `phases/`, `milestones/`, `STATE.md`.
- Generated: Yes (by GSD commands).
- Committed: Yes (repo tracks `.planning/`; PR flow may filter it — see `gsd-pr-branch`).

**`contracts/`:**
- Purpose: exported `openapi.json` consumed for drift checking.
- Generated: Yes (via `scripts/export_openapi.py`).
- Committed: Yes.

**`data/`:**
- Purpose: `synthetic_signals.json` fixture fallback loaded by `node_ingest` when bronze is empty.
- Generated: No.
- Committed: Yes.

**`models/`:**
- Purpose: ML model artifacts directory (currently only `README.md`; real weights fetched by `scripts/download_model.py`).
- Generated: Yes (at runtime/download).
- Committed: No (weights), README yes.

**`logs/`, `__pycache__/`, `.pytest_cache/`, `frontend/.next/`, `frontend/node_modules/`:**
- Purpose: build/runtime artifacts.
- Generated: Yes.
- Committed: No.

**`poster/`, `pitch/`, `ieee-report/`:**
- Purpose: presentation/report assets (non-code).
- Generated: partly (converted images).
- Committed: Yes.

**`.agents/rules/` and `docs/rules/`:**
- Purpose: identical mandatory engineering rule sets referenced by agent entry points.
- Generated: No.
- Committed: Yes.

---

*Structure analysis: 2026-12-03*
