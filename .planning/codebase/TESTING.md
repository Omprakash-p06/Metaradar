---
last_mapped_commit: 6ae5eed54790f275b48bebadf43b28acbb305bb6
last_mapped_at: 2026-12-03
---
# Testing Patterns

**Analysis Date:** 2026-12-03

## Test Framework

**Runner:**
- pytest (>=8.0.0) + pytest-asyncio (>=0.23.0), configured in `pytest.ini` at the repo root.
- Config file: `pytest.ini`
  ```ini
  [pytest]
  asyncio_mode = auto
  testpaths = tests
  python_files = test_*.py
  python_classes = Test*
  python_functions = test_*
  pythonpath = backend .
  markers =
      live: mark test as requiring live external services
  ```
- `asyncio_mode = auto` means **async test functions need no decorator** — but the existing suite decorates them with `@pytest.mark.asyncio` anyway (`tests/test_gemini_provider.py`, `tests/test_api_endpoints.py`). Either form works; match the file you are editing.

**Assertion library:** plain `assert` (pytest native). No `unittest.TestCase`, no `expect()`.

**Supporting test deps** (`backend/requirements.txt`): `pytest-cov>=4.1.0`, `pytest-httpx>=0.30.0` (installed but the suite uses `httpx.MockTransport` directly instead).

**Run commands:**

```bash
pip install -r backend/requirements.txt   # one-time; pytest_asyncio is not preinstalled

pytest -v                                  # full suite (CI form, needs Postgres + Redis)
pytest tests/test_foundation.py            # fast foundation gate (no DB)
pytest tests/test_privacy_boundary.py -q   # single file
pytest -m "not live"                       # skip live-service tests (default in practice)
pytest tests/ --cov=backend/app            # coverage (plugin installed, no threshold configured)
python tests/test_foundation.py            # standalone runner via __main__ (legacy CI form)
python scripts/test_e2e_vertical_slice.py  # E2E harness, requires a running server
```

> Note: the environment this analysis ran in had no `pytest_asyncio` installed and no `python` (only `python3`) — install `backend/requirements.txt` first or collection fails at `tests/conftest.py`.

## Test File Organization

**Location:** flat, single directory `tests/` at the repo root (38 files, ~221 test functions, ~6,940 lines). No `unit/`/`integration/` split, no co-located frontend tests.

**Naming:** `tests/test_<topic>.py` — topic is the feature area, not the source file:
`test_auth.py`, `test_rbac.py`, `test_ingestion.py`, `test_intelligence_nodes.py`, `test_gemini_provider.py`, `test_provenance.py`, `test_contract_drift.py`, `test_parity_matrix.py`.

**Structure:**

```
tests/
├── conftest.py                 # global autouse fixtures (DB cleanup, rate-bucket reset)
├── test_foundation.py          # fast capability gate, also runnable as __main__
├── test_<feature>.py           # behavior tests per feature area
├── test_contract_drift.py      # FastAPI OpenAPI ↔ frontend/types/api.ts
├── test_parity_matrix.py       # docs/manifests/feature_parity_manifest.json ↔ contracts/openapi.json
├── test_codebase_concerns.py   # repo-wide invariants (PII, classification, config)
└── test_providers_live.py      # opt-in live API tests (@pytest.mark.live + skipif)
```

**Every test file starts with the same bootstrap** (copy verbatim):

```python
import sys
from pathlib import Path

base_dir = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(base_dir / "backend"))

from app.providers.gemini import GeminiProvider
```

**Shared fixtures** (`tests/conftest.py`):
- `cleanup_db_connections` — **autouse + async**: clears `_auth_rate_buckets`, then deletes seeded test signals by title/fingerprint pattern, then `await engine.dispose()`. Wrapped in `try/except Exception: pass` so tests still run when no database is reachable.
- No fixtures for app/client/mocks are defined globally — each test file builds its own.

## Test Structure

**Suite organization — flat functions, numbered docstrings in the foundation gate:**

```python

# tests/test_foundation.py

def test_domain_config_loader():
    """1. Testing DomainConfig loader."""
    config = get_domain_config()
    assert config.domain_config_version == "1.0.0"
    assert len(config.assets) >= 7

@pytest.mark.asyncio
async def test_provider_execution_and_degraded_bart_fallback():
    """5. Testing Provider Execution & Capability Matrix."""
    ...
    assert deg_result["mode"] == "degraded_factual"
    assert deg_result["model_metadata"]["reasoning_available"] is False
```

**Patterns:**
- **Setup:** inline at the top of each test — no `setUp`/`setup_module`. Objects are constructed directly (`GeminiProvider(api_key="test-valid-key", max_retries=1)`).
- **Teardown:** FastAPI dependency overrides are restored in a `try/finally`, never left dangling:
  ```python
  app.dependency_overrides[get_db] = override_get_db
  app.dependency_overrides[get_current_user] = override_current_user
  try:
      async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
          res = await ac.get("/api/v1/signals?limit=10&offset=0")
          assert res.status_code == 200
  finally:
      app.dependency_overrides.pop(get_db, None)
      app.dependency_overrides.pop(get_current_user, None)
  ```
  (`tests/test_signals_endpoints.py`)
- **Assertion style:** direct `assert` on response JSON keys/values; invariant assertions spelled out with a comment naming the guarantee (`# Crucial security guarantee: semantic interpretation only, never action execution` in `tests/test_gemini_provider.py`).
- **Negative / resilience cases are first-class:** `None` and empty input (`PIIPHIScrubber.scrub(None)`), false-positive guards (`"Chart review"` must *not* flag), malformed provider payloads, timeouts — see `tests/test_codebase_concerns.py`, `tests/test_privacy_boundary.py`.

## Mocking

**Framework:** `unittest.mock` (`AsyncMock`, `MagicMock`) for SQLAlchemy/FastAPI, and `httpx.MockTransport` for outbound HTTP. 18 test files use mocks; 6 files override FastAPI dependencies.

**Pattern 1 — outbound HTTP (providers, retrieval):** build a handler, inject the client on the private `_client` attribute.

```python

# tests/test_gemini_provider.py

from httpx import AsyncClient, MockTransport, Response

def gemini_handler(request):
    assert "key=test-valid-key" in str(request.url)   # assert inside the handler
    body = json.loads(request.content)
    assert "contents" in body
    return Response(200, json={"candidates": [{"content": {"parts": [{"text": json.dumps({...})]},
                                                        "finishReason": "STOP"}]})]

provider = GeminiProvider(api_key="test-valid-key", max_retries=1)
provider._client = AsyncClient(transport=MockTransport(gemini_handler))
```

Used in `tests/test_gemini_provider.py`, `tests/test_provider_matrix.py`, `tests/test_retrieval.py`, `tests/test_foundation.py`. Same shape for the Ollama client (`provider_factory.gemma._client = AsyncClient(transport=MockTransport(ollama_handler), base_url="http://ollama-test")`).

**Pattern 2 — database session via FastAPI dependency override:**

```python

# tests/test_api_endpoints.py

mock_db = AsyncMock()
mock_res = MagicMock()
mock_res.scalars.return_value.all.return_value = []
mock_db.execute.side_effect = async_mock_execute   # or side_effect=[res1, res2]

async def override_get_db():
    yield mock_db

app.dependency_overrides[get_db] = override_get_db
app.dependency_overrides[get_current_user] = override_current_user
```

Used in `tests/test_api_endpoints.py`, `tests/test_signals_endpoints.py`, `tests/test_truthfulness_and_invariants.py`, `tests/test_calibration_service.py`, `tests/test_signal_routing_workflow.py`, `tests/test_signal_decision_refinement.py`.

**Pattern 3 — settings mutation:** `monkeypatch.setattr(settings, "ENABLE_GROK_FALLBACK", True)` (`tests/test_privacy_boundary.py`). Prefer `monkeypatch` over writing to env vars.

**What to mock:**
- Outbound LLM/embedding HTTP (`httpx.AsyncClient`) — never hit Ollama/Gemini/Grok in the default suite.
- SQLAlchemy `AsyncSession.execute` results when the test only checks serialization/routing.
- Time-consuming or environment-dependent config.

**What NOT to mock:**
- `PIIPHIScrubber`, `DataClassification`, domain config, scoring/red-team/confluence logic — these are pure and are tested for real (`tests/test_foundation.py`, `tests/test_codebase_concerns.py`).
- The FastAPI app itself — endpoint tests always go through `app` via `ASGITransport`.
- Anything whose honest behavior is the assertion (provider capability flags, `fallback_used`, `actions_available`).

## Fixtures and Factories

**Test data:**
- No factory library (no factory_boy, no faker). Fixtures are hand-built dicts/pydantic objects inline.
- LLM responses are inline `json.dumps({...})` payloads shaped like the real provider contract:
  ```python
  {"what_changed": "...", "why_it_matters": "...",
   "primary_function": "MEDICAL_AFFAIRS", "suggested_action": "..."}
  ```
- Auth users are constructed directly:
  ```python
  User(user_id=uuid.uuid4(), email="developer@metaradar.internal",
       display_name="MetaRadar Developer", hashed_password="test",
       role="DEVELOPER", is_active=True)
  ```
- Live-DB tests seed signals with recognizable titles (`'Test Signal'`, `'FSM Lifecycle%'`, `'Deterministic E2E Acceptance%'`) and fingerprints (`'approval-fp-%'`) — `tests/conftest.py` deletes exactly those patterns afterward. **If you seed new data, add its pattern to `cleanup_db_connections`.**

**Location:** no `fixtures/` directory. Fixtures live in `tests/conftest.py`; everything else is inline.

## Coverage

**Requirements:** none enforced. `pytest-cov>=4.1.0` is installed but `pytest.ini` has no `addopts`/`--cov` and `.github/workflows/ci.yml` does not run coverage. No coverage gate exists today.

**View coverage:**

```bash
pytest --cov=backend/app --cov-report=term-missing
```

## Test Types

**Unit tests (default):**
- Pure-domain and service tests with no I/O: `tests/test_foundation.py`, `tests/test_codebase_concerns.py`, `tests/test_privacy_boundary.py`, `tests/test_provenance.py`, `tests/test_confluence_semantics.py`, `tests/test_config.py`, `tests/test_config_errors.py`.
- Provider tests with `httpx.MockTransport`: `tests/test_gemini_provider.py`, `tests/test_provider_matrix.py`, `tests/test_retrieval.py`, `tests/test_connector_health.py`.

**Integration / API tests:**
- FastAPI app over `httpx.ASGITransport(app=app)` with mocked DB + dependency overrides: `tests/test_api_endpoints.py`, `tests/test_signals_endpoints.py`, `tests/test_approval_workflow.py`, `tests/test_rbac.py`, `tests/test_security.py`, `tests/test_auth.py`.
- Workflow/state-machine tests: `tests/test_review_state_machine.py`, `tests/test_signal_routing_workflow.py`, `tests/test_signal_decision_refinement.py`, `tests/test_e2e_calibration_scenario.py`.

**Contract / docs tests (repo invariants):**
- `tests/test_contract_drift.py` — asserts key paths exist in `app.openapi()` and key `export interface` declarations exist in `frontend/types/api.ts`.
- `tests/test_parity_matrix.py` — every `WIRED` entry in `docs/manifests/feature_parity_manifest.json` must exist in `contracts/openapi.json`, and `docs/FEATURE_PARITY_MATRIX.md` must be regenerated.

**Live tests (opt-in):**

```python
@pytest.mark.live
@pytest.mark.skipif(not os.getenv("LIVE_XAI_KEY"), reason="Requires LIVE_XAI_KEY env var")
async def test_grok_live_structured_output():
```

(`tests/test_providers_live.py`) — skipped unless `LIVE_XAI_KEY` is set; this is the only `skipif`/`skip` in the suite. Run with `-m live` explicitly.

**E2E harnesses (not pytest):** standalone scripts that need a running stack:
- `scripts/test_e2e_vertical_slice.py` — 6-role stakeholder calibration E2E against `METARADAR_API_URL` (default `http://localhost:8000/api/v1`).
- `scripts/test_demo_scenarios_e2e.py`, `scripts/test_live_ingestion_e2e.py`.

These are outside `pytest.ini`'s `testpaths = tests`, so `pytest` never collects them.

**Frontend tests:** **none.** No `*.test.tsx`, no Jest/Vitest/Playwright/Cypress config anywhere under `frontend/`. Frontend verification is `tsc --noEmit` + `eslint .` + `pnpm run check:banned-classes` + `next build`.

## Common Patterns

**Async testing:**

```python
@pytest.mark.asyncio
async def test_health_endpoints():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.get("/api/v1/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"
```

**Error / rejection testing:**

```python

# tests/test_privacy_boundary.py

with pytest.raises(PermissionError):
    await grok.generate_intelligence(
        evidence=["Patient record user@site.com"],
        task="Task",
        classification=DataClassification.CONFIDENTIAL,
    )
```

Plus flag-level assertions: `assert grok.validate_privacy_gate(DataClassification.UNKNOWN) is False`.

**Configuration-error testing:** `tests/test_config_errors.py` asserts bad config is reported honestly rather than crashing the app.

**Standalone dual-mode test file** (`tests/test_foundation.py`) — pytest collects it normally, and `python tests/test_foundation.py` runs the same functions through `asyncio.run(run_tests())` with `[PASS]` prints. CI historically used the standalone form; keep it working if you edit that file.

## Quality Gate Matrix (from `docs/rules/TESTING_STRATEGY.md`)

Run in this order before declaring work done:
1. `cd frontend && pnpm exec tsc --noEmit`
2. `cd frontend && pnpm lint`  (`eslint .`)
3. `python tests/test_foundation.py` / `pytest -v`
4. `python scripts/export_openapi.py` then `git diff --exit-code frontend/types/api.ts`
5. Alembic migration verification (`alembic upgrade head`, `alembic current`)
6. `docker compose config`

CI (`.github/workflows/ci.yml`) runs all of the above plus `pnpm run check:banned-classes` and `pnpm build`, against real Postgres 16 (pgvector) and Redis 7 service containers with migrations + `backend/app/db/seed.py` applied first.

---

*Testing analysis: 2026-12-03*
