---
last_mapped_commit: 6ae5eed54790f275b48bebadf43b28acbb305bb6
last_mapped_at: 2026-12-03
---
# Technology Stack

**Analysis Date:** 2026-12-03

## Languages

**Primary:**
- Python 3.11+ — backend API, connectors, providers, workflows, tests (`backend/`, `tests/`, `scripts/`, `start.py`, `setup.py`). Enforced minimum: `setup.py` errors below 3.11; Docker uses `python:3.11-slim` (`backend/Dockerfile`); CI runs Python 3.11 (`.github/workflows/ci.yml`); Render pins `PYTHON_VERSION=3.13.5` (`render.yaml`).
- TypeScript 5.7.3 — Next.js frontend (`frontend/`, strict mode enabled in `frontend/tsconfig.json`).

**Secondary:**
- JavaScript (ESM) — repo tooling scripts (`scripts/check-banned-classes.mjs`, `scripts/*.mjs`).
- SQL — Alembic migrations (`backend/alembic/versions/`, 16 revisions).
- CSS — Tailwind CSS 4 utility classes (`frontend/app/globals.css`); arbitrary classes are banned by `scripts/check-banned-classes.mjs`.

## Runtime

**Environment:**
- Backend: CPython 3.11+ running under Uvicorn (ASGI). Production entrypoint `backend/run.py` (runs `alembic upgrade head` + seed, then binds `$PORT`); local entrypoints `backend/app/main.py` via `start.py` or `uvicorn`.
- Frontend: Node.js >= 20.9.0 (`frontend/package.json` `engines`); Docker image `node:20-alpine` (`frontend/Dockerfile`); CI uses Node 22; Netlify pins `NODE_VERSION=20` (`netlify.toml`).

**Package Manager:**
- Backend: `pip` + `backend/requirements.txt` (no lockfile).
- Frontend: `pnpm` 9.15.5 (`packageManager` field in `frontend/package.json`). Lockfile: `frontend/pnpm-lock.yaml` present (a stale `frontend/package-lock.json` also exists; pnpm is authoritative — CI uses `pnpm/action-setup@v4` with `pnpm-lock.yaml` as cache key).

## Frameworks

**Core:**
- FastAPI 0.110+ (`backend/requirements.txt`) — REST API under `/api/v1` (`backend/app/main.py`, routers in `backend/app/api/v1/endpoints/`).
- Pydantic v2 + pydantic-settings 2.2+ — settings (`backend/app/core/config.py`) and request/response schemas (`backend/app/schemas/`).
- SQLAlchemy 2.0 AsyncSession + asyncpg — async ORM (`backend/app/db/session.py`).
- Alembic 1.13+ — schema migrations (`backend/alembic/`).
- LangGraph 0.2+ — 11-node intelligence workflow StateGraph (`backend/app/workflows/graph.py`, nodes in `backend/app/workflows/nodes/`).
- Next.js 16.3.0 App Router + React 19 (`frontend/package.json`) — pages in `frontend/app/`, components in `frontend/components/`.
- Tailwind CSS 4.3.3 via `@tailwindcss/postcss` (`frontend/postcss.config.mjs`).

**Testing:**
- pytest 8 + pytest-asyncio (auto mode) + pytest-httpx + pytest-cov — backend suite (`pytest.ini` at repo root; 37 test files, ~221 test functions in `tests/`).
- No frontend test framework — no Vitest/Jest config and no `*.test.*` files under `frontend/` (outside `node_modules`).

**Build/Dev:**
- `start.py` — unified local runner (Docker Postgres/Redis → migrations → uvicorn `:8000` → `pnpm dev` `:3000`).
- ESLint 10 flat config (`frontend/eslint.config.mjs`, `@next/eslint-plugin-next` core-web-vitals rules).
- `tsc --noEmit` typecheck, `pnpm run build` (Next 16) — both gate CI.
- Custom gates: `node scripts/check-banned-classes.mjs` (design-token enforcement), `python scripts/export_openapi.py` (OpenAPI export + TS contract canonical-copy diff).

## Key Dependencies

**Critical:**
- `fastembed` 0.4+ — ONNX CPU embeddings, model `sentence-transformers/all-MiniLM-L6-v2` (384-dim, pinned revision `e4bb823e…`) — `backend/app/services/embeddings.py`; deliberately avoids torch/sentence-transformers.
- `pgvector` 0.2+ — vector columns + HNSW index (`signals_embedding_hnsw`) — `backend/app/models/__init__.py:294`, `backend/app/services/vector_query.py`.
- `httpx` 0.27+ — all outbound HTTP (connectors `backend/app/connectors/base.py`, providers `backend/app/providers/`).
- `bcrypt` + `itsdangerous` — password hashing and signed session cookies (`backend/app/core/security.py`).
- `structlog` + `asgi-correlation-id` deps — JSON structured logging with secret scrubbing (`backend/app/core/logging.py`).
- `redis` 5 — optional async cache (`backend/app/api/v1/endpoints/cache.py`); app must boot with `REDIS_URL` empty/disabled.

**Frontend UI:**
- `framer-motion` 13, `recharts` 3.10, `lucide-react`, `class-variance-authority`, `clsx`, `tailwind-merge`, `@base-ui/react`, `shadcn` (style `base-nova`, config `frontend/components.json`).
- Data fetching: plain `fetch` wrapper `apiFetch` in `frontend/lib/api.ts` + custom polling hook `useLiveData` in `frontend/lib/hooks.ts`. **No TanStack Query / SWR / Redux / Zustand** (despite AGENTS.md mentioning TanStack Query — the actual codebase uses the custom hooks).

**Optional/Local AI:**
- `llama-cpp-python` — optional, NOT in `requirements.txt`; loaded lazily if installed for GGUF inference (`backend/app/providers/gemma.py:97`).
- Ollama sidecar — `ollama/ollama:latest` in `docker-compose.yml` (service `ollama`), HTTP at `OLLAMA_HOST` (default `http://localhost:11434`).

## Configuration

**Environment:**
- pydantic-settings `Settings` reads `.env` from repo root / `backend/` / CWD (`backend/app/core/config.py:9-14`).
- Root `.env` (present, gitignored) and `.env.example` (template) exist — contents not examined here; never commit real values (`.gitignore` excludes `.env`, `*.env`, `!.env.example`).
- Key settings (with defaults from `backend/app/core/config.py`): `DATABASE_URL` (local `postgresql+asyncpg://…@localhost:5432/metaradar`), `REDIS_URL`, `SECRET_KEY`, `APP_ENV`, `CORS_ORIGINS`, `DEMO_MODE`, `SESSION_COOKIE_SECURE`/`SESSION_COOKIE_SAMESITE`, `AI_PROVIDER` (`auto|local|gemini|off`), `LLM_PROVIDER` (`local|xai|auto`), `GEMINI_API_KEY`, `GEMINI_MODEL` (`gemini-2.5-flash`), `XAI_API_KEY`/`GROK_API_KEY` + `ENABLE_GROK_FALLBACK`, `OLLAMA_HOST`/`OLLAMA_MODEL` (`gemma3:4b`), `NEWSAPI_KEY`/`NEWS_API_KEY`, `NCBI_API_KEY`/`NCBI_TOOL`/`NCBI_EMAIL`, `OPENFDA_API_KEY`, `METARADAR_API_KEY` (optional API-key auth), `ENABLE_BACKGROUND_SCHEDULER` + per-source `SCHEDULER_*_INTERVAL_MINUTES`, `EMBEDDING_MODEL`/`EMBEDDING_DIMENSION`.
- Production guard: `validate_production_settings()` refuses default `SECRET_KEY`, `DEMO_MODE=true`, or wildcard CORS in production (`backend/app/core/config.py:182-193`).
- Domain config: `config/haemophilia.yaml` (diseases, assets, red-team rules) loaded by `backend/app/core/domain_config.py`.

**Build:**
- `backend/alembic.ini` (script_location `alembic`, URL overridden by `DATABASE_URL` env).
- `frontend/tsconfig.json` (strict, path alias `@/*` → frontend root), `frontend/next.config.mjs`, `frontend/eslint.config.mjs`, `frontend/postcss.config.mjs`.
- `pytest.ini` (repo root: `asyncio_mode=auto`, `pythonpath = backend .`, marker `live` for external-service tests).
- Deployment IaC: `render.yaml` (backend), `netlify.toml` (frontend), `docker-compose.yml` (local Postgres 16 + Redis 7 + backend + backend-gpu + frontend + ollama).

## Platform Requirements

**Development:**
- Python 3.11+, Node >= 20.9.0, pnpm 9, Docker (for `docker compose up -d postgres redis`), optional Ollama for local reasoning.
- One-command start: `python start.py` (or `python start.py --mock` for offline demo data).

**Production:**
- Backend: Render free tier (`render.yaml`, health check `/api/v1/health`), Python 3.13.5, runs migrations at boot (`backend/run.py`).
- Frontend: Netlify (`netlify.toml`, `@netlify/plugin-nextjs`, publish `.next`), Node 20.
- Database: Supabase PostgreSQL 16 + pgvector (free tier; `docs/DEPLOYMENT.md`); auto-pauses after 7 days idle.
- Split-origin cookies: `SESSION_COOKIE_SAMESITE=none`, `SESSION_COOKIE_SECURE=true` set in `render.yaml` for Netlify↔Render cross-origin auth.

---

*Stack analysis: 2026-12-03*
