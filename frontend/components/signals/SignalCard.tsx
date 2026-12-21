'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { Signal, ApprovalRequest } from '@/types/api'
import { useAuth } from '@/context/AuthContext'
import { Badge } from '@/components/metaradar'
import { sanitizeText } from '@/lib/mappers'
import { DataModeBadge } from '../common/DataModeBadge'
import { ApprovalRequestModal } from './ApprovalRequestModal'
import Counter from '@/components/ui/Counter'
import {
  ArrowRight,
  CheckCircle,
  Clock,
  ExternalLink,
  Globe,
  Network,
  Shield,
  ShieldAlert,
  Sparkles,
  Zap,
} from 'lucide-react'

export interface SignalCardProps {
  signal: Signal
  onSelect?: (signal: Signal) => void
  showFullDetails?: boolean
  className?: string
}

/** Helper to categorize source authority tier */
export function getSourceAuthority(sourceId?: string, sourceName?: string): {
  tier: 'authoritative' | 'discovery'
  category: string
  label: string
} {
  const s = (sourceId || sourceName || '').toLowerCase()
  if (s.includes('fda') || s.includes('ema') || s.includes('regulatory') || s.includes('mhra') || s.includes('pmda')) {
    return { tier: 'authoritative', category: 'Regulatory Agency', label: 'Authoritative' }
  }
  if (s.includes('trial') || s.includes('clinical') || s.includes('nct')) {
    return { tier: 'authoritative', category: 'Clinical Registry', label: 'Authoritative' }
  }
  if (s.includes('pubmed') || s.includes('ncbi') || s.includes('nejm') || s.includes('lancet') || s.includes('journal')) {
    return { tier: 'authoritative', category: 'Peer-Reviewed Journal', label: 'Authoritative' }
  }
  if (s.includes('ash') || s.includes('eha') || s.includes('wfh') || s.includes('congress') || s.includes('symposium')) {
    return { tier: 'authoritative', category: 'Medical Congress', label: 'Authoritative' }
  }
  return { tier: 'discovery', category: 'Discovery Feed', label: 'Discovery' }
}

/** Helper to deduce relevant functional team and escalation status */
export function getSignalFunction(signal: Signal): {
  functionName: string
  escalateToLeadership: boolean
} {
  const priority = (signal.priority || signal.severity || 'MEDIUM').toUpperCase()
  const score = signal.score_breakdown?.total ?? signal.score ?? 0
  const isHighImpact = priority === 'CRITICAL' || priority === 'HIGH' || score >= 75

  // Check explicit stakeholders from backend first
  if (signal.stakeholders && Object.keys(signal.stakeholders).length > 0) {
    const sorted = Object.entries(signal.stakeholders).sort((a, b) => b[1] - a[1])
    const top = sorted[0][0].replace(/_/g, ' ')
    const formatted = top.charAt(0).toUpperCase() + top.slice(1)
    return {
      functionName: formatted,
      escalateToLeadership: isHighImpact,
    }
  }

  // Type-based domain fallback
  const st = (signal.signal_type || '').toLowerCase()
  if (st.includes('regulatory') || st.includes('approval') || st.includes('label')) {
    return { functionName: 'Regulatory Affairs', escalateToLeadership: isHighImpact }
  }
  if (st.includes('safety') || st.includes('adverse') || st.includes('warning') || st.includes('blackbox')) {
    return { functionName: 'Safety & Pharmacovigilance', escalateToLeadership: isHighImpact }
  }
  if (st.includes('clinical') || st.includes('trial') || st.includes('phase') || st.includes('efficacy')) {
    return { functionName: 'Medical Affairs', escalateToLeadership: isHighImpact }
  }
  if (st.includes('commercial') || st.includes('market') || st.includes('reimbursement') || st.includes('pricing')) {
    return { functionName: 'Market Access & Pricing', escalateToLeadership: isHighImpact }
  }
  if (st.includes('patent') || st.includes('ip') || st.includes('exclusivity')) {
    return { functionName: 'Legal & Intellectual Property', escalateToLeadership: isHighImpact }
  }

  return { functionName: 'Medical Affairs', escalateToLeadership: isHighImpact }
}

/** Helper to deduce suggested action when not explicitly provided by scoring engine */
export function getSuggestedAction(signal: Signal): string {
  if (signal.score_breakdown?.reason) {
    return signal.score_breakdown.reason
  }
  const { functionName, escalateToLeadership } = getSignalFunction(signal)
  const priority = (signal.priority || signal.severity || 'MEDIUM').toUpperCase()

  if (escalateToLeadership && priority === 'CRITICAL') {
    return `Immediate escalation to Executive Leadership & ${functionName} committee for risk review.`
  }
  if (functionName.includes('Regulatory')) {
    return 'Review regulatory timeline and monitor upcoming milestone readout.'
  }
  if (functionName.includes('Safety')) {
    return 'Conduct internal safety evaluation and cross-reference with surveillance registry.'
  }
  if (functionName.includes('Medical')) {
    return 'Assess clinical trial endpoints and benchmark against competitive asset profile.'
  }
  if (functionName.includes('Market Access')) {
    return 'Assess reimbursement implications and formulary placement impact.'
  }
  return 'Monitor incoming evidence for multi-source corroboration.'
}

export function SignalCard({
  signal,
  onSelect,
  showFullDetails = false,
  className = '',
}: SignalCardProps) {
  const router = useRouter()
  const { role } = useAuth()
  const [isApprovalModalOpen, setIsApprovalModalOpen] = useState<boolean>(false)
  const [currentApprovalStatus, setCurrentApprovalStatus] = useState<string | null | undefined>(
    signal.approval_status
  )
  const [latestApproval, setLatestApproval] = useState<ApprovalRequest | null | undefined>(
    signal.latest_approval_request
  )

  const priorityStr = (signal.priority || signal.severity || 'MEDIUM').toUpperCase()
  const priorityKey = (priorityStr.toLowerCase() || 'medium') as
    | 'critical'
    | 'high'
    | 'medium'
    | 'low'
    | 'neutral'

  const scoreValue =
    signal.score_breakdown?.total !== undefined && signal.score_breakdown.total > 0
      ? Math.round(signal.score_breakdown.total)
      : signal.score !== undefined && signal.score > 0
      ? Math.round(signal.score)
      : priorityStr === 'CRITICAL'
      ? 90
      : priorityStr === 'HIGH'
      ? 80
      : priorityStr === 'MEDIUM'
      ? 60
      : 30

  const rawPayload = (signal as any).raw_payload || {}
  const evidenceUrl =
    signal.canonical_url ||
    (signal as any).url ||
    (signal.sources && signal.sources.length > 0 ? signal.sources[0].url : null) ||
    (signal.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${signal.pmid}/` : null) ||
    (signal.nct_id ? `https://clinicaltrials.gov/study/${signal.nct_id}` : null) ||
    (signal.external_id && signal.external_id.startsWith('http') ? signal.external_id : null) ||
    rawPayload.url ||
    rawPayload.article?.url ||
    rawPayload.link ||
    null

  const sourceName =
    signal.source_name ||
    (signal.sources && signal.sources.length > 0 ? signal.sources[0].name : null) ||
    (signal.source_id ? signal.source_id.toUpperCase().replace(/_/g, ' ') : 'Primary Source')

  const authority = getSourceAuthority(signal.source_id, sourceName)
  const { functionName, escalateToLeadership } = getSignalFunction(signal)
  const suggestedAction = sanitizeText(getSuggestedAction(signal))

  const rawWhatChanged =
    signal.what_changed ||
    (signal.facts && signal.facts.length > 0
      ? signal.facts.join(' ')
      : signal.evidence_text || signal.summary || signal.content || signal.title)
  const whatChanged = sanitizeText(rawWhatChanged)

  const rawWhyItMatters =
    signal.why_it_matters ||
    signal.interpretation ||
    (signal.speculation ? `Strategic perspective: ${signal.speculation}` : null) ||
    'Decision significance pending automated cross-source synthesis.'
  const whyItMatters = sanitizeText(rawWhyItMatters)

  const cleanTitle = sanitizeText(signal.title)

  const rawStatus = (signal.review_status || signal.status || 'UNREVIEWED').toUpperCase()
  const reviewStatusLabel = rawStatus.replace(/_/g, ' ')

  const sourcesCount = signal.sources?.length || 1
  const publishedDate = signal.published_at
    ? new Date(signal.published_at).toLocaleDateString('en-US', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : signal.detectedAt || 'Recent'

  const signalUrl = `/signals/${encodeURIComponent(signal.id || signal.signal_id || '')}`

  const handleCardClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('a, button')) return
    router.push(signalUrl)
  }

  return (
    <article
      onClick={handleCardClick}
      data-scroll-reveal="signal"
      className={`signal-card group ${className}`}
    >
      <header className="signal-card-top">
        <div className="signal-card-tags">
          <Badge tone={priorityKey}>{priorityStr}</Badge>
          <span className={`signal-tier signal-tier-${authority.tier}`}>
            <span className="signal-tier-dot" />
            {authority.tier === 'authoritative' ? 'Evidence primary' : 'Discovery feed'}
          </span>
          {sourcesCount > 1 && (
            <span className="signal-card-flag">
              <Network size={11} />
              {sourcesCount}x convergence
            </span>
          )}
          {escalateToLeadership && (
            <span className="signal-card-flag signal-card-flag-critical">
              <ShieldAlert size={11} />
              Escalate to leadership
            </span>
          )}
          <DataModeBadge mode={signal.data_mode} isSynthetic={signal.is_synthetic} />
        </div>

        <div className="signal-card-score" aria-label={`Priority score ${scoreValue} out of 100`}>
          <Counter
            value={scoreValue}
            places={[100, 10, 1]}
            fontSize={26}
            fontWeight={500}
            textColor="var(--foreground)"
            digitPlaceHolders
            accessibleLabel={`Priority score ${scoreValue} out of 100`}
          />
          <span>/100</span>
        </div>
      </header>

      <h3 className="signal-card-title">
        <Link href={signalUrl}>{cleanTitle}</Link>
      </h3>

      <p className="signal-card-what">{whatChanged}</p>

      <p className="signal-card-why">
        <Sparkles size={12} aria-hidden="true" />
        <span>{whyItMatters}</span>
      </p>

      <div className="signal-card-action">
        <Zap size={12} aria-hidden="true" />
        <span>
          <strong>Suggested</strong> {suggestedAction}
        </span>
      </div>

      {currentApprovalStatus === 'PENDING' ? (
        <div className="signal-card-status signal-card-status-pending">
          <Clock size={14} />
          <div>
            <strong>
              Awaiting executive approval
              {latestApproval?.requested_by_role && (
                <span className="signal-card-status-role"> ({latestApproval.requested_by_role})</span>
              )}
            </strong>
            {latestApproval?.request_note && <p>&ldquo;{latestApproval.request_note}&rdquo;</p>}
          </div>
        </div>
      ) : currentApprovalStatus === 'APPROVED' ? (
        <div className="signal-card-status signal-card-status-approved">
          <CheckCircle size={14} />
          <div>
            <strong>Approved by executive leadership</strong>
            {latestApproval?.resolution_note && <p>Directive: &ldquo;{latestApproval.resolution_note}&rdquo;</p>}
          </div>
        </div>
      ) : currentApprovalStatus === 'REJECTED' ? (
        <div className="signal-card-status signal-card-status-rejected">
          <ShieldAlert size={14} />
          <div>
            <strong>Returned by executive leadership</strong>
            {latestApproval?.resolution_note && <p>Guidance: &ldquo;{latestApproval.resolution_note}&rdquo;</p>}
          </div>
        </div>
      ) : (
        (priorityStr === 'CRITICAL' || priorityStr === 'HIGH') &&
        role !== 'LEADERSHIP' &&
        role !== 'ADMIN' && (
          <div className="signal-card-request-row">
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                setIsApprovalModalOpen(true)
              }}
              className="signal-card-request"
            >
              <ShieldAlert size={12} />
              <span>Request leadership approval</span>
            </button>
          </div>
        )
      )}

      <footer className="signal-card-footer">
        <div className="signal-card-meta">
          <span>{functionName}</span>
          <span aria-hidden="true">/</span>
          <span className="signal-card-source">
            {authority.tier === 'authoritative' ? <Shield size={12} /> : <Globe size={12} />}
            {evidenceUrl ? (
              <a
                href={evidenceUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                title={`Open source article on ${sourceName}`}
              >
                <span>{sourceName}</span>
                <ExternalLink size={10} />
              </a>
            ) : (
              <span>{sourceName}</span>
            )}
          </span>
          <span aria-hidden="true">/</span>
          <span className={`signal-card-queue signal-card-queue-${rawStatus.toLowerCase()}`}>
            {reviewStatusLabel}
          </span>
          <span aria-hidden="true">/</span>
          <span>{publishedDate}</span>
        </div>

        <Link href={signalUrl} className="signal-card-link" onClick={(e) => e.stopPropagation()}>
          View signal
          <ArrowRight size={13} />
        </Link>
      </footer>

      {isApprovalModalOpen && (
        <ApprovalRequestModal
          signal={signal}
          onClose={() => setIsApprovalModalOpen(false)}
          onSubmitted={(approval) => {
            setCurrentApprovalStatus(approval.status)
            setLatestApproval(approval)
          }}
        />
      )}
    </article>
  )
}
