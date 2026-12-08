---
last_mapped_commit: 6ae5eed54790f275b48bebadf43b28acbb305bb6
last_mapped_at: 2026-12-03
---
# Coding Conventions

**Analysis Date:** 2026-12-03

Canonical rule sources (read these before writing code):
- `AGENTS.md` — repo-wide agent rules, quality gates, command reference
- `docs/rules/ENGINEERING_STANDARDS.md` — stack boundaries, honesty telemetry, privacy-first
- `docs/rules/DEVELOPMENT_WORKFLOW.md` — branch/commit conventions
- `docs/rules/SECURITY_STANDARDS.md` — zero secret leaks, PII/PHI scrubbing
- `docs/rules/DEFINITION_OF_DONE.md` — mandatory verification matrix
- `docs/rules/ARCHITECTURE_RULES.md` — layer ownership and contract pipeline

## Naming Patterns

**Backend files (Python, `backend/app/`):**
- `snake_case.py`, named after the primary thing it owns: `backend/app/services/confluence.py`, `backend/app/providers/gemini.py`, `backend/app/api/v1/endpoints/signals.py`.
- Layer suffixes are directories, not file names: `backend/app/services/`, `backend/app/providers/`, `backend/app/connectors/`, `backend/app/workflows/nodes/`, `backend/app/api/v1/endpoints/`.

**Backend functions / variables:**
- `snake_case`. Module-level singletons are lowercase instances: `confluence_engine` (`backend/app/services/confluence.py`), `priority_scorer` (`backend/app/services/scoring.py`), `provider_factory` (`backend/app/providers/factory.py`), `embedding_service` (`backend/app/services/embeddings.py`).
- Private helpers prefix `_`: `_serialize_signal()` in `backend/app/api/v1/endpoints/signals.py`, `_scrub_secrets()` in `backend/app/core/logging.py`, `_external_id_from_fingerprint()` in `backend/app/services/source_independence.py`.

**Backend types:**
- Classes `PascalCase`. Pydantic schemas use a role suffix: `HealthResponse`, `SignalSchema`, `ApprovalRequestCreate`, `ApprovalRequestResolve`, `ScoreBreakdownSchema` — all exported from `backend/app/schemas/__init__.py`.
- SQLAlchemy models `PascalCase` with `__tablename__` snake_case plural: `PipelineRun` → `pipeline_runs` in `backend/app/models/__init__.py`; `User`, `Session` in `backend/app/models/auth.py`.
- Enums are `class X(str, Enum)` with `UPPER_CASE` members: `ProviderCapability`, `DataClassification` in `backend/app/providers/base.py`.
- Exceptions are `<Thing><Failure>…Error`: `OllamaUnavailableError` (`backend/app/providers/gemma.py`), `GeminiUnavailableError` (`backend/app/providers/gemini.py`), `GrokUnavailableError` (`backend/app/providers/grok.py`), `ConnectorFetchError` (`backend/app/connectors/base.py`), `EmbeddingError` (`backend/app/services/embeddings.py`), `SearchError` (`backend/app/services/vector_query.py`).

**Frontend files:**
- React components `PascalCase.tsx`, one exported component per file, named after the component: `frontend/components/signals/SignalCard.tsx`, `frontend/components/common/ErrorState.tsx`.
- Full-page section components use the `XxxWorkspace.tsx` suffix: `frontend/components/intelligence/AthenaWorkspace.tsx`, `frontend/components/calibration/CalibrationWorkspace.tsx`.
- Non-component modules are `camelCase.ts`: `frontend/lib/api.ts`, `frontend/lib/mappers.ts`, `frontend/lib/hooks.ts`, `frontend/lib/errors.ts`, `frontend/lib/utils.ts`.
- Route files are Next.js App Router conventions: `frontend/app/page.tsx`, `frontend/app/[section]/page.tsx`, `frontend/app/signals/[signalId]/page.tsx`.

**Frontend identifiers:**
- Props interfaces are exported and suffixed `Props`: `export interface SignalCardProps`, `export interface ErrorStateProps`.
- Hooks are `useXxx`: `useLiveData` in `frontend/lib/hooks.ts`, `useAuth` in `frontend/context/AuthContext.tsx`.
- Classes/records: `camelCase` functions, `PascalCase` components/types.

**Tests:**
- Files `tests/test_<topic>.py` (flat directory, no unit/integration split). Functions `test_<behavior>` / `test_<subject>_<expectation>`.

**Git branches and commits:**
- Branches: `feature/*`, `fix/*`, `refactor/*`, `security/*`, `docs/*` (`docs/rules/DEVELOPMENT_WORKFLOW.md`). Never push to `main`.
- Conventional Commits with optional scope: `feat(auth):`, `fix(deploy):`, `fix(ci):`, `docs(codebase):`, `refactor(backend):`, `chore(deploy):`, `test:`, `security:`.

## Code Style

**Formatting:**
- No Prettier, Biome, Black, Ruff, or `pyproject.toml`/`setup.cfg` is present — formatting is hand-maintained. Match the surrounding file rather than reformatting it.
- Python: 4-space indent, ~120 char lines tolerated in `backend/app/api/v1/endpoints/signals.py` (the largest file at 1838 lines).
- TypeScript: single quotes, no semicolons in `frontend/lib/*.ts` and most components (e.g. `frontend/lib/errors.ts`, `frontend/components/common/ErrorState.tsx`). `frontend/components/metaradar.tsx` mixes both — follow the file you are editing.

**Linting:**
- Frontend: ESLint flat config at `frontend/eslint.config.mjs` — only `@next/eslint-plugin-next` `recommended` + `core-web-vitals` rules are enabled. Ignores `.next/`, `node_modules/`, `out/`, `build/`, `src/`.
- Backend: no linter configured. Enforcement is by review + `tests/test_codebase_concerns.py`.
- Custom gate: `node scripts/check-banned-classes.mjs` (run as `pnpm run check:banned-classes` from `frontend/`). It scans `frontend/components/**/*.tsx` (skipping `metaradar.tsx`) and **fails on**:
  - `bg-slate-*`, `text-slate-*`, `border-slate-*` (and `dark:` variants)
  - arbitrary hex `bg-[#...]`, `text-[#...]`, `border-[#...]` (and `dark:` variants)
  - Use design tokens / CSS variables instead: `style={{ background: 'color-mix(in srgb, var(--danger) 8%, var(--surface))' }}` as in `frontend/components/common/ErrorState.tsx`, or token Tailwind classes.

**Banned by `AGENTS.md` §5 (never use to mask failures):**
`ignoreBuildErrors`, `@ts-ignore`, `eslint-disable` (blanket), silent `except: pass`, fabricated test/benchmark/health telemetry.
Known narrow exceptions that already exist and are acceptable in place:
- `frontend/lib/hooks.ts:128` — `// eslint-disable-next-line react-hooks/exhaustive-deps`
- `frontend/components/auth/ProfileCard.tsx:354,373` — `eslint-disable-next-line @next/next/no-img-element`
- `tests/conftest.py` — `except Exception: pass` in teardown cleanup only.

**TypeScript strictness:**
- `frontend/tsconfig.json` sets `"strict": true`, `noEmit`, `target: ES6`, `moduleResolution: "bundler"`, `isolatedModules: true`.
- `any` still appears ~44 times under `frontend/lib`, `frontend/components`, `frontend/app` — prefer concrete types from `frontend/types/api.ts` for anything touching the API.

## Import Organization

**Backend (Python):**
1. stdlib (`asyncio`, `json`, `os`, `sys`, `datetime`, `pathlib`, `typing`)
2. third-party (`fastapi`, `sqlalchemy`, `pydantic`, `httpx`, `redis`, `structlog`)
3. first-party `app.*` — flat, alphabetically grouped, no relative imports

```python
from fastapi import APIRouter, Depends, Query, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.session import get_db
from app.models import Signal, Asset, Confluence
from app.api.deps import get_current_user, get_optional_user
from app.schemas import OverviewResponse, SignalListResponse
from app.services.pii import PIIPHIScrubber
```

(`backend/app/api/v1/endpoints/signals.py`)

**Frontend (TypeScript):**
1. `'use client'` directive first, when the component uses state/effects
2. React / `next/*`
3. third-party (`framer-motion`, `lucide-react`, `recharts`)
4. `import type { … } from '@/types/api'` — always `import type` for contract types
5. `@/` aliased local imports, then relative imports (`../common/DataModeBadge`)

**Tests (`tests/*.py`):**
Every test file repeats the bootstrap before any `app.*` import — copy this verbatim when adding a test:

```python
import sys
from pathlib import Path

base_dir = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(base_dir / "backend"))

from app.providers.gemini import GeminiProvider
```

**Path aliases:**
- Frontend: `@/*` → `frontend/*` (`frontend/tsconfig.json`; also `@/components`, `@/lib/utils`, `@/types/api` per `frontend/components.json`).
- Backend: no aliasing; `pytest.ini` sets `pythonpath = backend .`, and CI sets `PYTHONPATH=backend:.`.

## Error Handling

**Patterns:**
- **HTTP boundary:** `raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="…")` — 49 occurrences across `backend/app/api/v1/endpoints/`. Always import `status` from `fastapi` rather than hardcoding numbers.
- **Domain exceptions:** providers/services raise typed errors (`OllamaUnavailableError`, `GeminiUnavailableError`, `ConnectorFetchError`) that the caller maps to a fallback or a degraded response.
- **Graceful degradation over raising:** `ProviderFactory.execute_task()` in `backend/app/providers/factory.py` catches per-provider failure and walks the fallback chain (Local Gemma → Gemini → Grok → BART degraded), logging `logger.warning(f"Gemma execution failed: {e}. Falling back...")`.
- **Broad `except Exception:` is permitted (120 uses) when it degrades rather than swallows:** health checks return `status="degraded"` + a `*_warning` message (`backend/app/api/v1/endpoints/health.py`), and preloading failures log `logger.warning(..., exc_info=True)` then fall back to per-item lookups.
- **Zero bare `except:`** in `backend/app/`.
- **Never fabricate status:** `backend/app/api/v1/endpoints/health.py` documents "No fabricated telemetry"; `model_metadata` in every AI response must report the real `provider`, `mode`, `fallback_used`, `reasoning_available`, `actions_available`.

**Frontend:**
- All API failures funnel through `ApiError` + `formatError()` in `frontend/lib/errors.ts`, which maps status → user-facing title (`401/403 → Authentication Error`, `429 → Rate Limit Exceeded`, `≥500 → Server Error`, `0 → Network Disconnected`) and preserves `requestId`/`endpoint` for support.
- Components render `frontend/components/common/ErrorState.tsx` (retry button, `role="alert"`, `aria-live="assertive"`) and `frontend/components/common/EmptyState.tsx`; never a bare `console.log` (0 occurrences in `frontend/lib|components|app`).

## Logging

**Framework:** stdlib `logging` as the default, `structlog` for structured JSON.

- `logger = logging.getLogger(__name__)` — 41 uses, the default in endpoints/providers (e.g. `backend/app/api/v1/endpoints/health.py`, `backend/app/providers/factory.py`).
- `from app.core.logging import get_logger` / `structlog.get_logger` — 10 uses where structured kwargs matter (e.g. `backend/app/api/v1/endpoints/auth.py`).
- Configuration lives in `backend/app/core/logging.py`: `configure_structlog()` runs on import with processors `merge_contextvars → add_log_level → TimeStamper(iso, utc) → StackInfoRenderer → _scrub_secrets → JSONRenderer`, plus a root `SecretScrubFilter`.
- **Mandatory:** log messages must pass `_scrub_secrets` — keys containing `SENSITIVE_KEYS` → `[REDACTED_SECRET]`, keys containing `email` → `[REDACTED_PII]`, string values run through `redact_text()` (`backend/app/core/redact.py`).
- `print()` exists only in entry-point/seed scripts (`backend/app/db/seed.py`), never in request-path code.

## Comments

**When to Comment:**
- Non-obvious invariants get a block comment immediately above the constant or branch — this is the house style. Examples: `MAX_EVIDENCE_DISTANCE` in `backend/app/api/v1/endpoints/signals.py` ("Single source of truth — the query filter and the docstring contract must never drift apart again"), `_EPOCH` in `backend/app/api/v1/endpoints/health.py` (tz-aware vs naive comparison), the concurrency notes in `useLiveData` in `frontend/lib/hooks.ts`.
- Why-not comments where a trap exists: `scripts/export_openapi.py` and `frontend/types/api.ts` both carry an "Honesty note" explaining that the TS contract is hand-maintained, not generated.

**Docstrings/TSDoc:**
- Python: short one-line docstrings on public functions and all FastAPI route handlers (`"""Readiness check: requires DB. Redis check is non-blocking."""`).
- TypeScript: `/** … */` above exported helpers (`getSourceAuthority` in `frontend/components/signals/SignalCard.tsx`) and `useLiveData`.
- Requirements traceability is inlined where it exists: docstrings cite IDs like `(D-22, REQ-P8-06, REQ-P8-07)`, `(WR-02, WR-03, IN-02)` — keep doing this when you touch those paths.

## Function Design

**Size:** No hard limit enforced, but the de-facto shape is a thin route handler + a serializer/helper. `backend/app/api/v1/endpoints/signals.py` is 1838 lines of routes plus `_serialize_signal()` helpers; `backend/app/api/v1/endpoints/health.py` (211 lines) is the model of a readable endpoint file — one function per route, ~20–40 lines each.

**Parameters:**
- Backend routes: query/body models + `Depends(...)` — `async def get_health_ready(db: AsyncSession = Depends(get_db))`.
- Provider methods take an explicit `classification: DataClassification` on every call (privacy gate input) — never omit it.
- Frontend fetchers accept an optional `AbortSignal` as the last parameter and overload on it (`getSignals(filters?: SignalFilterParams | AbortSignal, signal?: AbortSignal)` in `frontend/lib/api.ts`).

**Return values:**
- Backend: Pydantic `response_model=` on every route; tuple returns only for scrubbers — `PIIPHIScrubber.scrub()` → `(text, has_pii, counts)`.
- Frontend: `Promise<T>` typed against `frontend/types/api.ts`; raw payloads are converted through `mapSignal()` in `frontend/lib/mappers.ts` before reaching components.

## Module Design

**Exports:**
- Backend: `backend/app/schemas/__init__.py` and `backend/app/models/__init__.py` are the public surface — endpoints import `from app.schemas import HealthResponse` and `from app.models import Signal`, never deep from `app.schemas.intelligence` (except within `__init__.py` itself).
- Frontend: `frontend/types/api.ts` is the single contract source; `frontend/lib/api.ts` re-exports `ApiError` and `mapSignal`.

**Barrel files:**
- `backend/app/schemas/__init__.py` — re-exports all Pydantic schemas.
- `backend/app/models/__init__.py` — re-exports all ORM models.
- `frontend/components/metaradar.tsx` — the frontend UI barrel (`import { Card, Badge } from '@/components/metaradar'`); it is also excluded from the banned-class scan, so it is the one file allowed to carry raw styling.
- `frontend/app/[section]/page.tsx` — dynamic section router mapping path segments to `XxxWorkspace` components.

**Contract sync (critical convention):**
`frontend/types/api.ts` is **not** generated. The canonical template lives as a string literal inside `scripts/export_openapi.py`. To change the contract:
1. Edit the template inside `scripts/export_openapi.py` **and** the matching Pydantic schema in `backend/app/schemas/`.
2. Run `python scripts/export_openapi.py` → rewrites `frontend/types/api.ts` and dumps `contracts/openapi.json`.
3. Commit both together. CI runs `git diff --exit-code frontend/types/api.ts` and fails on a direct edit.

---

*Convention analysis: 2026-12-03*
