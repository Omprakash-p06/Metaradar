'use client'

import React, { useState, useEffect, useCallback } from 'react'
import type { SourceRegistryItem } from '@/types/api'
import { fetchSourcesHealth, triggerIngestAndPipelineSync } from '@/lib/api'
import { formatError, FormattedError } from '@/lib/errors'
import { SectionTitle, Card, Badge } from '@/components/metaradar'
import { ErrorState } from '../common/ErrorState'
import { Activity, AlertTriangle, BookOpen, CheckCircle2, RefreshCw, Zap } from 'lucide-react'

export function SourcesOperationsWorkspace() {
  const [sources, setSources] = useState<SourceRegistryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [syncResult, setSyncResult] = useState<any | null>(null)
  const [error, setError] = useState<FormattedError | null>(null)

  const loadSources = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await fetchSourcesHealth()
      setSources(data)
    } catch (err) {
      setError(formatError(err, 'Failed to fetch source connectors health.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadSources()
  }, [loadSources])

  const handleLiveSync = async () => {
    setSyncing(true)
    setError(null)
    setSyncResult(null)
    try {
      const res = await triggerIngestAndPipelineSync(undefined, 50)
      setSyncResult(res)
      await loadSources()
    } catch (err) {
      setError(formatError(err, 'Live web ingestion failed.'))
    } finally {
      setSyncing(false)
    }
  }

  const getBadgeTone = (status: string): 'critical' | 'high' | 'medium' | 'low' | 'neutral' => {
    switch (status?.toUpperCase()) {
      case 'HEALTHY':
        return 'low'
      case 'NO_NEW_DATA':
        return 'neutral'
      case 'STALE':
        return 'medium'
      case 'DEGRADED':
      case 'RATE_LIMITED':
        return 'high'
      case 'CONFIGURATION_ERROR':
      case 'AUTH_FAILED':
      case 'ERROR':
      case 'FAILED':
      case 'UNHEALTHY':
        return 'critical'
      case 'DISABLED':
      case 'NEVER_CONNECTED':
      default:
        return 'neutral'
    }
  }

  const healthyCount = sources.filter((s) => ['HEALTHY', 'NO_NEW_DATA'].includes(s.connector_status?.toUpperCase())).length
  const totalRecords = sources.reduce((acc, s) => acc + (s.records_accepted || 0), 0)
  const totalNew = sources.reduce((acc, s) => acc + (s.records_new || 0), 0)

  return (
    <>
      <SectionTitle
        eyebrow="Autonomous Ingestion & Telemetry"
        title="Sources & Connectors"
        detail="Truthful real-time connector health, autonomous background scheduler status, latency, and provenance telemetry across configured authoritative providers."
      />

      <div className="kpi-grid">
        <div className="panel kpi">
          <p className="eyebrow">Monitored sources</p>
          <div className="kpi-value">
            <strong>{sources.length}</strong>
            <span>Active providers</span>
          </div>
        </div>
        <div className="panel kpi">
          <p className="eyebrow">Operational connectors</p>
          <div className="kpi-value">
            <strong style={{ color: 'var(--success)' }}>{healthyCount}</strong>
            <span>{sources.length > 0 ? `${Math.round((healthyCount / sources.length) * 100)}% synchronized` : '0%'}</span>
          </div>
        </div>
        <div className="panel kpi">
          <p className="eyebrow">Records accepted</p>
          <div className="kpi-value">
            <strong>{totalRecords}</strong>
            <span>Bronze layer</span>
          </div>
        </div>
        <div className="panel kpi">
          <p className="eyebrow">Scheduler state</p>
          <div className="kpi-value">
            <strong style={{ color: 'var(--signal)' }}>Autonomous</strong>
            <span>Continuous background radar</span>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <div className="text-xs text-[var(--muted-foreground)]">
          {sources.length} active connectors · Autonomous background scheduler active
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={loadSources} className="btn">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            <span>Refresh telemetry</span>
          </button>
          <button
            type="button"
            onClick={handleLiveSync}
            disabled={syncing}
            aria-label="Run live ingestion now"
            className="btn btn-primary"
          >
            {syncing ? (
              <>
                <RefreshCw size={13} className="animate-spin" />
                <span>Ingesting live data...</span>
              </>
            ) : (
              <>
                <Zap size={13} />
                <span>Run ingestion now</span>
              </>
            )}
          </button>
        </div>
      </div>

      {syncResult && (
        <Card className="mb-4" style={{ borderColor: 'var(--border-selected)', background: 'color-mix(in srgb, var(--signal) 8%, var(--surface))' }}>
          <div className="flex items-center justify-between mb-2">
            <span className="font-semibold text-xs text-[var(--foreground)] flex items-center gap-1.5">
              <CheckCircle2 size={15} style={{ color: 'var(--success)' }} /> Ingestion Execution Complete
            </span>
            <span className="font-mono text-[11px] text-[var(--muted-foreground)]">Duration: {syncResult.ingestion?.duration_s}s</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-[11px] text-[var(--foreground)] pt-2 border-t border-[var(--border)]">
            <div>Fetched: <strong style={{ color: 'var(--success)' }}>{syncResult.ingestion?.total_fetched || 0}</strong></div>
            <div>New Bronze: <strong style={{ color: 'var(--success)' }}>{syncResult.ingestion?.total_new_bronze || 0}</strong></div>
            <div>Signals Promoted: <strong style={{ color: 'var(--primary)' }}>{syncResult.pipeline?.signals_processed || 0}</strong></div>
            <div>Confluences: <strong style={{ color: 'var(--accent)' }}>{syncResult.pipeline?.confluences_count || 0}</strong></div>
          </div>
        </Card>
      )}

      {error && (
        <ErrorState
          title={error.title}
          message={error.message}
          requestId={error.requestId}
          endpoint={error.endpoint}
          statusCode={error.statusCode}
          onRetry={loadSources}
        />
      )}

      {loading && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Card key={i} className="animate-pulse h-48" />
          ))}
        </div>
      )}

      {!loading && !error && sources.length === 0 && (
        <Card className="empty-state">
          <BookOpen size={28} />
          <p>No source connectors configured</p>
          <span>Source connectors (PubMed, ClinicalTrials, OpenFDA, EMA, NewsAPI) populate automatically from the backend configuration.</span>
        </Card>
      )}

      {!loading && !error && sources.length > 0 && (
        <div className="source-grid">
          {sources.map((s) => (
            <article key={s.source_id} className="source-card">
              <div>
                <header className="source-card-head">
                  <div>
                    <h3 className="source-card-name">{s.name}</h3>
                    <p className="source-card-id">
                      Tier {s.tier || 1} · {s.source_id} · {s.freshness_class}
                    </p>
                  </div>
                  <Badge tone={getBadgeTone(s.connector_status)}>
                    {s.connector_status === 'NO_NEW_DATA' ? 'NO NEW DATA' : s.connector_status}
                  </Badge>
                </header>

                {s.configuration_error_message && (
                  <p className="source-card-error">
                    <strong>Credential configuration required</strong>
                    {s.configuration_error_message}
                  </p>
                )}
              </div>

              <dl className="source-metrics">
                <div>
                  <dt>Latency</dt>
                  <dd>{s.latency_ms !== null && s.latency_ms !== undefined ? `${s.latency_ms} ms` : 'N/A'}</dd>
                </div>
                <div>
                  <dt>Accepted</dt>
                  <dd className="is-ok">{s.records_accepted || 0}</dd>
                </div>
                <div>
                  <dt>New</dt>
                  <dd>{s.records_new || 0}</dd>
                </div>
                <div>
                  <dt>Last success</dt>
                  <dd>{s.last_success ? new Date(s.last_success).toLocaleTimeString() : 'Never'}</dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      )}
    </>
  )
}
