---
last_mapped_commit: 6ae5eed54790f275b48bebadf43b28acbb305bb6
last_mapped_at: 2026-12-03
---
# Codebase Concerns

**Analysis Date:** 2026-12-03

## Tech Debt

**God files / oversized modules:**
- Issue: Several files concentrate too much responsibility, making changes risky and reviews slow.
- Files:
  - `frontend/components/metaradar.tsx` (3,140 lines) — shell, navigation, dashboard, KPI, radar, trend chart, and shared primitives (`SectionTitle`, `Card`, `Badge`) all in one file; imported by ~12 other components, so any edit risks the whole UI.
  - `backend/app/api/v1/endpoints/signals.py` (1,838 lines) — 13 routes (CRUD, review FSM, approvals, overview aggregation, Athena RAG + SSE streaming) in one router module.
  - `frontend/lib/api.ts` (1,144 lines) — every API call plus cold-start retry logic, SSE parsing, and CSRF handling.
  - `backend/app/db/seed.py` (1,107 lines), `frontend/components/signals/SignalDetailWorkspace.tsx` (1,086 lines).
- Impact: High blast radius per change; merge conflicts; hard to test in isolation.
- Fix approach: Extract UI primitives from `metaradar.tsx` into `frontend/components/ui/` (they are already imported as named exports); split `signals.py` into `signals_crud.py`, `signal_reviews.py`, `athena.py`; move cold-start/retry helpers out of `api.ts` into `frontend/lib/http.ts`.

**Unused security dependencies (dead code that looks like protection):**
- Issue: `backend/app/api/deps.py` defines `require_role` (line 154), `require_mutation_auth` (line 211), and `mutation_rate_limit` (line 225), but none are referenced by any router in `backend/app/api/v1/endpoints/`. RBAC is instead hand-rolled inline (e.g. `resolve_signal_approval` at `backend/app/api/v1/endpoints/signals.py:926-934`).
- Impact: Readers assume middleware-level protection exists; it does not. A future endpoint that adds `require_role` will behave differently from inline checks.
- Fix approach: Either wire `require_role`/`mutation_rate_limit` into routers as the single RBAC/rate-limit path and delete inline role checks, or delete the unused deps to stop implying coverage.

**In-process rate limiting:**
- Issue: `_rate_buckets` / `_auth_rate_buckets` are module-level dicts in `backend/app/api/deps.py:24-25`. They reset on restart, are not shared across workers, and bucket keys (client IPs) are never evicted.
- Impact: Limits are advisory only in production; unbounded key growth is a slow memory leak.
- Fix approach: Move to Redis (already optional in the stack — `REDIS_URL`) or a bounded LRU with periodic pruning.

**Dead retention config:**
- Issue: `settings.RAW_SIGNAL_RETENTION_DAYS` (`backend/app/core/config.py:145`) and `IngestionService.prune_expired_bronze` (`backend/app/services/ingestion.py:229`) exist, but nothing calls the pruner (no scheduler job, no endpoint).
- Impact: `raw_signals_bronze` grows without bound; documented retention policy is not enforced.
- Fix approach: Schedule `prune_expired_bronze()` in `backend/app/services/scheduler.py` daily cycle.

**Dual lockfiles + non-reproducible installs:**
- Issue: `frontend/package-lock.json` (npm) and `frontend/pnpm-lock.yaml` (pnpm) both exist; `package.json` declares `packageManager: pnpm@9.15.5`. CI runs `pnpm install --frozen-lockfile=false` (`.github/workflows/ci.yml:98`) and `netlify.toml` sets `PNPM_FLAGS = "--frozen-lockfile=false"`.
- Impact: CI/Netlify can silently resolve different dependency versions than local — the classic "works in CI, breaks in prod" vector.
- Fix approach: Delete `frontend/package-lock.json`, switch both CI and Netlify to `--frozen-lockfile` (or `pnpm install --frozen-lockfile`), and pin Node (Netlify says `NODE_VERSION=20`, CI uses Node 22, `package.json` engines say `>=20.9.0`).

**Weak contract-drift pytest:**
- Issue: `tests/test_contract_drift.py` only asserts that a handful of `export interface X` strings exist in `frontend/types/api.ts` — it does not diff schemas field-by-field. The real drift gate is the CI step `python scripts/export_openapi.py && git diff --exit-code frontend/types/api.ts` (`.github/workflows/ci.yml:74-79`).
- Impact: `pytest` alone reports "contract sync PASS" while real drift can exist; local verification is misleading.
- Fix approach: Have the pytest invoke `scripts/export_openapi.py` logic and compare parsed schemas, or clearly document that the pytest is a smoke check only.

**Broad `except Exception` in endpoint handlers:**
- Issue: `backend/app/api/v1/endpoints/feedback.py` wraps every handler in `try/except Exception` returning generic 500s (lines 30-43, 101-111, 147-157); `backend/app/api/v1/endpoints/search.py:61-67` catches all exceptions as 503. Many connectors use `except Exception as e:  # noqa: BLE001` (e.g. `backend/app/connectors/fda.py:143`).
- Impact: Programming errors (AttributeError, TypeError) become indistinguishable from infrastructure failures; masks real bugs behind "Failed to record stakeholder feedback."
- Fix approach: Catch domain-specific exceptions (`SearchError` is already handled separately in `search.py`); let unexpected exceptions hit the global handler in `backend/app/main.py:94` which logs with structlog.

## Known Bugs

**Client-IP rate limiting is wrong behind the Render proxy:**
- Symptoms: Auth rate limit (`AUTH_RATE_LIMIT_PER_MINUTE=5`, `backend/app/core/config.py:75`) is keyed on `request.client.host` (`backend/app/api/deps.py:73`), with no `X-Forwarded-For` handling anywhere (`grep X-Forwarded-For backend/` → no matches).
- Files: `backend/app/api/deps.py:68-83`, `backend/app/api/deps.py:225-239`
- Trigger: On Render (`render.yaml`), every request appears to come from the same proxy IP → all users share one 5-login-per-minute bucket, so a handful of failed logins can lock out every user; conversely with a spoofable client IP the limit is bypassable.
- Workaround: None in code. Fix: honor `X-Forwarded-For` only from trusted proxies, or rate-limit per session/account.

**CSRF validation enforced on exactly one route:**
- Symptoms: `require_csrf` is applied only to `POST /auth/logout` (`backend/app/api/v1/endpoints/auth.py:238`). All other mutating endpoints (`/signals/{id}/review`, `/signals/{id}/request-approval`, `/signals/{id}/resolve-approval`, `/feedback`, `/pipeline/run`, `/ingestion/run`, `/cache/clear`) validate the session cookie but never validate the `X-CSRF-Token` that `frontend/lib/api.ts:267-274` dutifully sends.
- Files: `backend/app/api/deps.py:166-208` (implementation), `backend/app/api/v1/endpoints/signals.py:673-681, 795-803, 921-930`
- Trigger: Production runs `SESSION_COOKIE_SAMESITE=none` (`render.yaml`), i.e. cookies are sent cross-site — exactly the configuration where CSRF matters. A malicious page can POST to `/api/v1/signals/{id}/review` with the victim's session cookie.
- Workaround: None. Fix: apply `Depends(require_csrf)` to every mutating route (router-level `dependencies=[Depends(require_csrf)]` on the signals/feedback/pipeline/ingestion/cache routers).

**Config file loads `.env` from four candidate paths including CWD-relative:**
- Symptoms: `Settings` (`backend/app/core/config.py:9-14`) loads `ROOT/.env`, `backend/.env`, `.env`, `../.env` in order.
- Files: `backend/app/core/config.py:9-14`
- Trigger: Running from a different working directory silently picks a different `.env`, producing "works on my machine" config divergence.
- Workaround: Always launch via `python start.py` / `backend/run.py`. Fix: resolve only root-anchored paths.

## Security Considerations

**Unauthenticated mutating endpoints (highest priority):**
- Risk: Anyone who can reach the API can trigger expensive operations and destroy cache state without a session.
- Files:
  - `backend/app/api/v1/endpoints/pipeline.py:18-25` — `POST /pipeline/run` (full LangGraph pipeline, no auth)
  - `backend/app/api/v1/endpoints/ingestion.py:41-46, 61-66` — `POST /ingestion/run`, `POST /ingestion/sync-live` (live external API calls + pipeline, no auth)
  - `backend/app/api/v1/endpoints/cache.py:16-17` — `POST /cache/clear` runs `flushdb()` on Redis, no auth
  - `backend/app/api/v1/endpoints/feedback.py:23-29, 69-74, 136-142` — feedback/recalibration writes, no auth
- Current mitigation: None on these routes. `require_mutation_auth` (`backend/app/api/deps.py:211`) exists but is unused and is itself a no-op unless `METARADAR_API_KEY` is set.
- Recommendations: Add `Depends(get_current_user)` + `Depends(require_csrf)` + `Depends(mutation_rate_limit)` to all POST routes above; restrict `POST /cache/clear` to ADMIN.

**Unauthenticated read of sensitive intelligence:**
- Risk: `GET /signals/{signal_id}`, `GET /signals/{signal_id}/audit-history`, `GET /signals/{signal_id}/decision-object`, `GET /overview` (`backend/app/api/v1/endpoints/signals.py:627-628, 1048-1049, 1167-1168, 1292-1293`) have no `get_current_user` dependency, while sibling list routes do (`signals.py:418, 515, 574`). Audit trails (who reviewed what, WORM log contents) are exposed anonymously.
- Current mitigation: Partial — list endpoints require auth, detail/audit/overview do not.
- Recommendations: Apply `get_current_user` uniformly; if anonymous demo browsing is required, gate audit-history and decision-object behind auth explicitly.

**Unauthenticated LLM endpoints (cost + abuse):**
- Risk: `POST /athena` and `POST /athena/stream` (`backend/app/api/v1/endpoints/signals.py:1539-1540, 1641-1642`) have no auth dependency. With `AI_PROVIDER=gemini` (`render.yaml`), anonymous callers consume the Gemini quota and can probe the prompt pipeline. Privacy gate (`backend/app/providers/gemini.py:78-95`) still blocks non-PUBLIC payloads, so data leakage is mitigated, but cost/DoS is not.
- Recommendations: Require session auth (or `require_mutation_auth`) and add per-IP rate limiting on Athena routes.

**Hardcoded demo credentials committed to the repository:**
- Risk: `backend/app/core/config.py:67-74` contains default demo passwords (`MedAffairs2026!`, `Admin2026!`, `Leader2026!`, …) and `DEMO_MODE: bool = True` is the default (`config.py:64`). `tests/test_login_credentials.py` pins these values.
- Files: `backend/app/core/config.py:64-74`, `backend/app/services/auth_service.py:71-81`
- Current mitigation: `validate_production_settings()` (`backend/app/core/config.py:182-193`) refuses to boot in `APP_ENV=production` with `DEMO_MODE=true`; `render.yaml` sets `DEMO_MODE=false`. Auto-seed is gated by `DEMO_MODE` (`auth_service.py:88`).
- Recommendations: Any environment that is not a controlled demo must set `DEMO_MODE=false`; consider non-default random demo passwords so a misconfigured deploy does not ship known credentials.

**Default secrets in code:**
- Risk: `SECRET_KEY: str = "dev-secret-change-in-production"` (`backend/app/core/config.py:59`) and `DATABASE_URL` default with password `metaradar_pass` (`config.py:31`) are committed.
- Current mitigation: Production boot guard rejects the default `SECRET_KEY` (`config.py:188-189`); `render.yaml` uses `generateValue: true` for `SECRET_KEY`.
- Recommendations: Keep the guard; never deploy without overriding `DATABASE_URL`.

**CSP allows inline scripts:**
- Risk: `Content-Security-Policy: script-src 'self' 'unsafe-inline'` in `backend/app/core/middleware.py:85-93` substantially weakens XSS defense.
- Recommendations: Move to nonce-based CSP or `'unsafe-inline'` removal once Next.js inline script needs are handled; note the frontend also ships its own headers via `netlify.toml` (two header sources can diverge — Netlify headers do not include CSP).

**`.env` present at repo root:**
- Note: `/home/omprakash/Documents/Metaradar/.env` exists (contents not read). It is correctly gitignored (`.gitignore` lines `*.env` with `!.env.example`) and `git ls-files` shows only `.env.example` tracked — no secret leak detected in version control.

**No `TODO`/`FIXME`/`HACK` markers:**
- Note: `grep -rn "TODO|FIXME|HACK|XXX"` across `backend/` and `frontend/` source returns zero matches. Debt in this repo is structural, not annotated.

## Performance Bottlenecks

**`GET /overview` N+1 queries:**
- Problem: The dashboard endpoint issues one `COUNT` query per development (10 max) and one `SELECT` per confluence (10 max) inside Python loops.
- Files: `backend/app/api/v1/endpoints/signals.py:1315-1335` (per-development count loop), `signals.py:1338-1356` (per-confluence signal query loop)
- Cause: Two loops each execute `await db.execute(...)` per row instead of grouped aggregates.
- Improvement path: Single `GROUP BY development_id` aggregate for counts and one batched query for confluence signals; the endpoint already reports its own `latency_ms` (`signals.py:1366`), so the win is measurable.

**Athena evidence retrieval runs multiple sequential DB round-trips:**
- Problem: `_retrieve_athena_evidence` (`backend/app/api/v1/endpoints/signals.py:1420`) does embedding + vector search + a broad fallback query (`.limit(5)` at line 1511) before streaming; blocking `run_in_executor` embedding calls (`backend/app/services/embeddings.py:84,92`) occupy a default executor thread per request.
- Cause: Default ThreadPoolExecutor shared with all other `run_in_executor` work (also used by `backend/app/providers/gemma.py:218,241`).
- Improvement path: Dedicated bounded executor for embeddings/LLM; cap `top_k` and reuse the query embedding across primary + fallback passes.

**Synchronous GGUF generation on the event loop's default executor:**
- Problem: `_generate_with_local_gguf` (`backend/app/providers/gemma.py:147,241`) runs CPU/GPU-bound local inference via `loop.run_in_executor(None, ...)` — the shared default pool.
- Cause: No dedicated inference queue; concurrent Athena requests can starve embedding and other executor work.
- Improvement path: Single-worker inference executor (models are not reentrant anyway) with request queueing.

**Scheduler triggers a full pipeline run per connector cycle:**
- Problem: After every connector run that discovers records, `PipelineRunner.run(batch_size=50)` executes (`backend/app/services/scheduler.py:194-200`) — up to 9 connectors × every 15-60 minutes.
- Cause: Per-connector pipeline triggering instead of debounced coalesced runs.
- Improvement path: Coalesce triggers (debounce 5 min) so multiple connectors discovered in the same window share one pipeline run.

**In-memory cold-start retry amplification:**
- Problem: `apiFetch` retries idempotent GETs 3× with 2s base delay on 502/503/504 (`frontend/lib/api.ts:236-245`), and multiple components mount parallel GETs.
- Cause: Render free-tier cold start (~50s) means every widget independently retries during the same window.
- Improvement path: Share a single in-flight warm-up promise (the `coldStartListeners` seam at `api.ts:204-215` already exists — extend it to dedupe retries).

## Fragile Areas

**Privacy gate (`PIIPHIScrubber` → external providers):**
- Files: `backend/app/services/pii.py`, `backend/app/providers/gemini.py:78-95`, `backend/app/providers/grok.py:64-94`, `backend/app/api/v1/endpoints/signals.py` (scrub before Athena)
- Why fragile: This is the HIPAA-adjacent trust boundary; heuristic regex scrubbing has inherent false-negative risk for novel PII formats, and classification defaults to `UNKNOWN` (blocked) only if callers pass classification correctly.
- Safe modification: Never relax `validate_privacy_gate` to accept `INTERNAL`/`CONFIDENTIAL`; any change to `PIIPHIScrubber.scrub` must keep `tests/test_privacy_boundary.py` and `tests/test_codebase_concerns.py::test_pii_scrubber_clinical_identifiers` green; add fixtures for each new PII pattern.
- Test coverage: Good — `tests/test_privacy_boundary.py`, `tests/test_codebase_concerns.py`.

**WORM audit log:**
- Files: `backend/app/models/` (`AuditLog`), PostgreSQL trigger `block_audit_log_mutation`, enforced in `tests/test_security.py:147-235`
- Why fragile: Protection is DB-trigger + ORM-event based; a new migration that drops/recreates the trigger, or raw SQL `DELETE`, silently breaks immutability.
- Safe modification: Never edit historical migrations (`alembic/versions/` has 16 files); verify with `tests/test_security.py::test_audit_log_*` after any schema change.
- Test coverage: Strong for the trigger; individual endpoints write audit rows in `tests/test_approval_workflow.py`.

**Review state machine (signal FSM):**
- Files: `backend/app/api/v1/endpoints/signals.py:352` (`validate_state_transition`), `backend/app/services/review` paths, `tests/test_review_state_machine.py`
- Why fragile: Transition rules live in an endpoint module rather than the model/service layer; adding a route that mutates status can bypass the FSM.
- Safe modification: Route all status changes through `validate_state_transition`; add a case to `tests/test_review_state_machine.py` for each new transition.

**Contract sync (Pydantic ↔ TypeScript):**
- Files: `backend/app/schemas/__init__.py` (656 lines), `frontend/types/api.ts`, generator `scripts/export_openapi.py`
- Why fragile: `frontend/types/api.ts` is generated but also hand-edited risk — the CI gate (`git diff --exit-code`) fails the build on drift, and the pytest gate is only a smoke check (see Tech Debt).
- Safe modification: Edit Pydantic schemas → run `python scripts/export_openapi.py` → commit both; never hand-edit `frontend/types/api.ts`.

**Startup auto-seed swallows failures:**
- Files: `backend/app/main.py:48-56` — `except Exception as e: logger.debug("Startup auto-seed skipped/failed: %s", e)`
- Why fragile: If demo user/source seeding fails, the app boots "healthy" with missing roles/sources; the failure is logged at `debug` level (invisible by default).
- Safe modification: Raise to `logger.warning`/`error`; add a health check that verifies canonical sources exist.

**Test DB cleanup relies on title patterns:**
- Files: `tests/conftest.py:24-41` deletes `Signal` rows matching 14 LIKE patterns, swallowing all exceptions.
- Why fragile: A test that creates a signal with a different title leaks rows into the shared dev DB; `except Exception: pass` hides cleanup failures.
- Safe modification: New tests must use one of the listed title prefixes or extend the pattern list; prefer per-test transactions long-term.

**ESLint config is minimal and excludes a path that no longer exists:**
- Files: `frontend/eslint.config.mjs` — only `@next/next` plugin rules; `ignores` includes `src/` (legacy tree already removed per `docs/audits/CONCERNS_VERIFICATION_MATRIX.md` H-FE1).
- Why fragile: No `typescript-eslint` rules — type-unsafe patterns (`any` in 15 files, ~20 in `frontend/lib/api.ts`) pass lint. The banned-classes gate (`scripts/check-banned-classes.mjs`) explicitly skips `metaradar.tsx` (`file !== 'metaradar.tsx'`), the largest styling consumer.
- Safe modification: When touching lint config, add `typescript-eslint` recommended rules gradually (many existing `any` hits will need cleanup first); do not remove `check:banned-classes` from CI.

## Scaling Limits

**Render free tier (backend):**
- Current capacity: Single free instance, 50s cold start, `REDIS_URL=""` (empty in `render.yaml`) — all rate limiting, caching, and scheduler state are per-process in-memory.
- Limit: Multiple workers or a second instance would duplicate scheduler work (mitigated only by `pg_try_advisory_lock`, `backend/app/db/session.py:43-58`) and split rate-limit buckets; `flushdb()`-style cache ops become no-ops.
- Scaling path: Provide `REDIS_URL`, move rate limiting/caching to Redis, run ≥2 instances only after scheduler lock + rate-limit store are externalized.

**Supabase free-tier database auto-pause:**
- Current capacity: Pauses after 7 inactivity days; `backend/app/db/session.py:48-58` and `backend/app/api/v1/endpoints/health.py:54-68` handle failures with diagnostic messages.
- Limit: First request after pause fails (cold DB) — the global handler maps DB errors to 503 with guidance (`backend/app/main.py:104-114`), but the background scheduler jobs will count failures and back off (`SCHEDULER_FAILURE_THRESHOLD=3`, `config.py:175`).
- Scaling path: Health-check warm-up ping on a cron; keep backoff behavior (it already exists) as the safety net.

**NewsAPI free tier:**
- Current capacity: 100 requests/day, enforced by quota governor in `backend/app/services/scheduler.py:153-163` (skips cycle when `quota_remaining < 15`, 90-min forced backoff).
- Limit: Documented in `docs/rules/METARADAR_MASTER_PLAN_v5.0.md` §11.1 — demo/testing only; 24h article delay.
- Scaling path: Paid plan or alternative wire sources; current governor is the correct mitigation.

**Local LLM hardware (RTX 3050, 4GB VRAM):**
- Current capacity: Gemma 3 4B Q4 (~2.6 GB) + KV cache; fallback chain Gemma → Grok (if enabled) → BART degraded (`backend/app/providers/factory.py`).
- Limit: Documented in Master Plan §11.2 — inference may fail to initialize under context pressure; single-queue executor (see Performance) will serialize concurrent Athena requests.
- Scaling path: Keep degraded BART path; do not assume concurrent local inference throughput.

## Dependencies at Risk

**`pnpm install --frozen-lockfile=false` (CI + Netlify):**
- Risk: Dependency drift between lockfile and installed tree — builds are not reproducible.
- Impact: A breaking transitive release can fail the next deploy with no code change.
- Migration plan: Switch to frozen lockfile; delete `frontend/package-lock.json`; align Node 20/22.

**Dual package managers in `frontend/`:**
- Risk: `package-lock.json` and `pnpm-lock.yaml` disagree (different mtimes/sizes); contributors running `npm install` corrupt the intended tree.
- Impact: "It builds on my machine" divergence.
- Migration plan: Remove `package-lock.json`; add `packageManager` enforcement (already declared — enforce with `corepack enable` in CI).

**Pinned-but-aging AI stack (`langgraph>=0.2.0`, `fastembed>=0.4.0`):**
- Risk: Lower-bound-only pins in `backend/requirements.txt` mean CI resolves latest on every run (no lockfile for Python either — no `requirements.lock`/`poetry.lock`).
- Impact: Same drift class as frontend; a langgraph major could break `backend/app/workflows/runner.py` silently.
- Migration plan: Generate and commit a pinned lock (`pip-compile` or `uv pip compile`).

**`skipLibCheck: true` + `strict: true` (`frontend/tsconfig.json`):**
- Risk: Third-party `.d.ts` errors hidden; strictness still enforced for own code (good).
- Impact: Type errors in dependency surfaces surface only at runtime.
- Migration plan: Acceptable tradeoff; revisit if upgrading Next/React major versions.

**Free-tier external APIs (NewsAPI, openFDA, PubMed, ClinicalTri.gov, Gemini):**
- Risk: Quota/availability changes break ingestion silently; connectors isolate failures per-profile (`noqa: BLE001` handlers) but surface status only via `SourceHealthLog`.
- Impact: Dashboard shows stale signals without operator action.
- Migration plan: Already mitigated by quota governor + connector health endpoints (`GET /health/connectors`); monitor `tests/test_connector_health.py`.

## Missing Critical Features

**Authentication on operational endpoints:**
- Problem: Pipeline/ingestion/cache/feedback/athena routes are open (see Security Considerations).
- Blocks: Any production deployment with a publicly routable API URL; untrusted-network use.

**CSRF enforcement beyond logout:**
- Problem: Session-bound CSRF token is generated and transmitted by the frontend but validated on one route only.
- Blocks: Safe `SameSite=None` split-origin deployment (Netlify + Render), which the repo explicitly targets.

**Retention enforcement:**
- Problem: `prune_expired_bronze` never scheduled.
- Blocks: Bounded storage growth; the documented 30-day raw-signal policy is unenforced.

**Frontend automated tests:**
- Problem: Zero `*.test.*` files under `frontend/` (excluding node_modules); no vitest/jest config.
- Blocks: Confidence for refactors of `metaradar.tsx`/`SignalDetailWorkspace.tsx`; UI regressions only caught by manual review or the banned-classes gate.

**Background-job observability for scheduler:**
- Problem: Scheduler status is exposed (`GET /observability/scheduler`) but there is no alerting/metric export when jobs fail `SCHEDULER_FAILURE_THRESHOLD` times or the pipeline run fails (`backend/app/services/scheduler.py:203-206` logs and continues).
- Blocks: Silent ingestion decay on free-tier deploys.

## Test Coverage Gaps

**Frontend (High priority):**
- What's not tested: All React components and `frontend/lib/api.ts` (cold-start retry, SSE parsing at `api.ts:717`, CSRF fetch). 0 test files exist.
- Files: `frontend/components/metaradar.tsx`, `frontend/lib/api.ts`, `frontend/components/signals/SignalDetailWorkspace.tsx`
- Risk: The largest and most-edited files have zero automated regression protection; `pnpm lint` + `tsc --noEmit` catch only type-level issues.
- Priority: High — add vitest + React Testing Library for `lib/api.ts` retry logic and the review/approval flows first.

**Unauthenticated-route security tests (High priority):**
- What's not tested: No test asserts that `POST /pipeline/run`, `/ingestion/run`, `/cache/clear`, `/feedback`, `/athena` reject anonymous callers — because today they do not.
- Files: `tests/test_security.py`, `tests/test_api_endpoints.py`
- Risk: Adding auth later can regress silently; today the gap is invisible to CI.
- Priority: High — write 401/403 expectation tests alongside the auth fix.

**CSRF on mutating routes (High priority):**
- What's not tested: `tests/test_security.py:101-146` covers CSRF only for `/auth/logout`.
- Risk: The `SameSite=None` production config makes every other POST a potential CSRF vector, untested.
- Priority: High — parameterize the existing three CSRF tests across all mutating routes.

**Rate limiter behavior (Medium priority):**
- What's not tested: No test for `mutation_rate_limit`; auth-limit test (`tests/test_security.py:236`) uses direct bucket manipulation assumptions and does not cover proxy-IP aggregation.
- Files: `backend/app/api/deps.py:225-239`
- Priority: Medium.

**Scheduler/backoff (Medium priority):**
- What's not tested: Backoff math (`2 ** min(failures, 4)` capped at 120 min), quota governor skip path, advisory-lock contention (`backend/app/services/scheduler.py:145-188`).
- Files: `backend/app/services/scheduler.py`, tests: none dedicated (only `tests/test_connector_health.py` adjacent).
- Priority: Medium — unit-test `next_run_at` computation with injected clock.

**Local Python environment (verification note):**
- The current workstation has no Python virtualenv with project dependencies (`python3 -c "import fastapi"` fails; no `.venv/`), so the 221 test functions across 38 files in `tests/` were not executed during this analysis. CI (`.github/workflows/ci.yml`) is the executable source of truth: `pytest -v` against pgvector Postgres + Redis, contract diff, `tsc --noEmit`, banned-classes, lint, build.

**Live-provider tests skip by design:**
- `tests/test_providers_live.py` is `skipif`-gated on `LIVE_XAI_KEY` — live Grok behavior is unverified in default runs (intentional; keep it that way rather than fabricating coverage).

---

*Concerns audit: 2026-12-03*
