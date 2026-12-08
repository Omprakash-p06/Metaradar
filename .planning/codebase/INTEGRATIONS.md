---
last_mapped_commit: 6ae5eed54790f275b48bebadf43b28acbb305bb6
last_mapped_at: 2026-12-03
---
# External Integrations

**Analysis Date:** 2026-12-03

## APIs & External Services

**Data-source connectors** (all in `backend/app/connectors/`, instantiated in `backend/app/connectors/__init__.py` as `ALL_CONNECTORS`, polled by `backend/app/services/scheduler.py`):

- **PubMed / NCBI E-utilities** — biomedical literature search
  - Endpoints: `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi`, `efetch.fcgi`
  - Client: `httpx` via `backend/app/connectors/base.py` (`SourceConnector._fetch_with_retry`)
  - Auth: optional `NCBI_API_KEY` query param + `NCBI_TOOL`/`NCBI_EMAIL` (`backend/app/connectors/pubmed.py:80-110`, `backend/app/core/config.py:156-158`)
  - File: `backend/app/connectors/pubmed.py`
- **ClinicalTrials.gov API v2** — trial registry studies
  - Endpoint: `https://clinicaltrials.gov/api/v2/studies` (`backend/app/connectors/clinical_trials.py:31`)
  - Auth: none (public API)
- **NewsAPI.org** — news aggregation
  - Endpoint: `https://newsapi.org/v2/everything` (`backend/app/connectors/newsapi.py:34`)
  - Auth: `X-Api-Key` header from `NEWSAPI_KEY` (or legacy `NEWS_API_KEY`) — key **required**; missing key returns a `CONFIGURATION_ERROR` (`backend/app/core/config.py:199-202`)
- **openFDA** — FDA drug approvals
  - Endpoint: `https://api.fda.gov/drug/drugsfda.json` (`backend/app/connectors/fda.py:32`)
  - Auth: optional `OPENFDA_API_KEY` for higher rate limits; also pulls MedWatch RSS (`https://www.fda.gov/safety/medwatch`)
- **RSS feeds (keyless)** — parsed with stdlib XML in connector modules:
  - EMA: `https://www.ema.europa.eu/en/medicines/rss` (`backend/app/connectors/ema.py:32`)
  - Fierce Pharma: `https://www.fiercepharma.com/rss/xml` (`backend/app/connectors/fierce_pharma.py:32`)
  - Economic Times Pharma: `https://pharma.economictimes.indiatimes.com/rss/topstories` (`backend/app/connectors/et_pharma.py:32`)
  - BioPharma Dive: `https://www.biopharmadive.com/feeds/news/` (`backend/app/connectors/biopharma_dive.py:33`)

**AI / LLM providers** (fallback chain implemented in `backend/app/providers/factory.py` — Local Gemma → Gemini → Grok → deterministic degraded mode):

- **Google Gemini** — cloud reasoning (free tier)
  - Endpoint: `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` (`backend/app/providers/gemini.py:36,110`), model `gemini-2.5-flash`, raw `httpx` (no Google SDK installed)
  - Auth: `GEMINI_API_KEY` (server-side only; injected via Render env, never exposed to client)
  - **Privacy gate enforced before any transmission**: only `PUBLIC`/`SYNTHETIC` payloads pass `validate_privacy_gate()`; text additionally scrubbed by `PIIPHIScrubber` (`backend/app/providers/gemini.py:78,214`, `backend/app/services/pii.py:41`). `GENERATE_ACTIONS` capability deliberately excluded.
- **xAI Grok** — optional hosted fallback
  - Endpoint: `https://api.x.ai/v1/chat/completions` (`backend/app/providers/grok.py:24`)
  - Auth: `XAI_API_KEY` (alias `GROK_API_KEY`), gated by `ENABLE_GROK_FALLBACK` (default `false`); same privacy gate as Gemini
- **Local Gemma (dual engine)** — default reasoning
  - **Ollama daemon**: `OLLAMA_HOST` (default `http://localhost:11434`), model `gemma3:4b` (`backend/app/providers/gemma.py:80`, `docker-compose.yml` service `ollama`)
  - **GGUF via llama-cpp-python**: scans root `models/*.gguf` (`backend/app/providers/gemma.py:34-52`); `llama-cpp-python` is optional and not in `requirements.txt`
- **Degraded "BART" mode** — never-crash terminal fallback (`backend/app/providers/degraded.py`): deterministic truncation/bullet formatting, no external call, metadata reports `reasoning_available=false`, `actions_available=false`.

**Privacy boundary (mandatory for ALL external AI calls):**
- `PIIPHIScrubber.scrub()` + `validate_privacy_gate()` block `PATIENT_IDENTIFIABLE`, `CONFIDENTIAL`, `INTERNAL`, `UNKNOWN` classifications before any egress (`backend/app/providers/base.py:15-21`, `backend/app/services/pii.py`).

## Data Storage

**Databases:**
- **PostgreSQL 16 + native pgvector** — primary store (local: `pgvector/pgvector:pg16` in `docker-compose.yml`; production: Supabase free tier per `docs/DEPLOYMENT.md`)
  - Connection: `DATABASE_URL` (normalized to `postgresql+asyncpg://` by validator in `backend/app/core/config.py:34-55`)
  - Client: SQLAlchemy 2.0 async + asyncpg (`backend/app/db/session.py`, pool_size 10 / max_overflow 20 / pool_pre_ping)
  - Migrations: Alembic, 16 revisions in `backend/alembic/versions/`, applied at deploy by `backend/run.py`
  - Vectors: 384-dim `Vector` column on `signals` (`backend/app/models/__init__.py:294`) with HNSW index; hybrid retrieval in `backend/app/services/vector_query.py`
  - WORM audit: append-only `audit_logs` guarded by PostgreSQL trigger `block_audit_log_mutation` (see `docs/rules/SECURITY_STANDARDS.md`)

**Caching / Queues:**
- **Redis 7** (optional) — `redis://localhost:6379/0` via `REDIS_URL` (`redis.asyncio` in `backend/app/api/v1/endpoints/cache.py`). The backend MUST boot and operate when `REDIS_URL` is empty/disabled; `POST /api/v1/cache/clear` returns `cache_unavailable` gracefully.

**File Storage:**
- Local filesystem only — root `models/` (GGUF weights, gitignored), `data/synthetic_signals.json` (demo seed), `logs/` (local process logs). No S3/object storage integration detected.

**Embeddings:**
- Computed in-process by fastembed (ONNX, CPU) — model `sentence-transformers/all-MiniLM-L6-v2` at 384 dims (`backend/app/services/embeddings.py`). No external embedding API.

## Authentication & Identity

**Auth Provider:**
- **Custom session-cookie auth — no external IdP** (no OAuth/OIDC/JWT/Supabase-Auth usage found in code; JWT appears only in design docs `docs/3_SOFTWARE_DESIGN_DOCUMENT.md`, not implementation).
  - Implementation: `backend/app/core/security.py` + `backend/app/services/auth_service.py` + `backend/app/api/deps.py`
  - Password hashing: bcrypt (`hash_password`/`verify_password`)
  - Session: random token → SHA-256 hash stored in `sessions` table; cookie `metaradar_session` signed with `itsdangerous.TimestampSigner(SECRET_KEY)`; absolute TTL `SESSION_LIFETIME_SECONDS` (8h) + idle timeout `SESSION_LIFETIME` idle `SESSION_IDLE_TIMEOUT_SECONDS` (1h)
  - CSRF: double-submit cookie `metaradar_csrf` + `X-CSRF-Token` header, HMAC-SHA256 bound to session (`generate_session_bound_csrf`); enforced by `require_csrf`/`require_mutation_auth` (`backend/app/api/deps.py:166,211`)
  - Cookie hardening: `SameSite` defaults to `none`+`Secure` in production (`config.py:85-98`); set in `render.yaml`
  - Rate limits: `AUTH_RATE_LIMIT_PER_MINUTE` (5), `MUTATION_RATE_LIMIT_PER_MINUTE` (60)
  - Roles: seeded demo personas per role (`backend/app/services/auth_service.py`, `DEMO_PASSWORD_*` settings) with `require_role(...)` RBAC dependency
- **Optional service-to-service key:** `X-API-Key` header checked when `METARADAR_API_KEY` is set; local dev stays open when unset (`backend/app/api/deps.py:212-215`)
- **Frontend:** cookie-based with `credentials: 'include'` + CSRF header attachment in `apiFetch` (`frontend/lib/api.ts:246-276`); auth state in `frontend/context/AuthContext.tsx`.

## Monitoring & Observability

**Error Tracking:**
- None (no Sentry/Datadog/OTel SDK detected).

**Logs:**
- **structlog** JSON logs (`backend/app/core/logging.py`, `configure_structlog(json_logs=True)` in `backend/app/main.py`), with a `_scrub_secrets` processor redacting `api_key|password|token|secret|authorization|jwt` patterns (`backend/app/core/logging.py:12`, regex in `backend/app/core/redact.py:16`).
- **Request correlation:** custom `CorrelationIdMiddleware` emits `x-request-id` (`backend/app/core/middleware.py:11`, `asgi-correlation-id` also in requirements).
- **Health/observability endpoints:** `backend/app/api/v1/endpoints/health.py` (`/health`, `/health/ready`, `/health/models`, `/health/connectors`), `backend/app/api/v1/endpoints/observability.py` (`/observability/activity`, `/sources/health`, `/scheduler`).
- Scheduler status exposed at `/api/v1/scheduler` for autonomous connector ingestion (`backend/app/services/scheduler.py`).
- No frontend error tracking; local `logs/frontend.log` written by `start.py`.

## CI/CD & Deployment

**Hosting:**
- **Frontend:** Netlify — `netlify.toml` (base `frontend`, `pnpm run build`, `@netlify/plugin-nextjs`, security headers X-Frame-Options DENY etc.), live URL `https://mtradar-app.netlify.app/`
- **Backend:** Render free tier — `render.yaml` (`metaradar-api`, Python 3.13.5, `python run.py`, health check `/api/v1/health`), live URL `https://metaradar-api.onrender.com/`
- **Database:** Supabase free tier PostgreSQL 16 + pgvector (`docs/DEPLOYMENT.md`); pauses after 7 days idle — app surfaces explicit "database paused" diagnostics (`backend/app/api/v1/endpoints/auth.py:101`)
- **Local orchestration:** `docker-compose.yml` (postgres, redis, backend, backend-gpu, frontend, ollama) + `python start.py`

**CI Pipeline:**
- **GitHub Actions** — `.github/workflows/ci.yml`, single job `test-and-verify` on push (`main`, `develop`, `feature/*`) and PRs:
  1. Service containers: `pgvector/pgvector:pg16` + `redis:7-alpine`
  2. Python 3.11 → `pip install -r backend/requirements.txt` → `alembic upgrade head` → `python backend/app/db/seed.py`
  3. `pytest -v` (with `LLM_PROVIDER=local`)
  4. Contract gate: `python scripts/export_openapi.py` then `git diff --exit-code frontend/types/api.ts`
  5. pnpm 9 + Node 22 → `tsc --noEmit` → `pnpm run check:banned-classes` → `pnpm lint` → `pnpm build`
- No auto-deploy workflow in-repo; Render/Netlify deploy on `main` push via their own integrations.

## Environment Configuration

**Required env vars (critical):**
- `DATABASE_URL` — Postgres connection (required in any non-local env; `render.yaml` marks it `sync: false`)
- `SECRET_KEY` — session signing (Render auto-generates; production refuses the dev default)
- `CORS_ORIGINS` — comma-separated allowlist (wildcard forbidden in production)
- `GEMINI_API_KEY` — cloud AI (optional; falls back through chain when absent)
- `NEXT_PUBLIC_API_URL` — frontend→backend base URL (`frontend/lib/api.ts:171`, defaults `http://localhost:8000/api/v1`)

**Optional/integration keys:**
- `NEWSAPI_KEY` (required only for the NewsAPI connector), `NCBI_API_KEY`, `OPENFDA_API_KEY`, `XAI_API_KEY`/`GROK_API_KEY` + `ENABLE_GROK_FALLBACK`, `METARADAR_API_KEY`, `REDIS_URL`, `OLLAMA_HOST`/`OLLAMA_MODEL`, `DEMO_MODE` (must be `false` in production), `SESSION_COOKIE_SAMESITE`/`SESSION_COOKIE_SECURE`, `ENABLE_BACKGROUND_SCHEDULER` + `SCHEDULER_*` intervals.

**Secrets location:**
- Root `.env` (gitignored; present locally — contents not examined) with `.env.example` as the committed template; production secrets injected via Render dashboard env vars and Netlify build env (per `docs/DEPLOYMENT.md`). Never committed — `.gitignore` excludes `.env`, `*.env`, `credentials*`.

## Webhooks & Callbacks

**Incoming:**
- None — no webhook endpoints detected in `backend/app/api/`. Ingestion is pull-based via the in-process `SourceScheduler` (`backend/app/services/scheduler.py`, per-connector intervals 15–60 min, jitter 10%, exponential backoff, global semaphore of 4 concurrent fetches).

**Outgoing:**
- None — no outbound webhook/notify integrations (Slack/email/PagerDuty) detected. User-facing alerts are in-app only (`confluence` alerts, observability endpoints).

---

*Integration audit: 2026-12-03*
