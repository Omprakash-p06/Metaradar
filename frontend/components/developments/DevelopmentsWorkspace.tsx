'use client'

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import Link from 'next/link'
import type { DevelopmentSummary } from '@/types/api'
import { fetchDevelopments } from '@/lib/api'
import { formatError, FormattedError } from '@/lib/errors'
import { SectionTitle, Card } from '@/components/metaradar'
import { ErrorState } from '../common/ErrorState'
import { classifyStage, LIFECYCLE_STAGES, type LifecycleStageKey } from '@/lib/lifecycle'
import {
  FlaskConical,
  RefreshCw,
  ChevronRight,
  Search,
  Layers,
  Building2,
  ShieldCheck,
  ArrowUpRight,
  Info,
  Zap,
} from 'lucide-react'

type StageBucket = 'APPROVED' | 'REGULATORY' | 'TRIAL'

interface TrackedProgram {
  key: string
  assetName: string
  title: string
  genericName?: string
  modality?: string
  mechanism?: string
  indication?: string
  approvalStatus?: string
  jurisdiction?: string
  companyName?: string
  stageLabel: string
  stageKey: LifecycleStageKey
  stageBucket: StageBucket
  evidenceCount: number
  lastActivity: string
}

const MACHINE_STAGES = new Set<string>([
  ...LIFECYCLE_STAGES.map((s) => s.key),
  'discontinued',
])

function stageBucketFor(key: LifecycleStageKey): StageBucket {
  if (key === 'approved' || key === 'post_market') return 'APPROVED'
  if (key === 'regulatory_development') return 'REGULATORY'
  return 'TRIAL'
}

function stageLabelFor(row: DevelopmentSummary, key: LifecycleStageKey): string {
  const raw = row.current_stage.trim()
  if (!MACHINE_STAGES.has(raw.toLowerCase())) return raw
  if (key === 'discontinued') return 'Discontinued'
  return LIFECYCLE_STAGES.find((s) => s.key === key)?.label ?? raw
}

function aggregatePrograms(rows: DevelopmentSummary[]): TrackedProgram[] {
  const groups = new Map<string, DevelopmentSummary[]>()
  for (const row of rows) {
    if (!row.asset_name) continue
    const key = row.asset_name.trim().toLowerCase()
    const bucket = groups.get(key) ?? []
    bucket.push(row)
    groups.set(key, bucket)
  }

  const programs: TrackedProgram[] = []
  for (const bucket of groups.values()) {
    // Rows arrive newest-first. Prefer the curated program track (free-text
    // stage) over raw ingestion rows that carry a machine stage key.
    const canonical =
      bucket.find((r) => !MACHINE_STAGES.has(r.current_stage.trim().toLowerCase())) ??
      bucket[0]
    const stageKey = classifyStage(canonical.current_stage)
    const evidenceCount = bucket.reduce((sum, r) => sum + (r.signal_count || 0), 0)
    const lastActivity = bucket.reduce(
      (latest, r) => (new Date(r.updated_at).getTime() > new Date(latest).getTime() ? r.updated_at : latest),
      canonical.updated_at
    )

    programs.push({
      key: `${canonical.asset_name}`,
      assetName: canonical.asset_name || canonical.title,
      title: canonical.title,
      genericName: canonical.generic_name,
      modality: canonical.modality,
      mechanism: canonical.mechanism,
      indication: canonical.indication,
      approvalStatus: canonical.approval_status,
      jurisdiction: canonical.jurisdiction,
      companyName: canonical.company_name,
      stageLabel: stageLabelFor(canonical, stageKey),
      stageKey,
      stageBucket: stageBucketFor(stageKey),
      evidenceCount,
      lastActivity,
    })
  }

  return programs.sort((a, b) => {
    if (b.evidenceCount !== a.evidenceCount) return b.evidenceCount - a.evidenceCount
    return a.assetName.localeCompare(b.assetName)
  })
}

export function DevelopmentsWorkspace() {
  const [developments, setDevelopments] = useState<DevelopmentSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<FormattedError | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedModality, setSelectedModality] = useState<string>('ALL')
  const [selectedStage, setSelectedStage] = useState<string>('ALL')

  const loadDevelopments = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await fetchDevelopments(200, true)
      setDevelopments(data)
    } catch (err) {
      setError(formatError(err, 'Failed to fetch tracked clinical programs.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadDevelopments()
  }, [loadDevelopments])

  const programs = useMemo(() => aggregatePrograms(developments), [developments])

  const totalEvidence = programs.reduce((sum, p) => sum + p.evidenceCount, 0)
  const modalitiesCount = useMemo(
    () => new Set(programs.map((p) => p.modality).filter(Boolean)).size,
    [programs]
  )
  const approvedCount = programs.filter((p) => p.stageBucket === 'APPROVED').length

  const availableModalities = useMemo(() => {
    const mods = new Set<string>()
    programs.forEach((p) => {
      if (p.modality) mods.add(p.modality)
    })
    return Array.from(mods).sort()
  }, [programs])

  const filteredPrograms = useMemo(() => {
    const q = searchQuery.toLowerCase().trim()
    return programs.filter((p) => {
      const haystack = [
        p.assetName,
        p.title,
        p.genericName,
        p.companyName,
        p.mechanism,
        p.indication,
        p.modality,
        p.stageLabel,
        p.jurisdiction,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      const matchesSearch = !q || haystack.includes(q)
      const matchesModality =
        selectedModality === 'ALL' || p.modality === selectedModality
      const matchesStage = selectedStage === 'ALL' || p.stageBucket === selectedStage
      return matchesSearch && matchesModality && matchesStage
    })
  }, [programs, searchQuery, selectedModality, selectedStage])

  const hasActiveFilters = searchQuery !== '' || selectedModality !== 'ALL' || selectedStage !== 'ALL'

  return (
    <>
      <SectionTitle
        eyebrow="Asset Tracking & Competitor Pipeline"
        title="Competitive Developments Registry"
        detail="Tracked haemophilia programs linking approved assets, clinical trials, and regulatory milestones."
      />

      <div className="kpi-grid">
        <div className="panel kpi">
          <p className="eyebrow">Tracked programs</p>
          <div className="kpi-value">
            <strong>{programs.length}</strong>
            <span>Assets in registry</span>
          </div>
        </div>
        <div className="panel kpi">
          <p className="eyebrow">Indexed evidence</p>
          <div className="kpi-value">
            <strong>{totalEvidence}</strong>
            <span>Linked signals</span>
          </div>
        </div>
        <div className="panel kpi">
          <p className="eyebrow">Therapeutic modalities</p>
          <div className="kpi-value">
            <strong>{modalitiesCount}</strong>
            <span>Classes in view</span>
          </div>
        </div>
        <div className="panel kpi">
          <p className="eyebrow">Approved or marketed</p>
          <div className="kpi-value">
            <strong>{approvedCount}</strong>
            <span>Reached approval</span>
          </div>
        </div>
      </div>

      <div className="filter-toolbar">
        <div className="filter-row">
          <div className="filter-group">
            <label className="filter-search dev-search">
              <Search size={13} />
              <input
                type="text"
                placeholder="Search asset, sponsor, mechanism, or indication"
                aria-label="Search programs"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </label>
            <span className="filter-count">
              {filteredPrograms.length} of {programs.length} programs
            </span>
            <button type="button" onClick={loadDevelopments} className="filter-button">
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('')
                setSelectedModality('ALL')
                setSelectedStage('ALL')
              }}
              className="filter-clear"
            >
              Clear filters
            </button>
          )}
        </div>

        <div className="filter-row">
          <div className="filter-group" role="group" aria-label="Filter by modality">
            <span className="filter-label">Modality</span>
            {['ALL', ...availableModalities].map((mod) => (
              <button
                key={mod}
                type="button"
                aria-pressed={selectedModality === mod}
                onClick={() => setSelectedModality(mod)}
                className="filter-chip"
              >
                {mod === 'ALL' ? 'All modalities' : mod}
              </button>
            ))}
          </div>

          <div className="filter-group" role="group" aria-label="Filter by stage">
            <span className="filter-label">Stage</span>
            {[
              { id: 'ALL', label: 'All stages' },
              { id: 'APPROVED', label: 'Approved' },
              { id: 'REGULATORY', label: 'In review' },
              { id: 'TRIAL', label: 'In trial' },
            ].map((st) => (
              <button
                key={st.id}
                type="button"
                aria-pressed={selectedStage === st.id}
                onClick={() => setSelectedStage(st.id)}
                className="filter-chip"
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <ErrorState
          title={error.title}
          message={error.message}
          requestId={error.requestId}
          endpoint={error.endpoint}
          statusCode={error.statusCode}
          onRetry={loadDevelopments}
        />
      )}

      {loading && programs.length === 0 && (
        <div className="dev-grid">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i} className="animate-pulse h-64" />
          ))}
        </div>
      )}

      {!loading && !error && filteredPrograms.length === 0 && (
        <Card className="empty-state py-12">
          <FlaskConical size={28} />
          <p>No matching programs found</p>
          <span>
            {hasActiveFilters
              ? 'Try adjusting your search criteria or resetting filters.'
              : 'Tracked programs appear once asset records are linked to developments.'}
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('')
                setSelectedModality('ALL')
                setSelectedStage('ALL')
              }}
              className="filter-clear mt-3"
            >
              Clear all filters
            </button>
          )}
        </Card>
      )}

      {filteredPrograms.length > 0 && (
        <div className="dev-grid">
          {filteredPrograms.map((p) => (
            <article key={p.key} className="dev-card">
              <header className="dev-card-head">
                <div className="dev-card-tags">
                  <span className={`dev-stage dev-stage-${p.stageBucket.toLowerCase()}`}>
                    {p.stageLabel}
                  </span>
                  {p.modality && <span className="dev-tag">{p.modality}</span>}
                </div>
                <Link
                  href={`/signals?query=${encodeURIComponent(p.assetName)}`}
                  className="dev-evidence"
                  title={`View evidence signals for ${p.assetName}`}
                >
                  <Layers size={11} />
                  <span>
                    {p.evidenceCount} {p.evidenceCount === 1 ? 'signal' : 'signals'}
                  </span>
                  <ArrowUpRight size={11} />
                </Link>
              </header>

              <div className="dev-card-title">
                <h3>{p.assetName}</h3>
                {p.genericName && <p className="dev-generic">{p.genericName}</p>}
                <p className="dev-title">{p.title}</p>
              </div>

              <dl className="dev-facts">
                <div>
                  <dt>Mechanism</dt>
                  <dd>{p.mechanism || 'Not documented'}</dd>
                </div>
                <div>
                  <dt>Indication</dt>
                  <dd>{p.indication || 'Not documented'}</dd>
                </div>
                <div>
                  <dt>Sponsor</dt>
                  <dd className="dev-fact-inline">
                    <Building2 size={11} />
                    <span>{p.companyName || 'Not documented'}</span>
                  </dd>
                </div>
                <div>
                  <dt>Jurisdiction</dt>
                  <dd className="dev-fact-inline">
                    <ShieldCheck size={11} />
                    <span>{p.jurisdiction || p.approvalStatus || 'Global'}</span>
                  </dd>
                </div>
              </dl>

              <footer className="dev-card-foot">
                <span className="dev-updated">
                  Updated {new Date(p.lastActivity).toLocaleDateString('en-GB', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
                <div className="dev-links">
                  <Link href="/lifecycles" className="dev-link">
                    <Zap size={12} />
                    <span>Lifecycle</span>
                  </Link>
                  <Link href={`/signals?query=${encodeURIComponent(p.assetName)}`} className="dev-link dev-link-primary">
                    <span>Signals</span>
                    <ChevronRight size={12} />
                  </Link>
                </div>
              </footer>
            </article>
          ))}
        </div>
      )}

      {!loading && !error && filteredPrograms.length > 0 && (
        <p className="dev-footnote">
          <Info size={12} />
          <span>
            Registry aggregates asset-linked development records only. Unlinked signal extractions are
            visible in the Signals feed and the Live Intelligence pipeline.
          </span>
        </p>
      )}
    </>
  )
}
