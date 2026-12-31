'use client'

import React, { useState, useEffect } from 'react'
import type { CacheClearResponse, SourceRegistryItem } from '@/types/api'
import { clearCache, fetchSourcesHealth } from '@/lib/api'
import { formatError, FormattedError } from '@/lib/errors'
import { SectionTitle, Badge } from '@/components/metaradar'
import { ErrorState } from '../common/ErrorState'
import { useTheme } from '../theme/ThemeProvider'
import { useAuth } from '@/context/AuthContext'
import {
  Moon,
  Sun,
  Key,
  Database,
  Server,
  Cpu,
  CheckCircle2,
  Trash2,
  ShieldCheck,
  Users,
  Lock,
  Layers,
  ArrowRight,
  Radio,
  LogOut,
  ExternalLink,
} from 'lucide-react'

export interface PersonaConfig {
  id: string
  name: string
  title: string
  handle: string
  email: string
  badgeTone: 'low' | 'medium' | 'high' | 'critical'
  dotColor: string
}

const SETTINGS_ROLE_PERSONAS: Record<string, PersonaConfig> = {
  DEVELOPER: {
    id: 'DEVELOPER',
    name: 'test-developer',
    title: 'Platform Engineer / Developer',
    handle: 'test.developer',
    email: 'test-developer@metaradar.demo',
    badgeTone: 'low',
    dotColor: '#06b6d4',
  },
  LEADERSHIP: {
    id: 'LEADERSHIP',
    name: 'test-leader',
    title: 'Executive Leadership',
    handle: 'test.leader',
    email: 'test-leader@metaradar.demo',
    badgeTone: 'high',
    dotColor: '#6366f1',
  },
  MEDICAL_AFFAIRS: {
    id: 'MEDICAL_AFFAIRS',
    name: 'test-medical',
    title: 'Medical Affairs Lead',
    handle: 'test.medical',
    email: 'test-medical@metaradar.demo',
    badgeTone: 'low',
    dotColor: '#10b981',
  },
  REGULATORY: {
    id: 'REGULATORY',
    name: 'test-regulatory',
    title: 'Regulatory Affairs Director',
    handle: 'test.regulatory',
    email: 'test-regulatory@metaradar.demo',
    badgeTone: 'medium',
    dotColor: '#3b82f6',
  },
  SAFETY: {
    id: 'SAFETY',
    name: 'test-safety',
    title: 'Pharmacovigilance & Safety Lead',
    handle: 'test.safety',
    email: 'test-safety@metaradar.demo',
    badgeTone: 'critical',
    dotColor: '#ef4444',
  },
  MARKET_ACCESS: {
    id: 'MARKET_ACCESS',
    name: 'test-access',
    title: 'Market Access & HEOR Lead',
    handle: 'test.access',
    email: 'test-access@metaradar.demo',
    badgeTone: 'medium',
    dotColor: '#f59e0b',
  },
  COMMUNICATIONS: {
    id: 'COMMUNICATIONS',
    name: 'test-comms',
    title: 'Medical Communications Lead',
    handle: 'test.comms',
    email: 'test-comms@metaradar.demo',
    badgeTone: 'low',
    dotColor: '#a855f7',
  },
  ADMIN: {
    id: 'ADMIN',
    name: 'test-admin',
    title: 'System Administrator',
    handle: 'test.admin',
    email: 'admin@metaradar.internal',
    badgeTone: 'low',
    dotColor: '#94a3b8',
  },
}

interface ConnectorConfig {
  id: string
  name: string
  kind: string
  description: string
  href: string
  action: string
}

const CONNECTORS: ConnectorConfig[] = [
  {
    id: 'pubmed',
    name: 'NCBI PubMed (E-Utilities)',
    kind: 'Biomedical literature',
    description: 'Standard public E-Utilities API; no API key required for low-cadence queries.',
    href: 'https://www.ncbi.nlm.nih.gov/home/about/',
    action: 'Docs',
  },
  {
    id: 'clinical_trials',
    name: 'ClinicalTrials.gov (API v2)',
    kind: 'Clinical studies registry',
    description: 'Open public REST API v2; no API key required.',
    href: 'https://clinicaltrials.gov/data-api/about-api',
    action: 'Docs',
  },
  {
    id: 'fda',
    name: 'OpenFDA Drug Adverse & Labeling',
    kind: 'Regulatory endpoint',
    description: 'Open public FDA direct JSON data; no API key required.',
    href: 'https://open.fda.gov/apis/',
    action: 'Docs',
  },
  {
    id: 'ema',
    name: 'EMA Decision Feeds (RSS)',
    kind: 'European Medicines Agency',
    description: 'Public XML syndication; no authentication required.',
    href: 'https://www.ema.europa.eu/',
    action: 'Docs',
  },
  {
    id: 'newsapi',
    name: 'NewsAPI (Biomedical Commercial News)',
    kind: 'Commercial news feed',
    description: 'Requires NEWSAPI_KEY in environment for live commercial news ingestion.',
    href: 'https://newsapi.org/register',
    action: 'Get key',
  },
  {
    id: 'biopharma_dive',
    name: 'BioPharma Dive (RSS Feed)',
    kind: 'Commercial & pipeline news',
    description: 'Real-time pipeline, commercial M&A, and clinical development RSS feed.',
    href: 'https://www.biopharmadive.com/',
    action: 'Feed',
  },
  {
    id: 'fierce_pharma',
    name: 'Fierce Pharma (RSS Feed)',
    kind: 'Global pharma news',
    description: 'Industry regulatory filings, market dynamics, and competitive updates.',
    href: 'https://www.fiercepharma.com/',
    action: 'Feed',
  },
  {
    id: 'et_pharma',
    name: 'ETHealthworld / ET Pharma (RSS Feed)',
    kind: 'APAC & global regulatory',
    description: 'Global and emerging market regulatory and clinical updates.',
    href: 'https://health.economictimes.indiatimes.com/',
    action: 'Feed',
  },
]

const ARCHITECTURE = [
  { icon: Database, label: 'Database stack', value: 'PostgreSQL 16 + pgvector (384-dim)' },
  { icon: Server, label: 'Frontend framework', value: 'Next.js 16 (App Router) + React 19' },
  { icon: Server, label: 'Backend framework', value: 'FastAPI 0.110+ (Async / Structlog)' },
  { icon: Cpu, label: 'Primary LLM engine', value: 'Gemma 4 E2B (Ollama / local)' },
  { icon: Cpu, label: 'Vector embeddings', value: 'all-MiniLM-L6-v2 (384-dim)' },
  { icon: ShieldCheck, label: 'Privacy scrubber gate', value: 'PII/PHI sanitization active', ok: true },
  { icon: Radio, label: 'Caching layer', value: 'Redis 7.2 semantic cache' },
  { icon: Radio, label: 'Cloud fallback gate', value: 'Gemini 2.5 Flash (privacy-gated)' },
  { icon: Lock, label: 'RBAC & governance', value: '8 persona matrix active', ok: true },
]

function statusForConnector(id: string, sources: SourceRegistryItem[]): { label: string; tone: 'low' | 'critical' | 'neutral' } {
  const src = sources.find(
    (s) => s.source_id === id || (id === 'biopharma_dive' && s.source_id === 'biopharmadive')
  )
  const err = src?.configuration_error_message
  if (err || src?.connector_status === 'CONFIGURATION_ERROR') {
    return { label: 'Needs credentials', tone: 'critical' }
  }
  const status = src?.connector_status?.toUpperCase()
  if (!src) return { label: 'Configured', tone: 'low' }
  if (status === 'HEALTHY') return { label: 'Healthy', tone: 'low' }
  if (status === 'DEGRADED') return { label: 'Degraded', tone: 'neutral' }
  if (status === 'NO_NEW_DATA') return { label: 'Configured', tone: 'low' }
  return { label: 'Configured', tone: 'low' }
}

export function SettingsWorkspace() {
  const { theme, setTheme } = useTheme()
  const { user, role, logout, demoLogin } = useAuth()
  const [clearing, setClearing] = useState(false)
  const [switchingRole, setSwitchingRole] = useState<string | null>(null)
  const [cacheResult, setCacheResult] = useState<CacheClearResponse | null>(null)
  const [error, setError] = useState<FormattedError | null>(null)
  const [sources, setSources] = useState<SourceRegistryItem[]>([])

  const currentPersona = SETTINGS_ROLE_PERSONAS[role] || SETTINGS_ROLE_PERSONAS['DEVELOPER']

  useEffect(() => {
    fetchSourcesHealth()
      .then((data) => setSources(data))
      .catch(() => {})
  }, [])

  const handleClearCache = async () => {
    setClearing(true)
    setError(null)
    setCacheResult(null)
    try {
      const res = await clearCache()
      setCacheResult(res)
    } catch (err) {
      setError(formatError(err, 'Failed to clear system Redis cache.'))
    } finally {
      setClearing(false)
    }
  }

  const handleSwitchPersona = async (targetRole: string) => {
    if (targetRole === role) return
    setSwitchingRole(targetRole)
    try {
      await demoLogin(targetRole)
    } catch (err) {
      setError(formatError(err, `Failed to switch to persona ${targetRole}`))
    } finally {
      setSwitchingRole(null)
    }
  }

  const displayName = user?.display_name || currentPersona.name
  const displayEmail = user?.email || currentPersona.email
  const initials = displayName
    .replace(/^test-/, '')
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || 'MR'

  return (
    <>
      <SectionTitle
        eyebrow="Workspace Configuration"
        title="Settings"
        detail="Operational controls, stakeholder persona governance, color themes, cache invalidation, and source connector configuration."
      />

      {error && (
        <ErrorState
          title={error.title}
          message={error.message}
          requestId={error.requestId}
          endpoint={error.endpoint}
          statusCode={error.statusCode}
          onRetry={handleClearCache}
        />
      )}

      <div className="settings-stack">
        <section className="settings-panel" aria-labelledby="identity-heading">
          <header className="settings-head">
            <div>
              <p className="eyebrow">01 · Session</p>
              <h2 id="identity-heading">Active stakeholder identity</h2>
              <p>
                Your authenticated persona determines role-based permissions, approval thresholds,
                and calibration weights.
              </p>
            </div>
          </header>

          <div className="identity-layout">
            <dl className="settings-kv">
              <div>
                <dt>Stakeholder name</dt>
                <dd>{displayName}</dd>
              </div>
              <div>
                <dt>Assigned role</dt>
                <dd className="is-accent">{currentPersona.title}</dd>
              </div>
              <div>
                <dt>Account email</dt>
                <dd>{displayEmail}</dd>
              </div>
              <div>
                <dt>Stakeholder handle</dt>
                <dd>@{currentPersona.handle}</dd>
              </div>
              <div>
                <dt>User ID</dt>
                <dd className="is-muted">{user?.user_id || 'mr_usr_verified'}</dd>
              </div>
              <div>
                <dt>Session security</dt>
                <dd className="is-ok">
                  <Lock size={11} /> Active · Nonce-signed JWT
                </dd>
              </div>
            </dl>

            <div className="credential-card">
              <div className="credential-top">
                <span className="credential-monogram" aria-hidden="true">
                  {initials}
                </span>
                <span className="credential-status">
                  <i aria-hidden="true" /> Online &amp; verified
                </span>
              </div>
              <div className="credential-body">
                <strong>{displayName}</strong>
                <span>{currentPersona.title}</span>
                <small>{displayEmail}</small>
              </div>
              <button type="button" onClick={() => logout()} className="credential-signout">
                <LogOut size={13} />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </section>

        <div className="settings-split">
          <section className="settings-panel" aria-labelledby="appearance-heading">
            <header className="settings-head">
              <div>
                <p className="eyebrow">02 · Appearance</p>
                <h2 id="appearance-heading">Interface theme</h2>
                <p>Preferences persist across navigation, tabs, and reloads.</p>
              </div>
            </header>
            <div className="seg-tabs" role="group" aria-label="Theme">
              <button
                type="button"
                aria-pressed={theme === 'light'}
                onClick={() => setTheme('light')}
                className="theme-option"
              >
                <Sun size={14} />
                <span>Light</span>
              </button>
              <button
                type="button"
                aria-pressed={theme === 'dark'}
                onClick={() => setTheme('dark')}
                className="theme-option"
              >
                <Moon size={14} />
                <span>Dark</span>
              </button>
            </div>
          </section>

          <section className="settings-panel" aria-labelledby="cache-heading">
            <header className="settings-head">
              <div>
                <p className="eyebrow">03 · Cache</p>
                <h2 id="cache-heading">Redis query cache</h2>
                <p>
                  Flushes in-memory and Redis caches across signal search, vector retrieval, and
                  overview aggregations.
                </p>
              </div>
            </header>
            <div className="cache-actions">
              <button
                type="button"
                onClick={handleClearCache}
                disabled={clearing}
                className="btn btn-danger"
              >
                <Trash2 size={13} />
                <span>{clearing ? 'Flushing cache...' : 'Flush cache'}</span>
              </button>
            </div>
            {cacheResult && (
              <div className="cache-result" role="status">
                <CheckCircle2 size={14} />
                <span>
                  Cache flushed: {cacheResult.keys_cleared} keys invalidated
                </span>
                <time>{new Date(cacheResult.flushed_at).toLocaleTimeString()}</time>
              </div>
            )}
          </section>
        </div>

        <section className="settings-panel" aria-labelledby="personas-heading">
          <header className="settings-head">
            <div>
              <p className="eyebrow">04 · Stakeholders</p>
              <h2 id="personas-heading">
                <Users size={17} /> Stakeholder personas &amp; role switcher
              </h2>
              <p>
                Switch between demo stakeholder personas to evaluate distinct RBAC permissions,
                review workflows, and approval thresholds.
              </p>
            </div>
          </header>

          <div className="persona-grid">
            {Object.values(SETTINGS_ROLE_PERSONAS).map((p) => {
              const isActive = p.id === role
              const isSwitching = switchingRole === p.id
              return (
                <div key={p.id} className={`persona-card ${isActive ? 'is-active' : ''}`}>
                  <div className="persona-card-top">
                    <span className="persona-dot" style={{ backgroundColor: p.dotColor }} aria-hidden="true" />
                    <strong>{p.name}</strong>
                    {isActive && <Badge tone="low">ACTIVE</Badge>}
                  </div>
                  <p className="persona-title">{p.title}</p>
                  <p className="persona-email">{p.email}</p>
                  <div className="persona-card-foot">
                    {isActive ? (
                      <span className="persona-current">
                        <i aria-hidden="true" /> Current session
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSwitchPersona(p.id)}
                        disabled={isSwitching}
                        className="btn persona-switch"
                      >
                        <span>{isSwitching ? 'Switching...' : 'Switch persona'}</span>
                        <ArrowRight size={11} />
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        <section className="settings-panel" aria-labelledby="connectors-heading">
          <header className="settings-head">
            <div>
              <p className="eyebrow">05 · Ingestion</p>
              <h2 id="connectors-heading">
                <Key size={17} /> Source connectors &amp; feed configuration
              </h2>
              <p>
                MetaRadar accesses open biomedical endpoints and regulatory feeds without
                credentials. Commercial providers are configured via environment variables.
              </p>
            </div>
          </header>

          <div className="connector-list">
            {CONNECTORS.map((c) => {
              const status = statusForConnector(c.id, sources)
              const src = sources.find(
                (s) => s.source_id === c.id || (c.id === 'biopharma_dive' && s.source_id === 'biopharmadive')
              )
              return (
                <div key={c.id} className="connector-row">
                  <div className="connector-main">
                    <div className="connector-name-row">
                      <strong>{c.name}</strong>
                      <span className="connector-kind">{c.kind}</span>
                      <Badge tone={status.tone}>{status.label}</Badge>
                    </div>
                    <p>{src?.configuration_error_message || c.description}</p>
                  </div>
                  <a href={c.href} target="_blank" rel="noreferrer noopener" className="connector-link">
                    <span>{c.action}</span>
                    <ExternalLink size={11} />
                  </a>
                </div>
              )
            })}
          </div>
        </section>

        <section className="settings-panel" aria-labelledby="arch-heading">
          <header className="settings-head">
            <div>
              <p className="eyebrow">06 · Platform</p>
              <h2 id="arch-heading">
                <Layers size={17} /> Architecture &amp; reasoning pipeline
              </h2>
              <p>Runtime components active in this deployment.</p>
            </div>
          </header>

          <div className="arch-grid">
            {ARCHITECTURE.map((item) => {
              const Icon = item.icon
              return (
                <div key={item.label} className="arch-card">
                  <div className="arch-label">
                    <Icon size={12} />
                    <span>{item.label}</span>
                  </div>
                  <div className={`arch-value ${item.ok ? 'is-ok' : ''}`}>{item.value}</div>
                </div>
              )
            })}
          </div>
        </section>
      </div>
    </>
  )
}
