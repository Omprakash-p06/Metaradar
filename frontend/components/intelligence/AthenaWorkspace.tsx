'use client'

import React, { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import type { AthenaStreamMeta } from '@/lib/api'
import { getAthenaSuggestedQuestions, streamAthena } from '@/lib/api'
import { formatError, FormattedError } from '@/lib/errors'
import { SectionTitle } from '@/components/metaradar'
import { sanitizeText, sanitizeMarkdownText } from '@/lib/mappers'
import { ErrorState } from '../common/ErrorState'
import {
  BrainCircuit,
  ChevronRight,
  Sparkles,
  ExternalLink,
  Loader2,
  ArrowUp,
  BookOpen,
  ShieldCheck,
  Layers,
} from 'lucide-react'

type AthenaPhase = 'idle' | 'thinking' | 'streaming' | 'done'

function modeLabel(meta: AthenaStreamMeta | null, degraded: boolean): string {
  if (!meta) return 'Gemma 3 reasoning'
  switch (meta.response_type) {
    case 'assistant_intro':
      return 'Assistant intro'
    case 'insufficient_evidence':
      return 'No grounding evidence'
    default:
      return degraded ? 'Degraded factual' : 'Gemma 3 reasoning'
  }
}

export function AthenaWorkspace() {
  const [prompt, setPrompt] = useState('')
  const [phase, setPhase] = useState<AthenaPhase>('idle')
  const [answer, setAnswer] = useState('')
  const [meta, setMeta] = useState<AthenaStreamMeta | null>(null)
  const [degraded, setDegraded] = useState(false)
  const [streamNotice, setStreamNotice] = useState<string | null>(null)
  const [error, setError] = useState<FormattedError | null>(null)
  const [suggestedQueries, setSuggestedQueries] = useState<string[]>([
    'What are the 5-year durability outcomes and bleed reductions for AAV5 gene therapy in Haemophilia A?',
    'How do the Phase 3 FRONTIER-2 Mim8 zero-bleed readouts compare with prophylactic factor infusions?',
    'What regulatory action milestones and PDUFA timelines are expected for anti-TFPI prophylaxis?',
    'What are the EMA CHMP 5-year safety conclusions regarding vector shedding and liver transaminitis?',
  ])
  const [signalsCount, setSignalsCount] = useState(4)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    let active = true
    getAthenaSuggestedQuestions().then((res) => {
      if (active && res.questions && res.questions.length > 0) {
        setSuggestedQueries(res.questions)
        if (res.signals_count) setSignalsCount(res.signals_count)
      }
    })
    return () => {
      active = false
    }
  }, [])

  // Abort any in-flight stream on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  const busy = phase === 'thinking' || phase === 'streaming'

  const handleQuery = async (queryText?: string) => {
    const q = (queryText ?? prompt).trim()
    if (!q || busy) return

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    setPhase('thinking')
    setError(null)
    setAnswer('')
    setMeta(null)
    setDegraded(false)
    setStreamNotice(null)

    try {
      await streamAthena(
        q,
        {
          onMeta: (m) => setMeta(m),
          onToken: (delta) =>
            setAnswer((prev) => {
              if (prev.length === 0) setPhase('streaming')
              return prev + delta
            }),
          onDegraded: () => setDegraded(true),
          onError: (message) => setStreamNotice(message),
        },
        controller.signal
      )
      if (!controller.signal.aborted) setPhase('done')
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return
      setError(formatError(err, 'Athena synthesis query failed.'))
      setPhase('done')
    }
  }

  const liveCitations = meta?.evidence.filter((e) => !e.is_synthetic).length ?? 0
  const fixtureCitations = meta?.evidence.filter((e) => e.is_synthetic).length ?? 0

  return (
    <>
      <SectionTitle
        eyebrow="Grounded Synthesis & Semantic Q&A"
        title="Ask Athena"
        detail="Biomedical question answering with PII/PHI scrubbing and factual evidence grounding."
      />

      <div className="athena-grid">
        <section className="athena-panel athena-prompt-panel" aria-label="Ask a question">
          <div className="athena-intro">
            <span className="athena-mark" aria-hidden="true">
              <BrainCircuit size={22} />
            </span>
            <p className="eyebrow">Evidence-grounded assistant</p>
            <h2>Ask anything about the clinical landscape.</h2>
            <p className="athena-lede">
              Athena searches the 384-dimensional evidence index, applies PII/PHI scrubbing, and
              synthesizes answers using local Gemma 3 or privacy-gated fallback.
            </p>
          </div>

          <div className="athena-prompts">
            <div className="athena-prompts-head">
              <Sparkles size={12} />
              <span>Suggested from {signalsCount} active signals</span>
            </div>
            <ol>
              {suggestedQueries.map((q, idx) => (
                <li key={q}>
                  <button
                    type="button"
                    onClick={() => {
                      setPrompt(q)
                      handleQuery(q)
                    }}
                    disabled={busy}
                  >
                    <span className="athena-prompt-index">{String(idx + 1).padStart(2, '0')}</span>
                    <span className="athena-prompt-text">{q}</span>
                    <ChevronRight size={14} className="athena-prompt-arrow" />
                  </button>
                </li>
              ))}
            </ol>
          </div>

          <form
            className="athena-composer"
            onSubmit={(e) => {
              e.preventDefault()
              handleQuery()
            }}
          >
            <label htmlFor="athena-prompt" className="athena-composer-label">
              Ask a custom question
            </label>
            <div className="athena-composer-row">
              <input
                id="athena-prompt"
                type="text"
                placeholder="Ask a question about haemophilia competitive signals..."
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                disabled={busy}
              />
              <button
                type="submit"
                className="btn btn-primary athena-submit"
                disabled={!prompt.trim() || busy}
              >
                {busy ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    <span>{phase === 'streaming' ? 'Streaming' : 'Thinking'}</span>
                  </>
                ) : (
                  <>
                    <span>Ask Athena</span>
                    <ArrowUp size={13} />
                  </>
                )}
              </button>
            </div>
            <p className="athena-composer-note">
              <ShieldCheck size={11} />
              <span>Clinical text is scrubbed in memory before any model call.</span>
            </p>
          </form>
        </section>

        <section className="athena-panel athena-answer-panel" aria-live="polite">
          {phase === 'thinking' ? (
            <div className="athena-thinking">
              <span className="athena-thinking-mark">
                <Loader2 size={20} className="animate-spin" />
              </span>
              <p>Athena is thinking</p>
              <span>Searching the evidence index and evaluating grounded sources...</span>
            </div>
          ) : error ? (
            <ErrorState message={error.message} onRetry={() => handleQuery()} />
          ) : answer ? (
            <div className="athena-result">
              <header className="athena-result-head">
                <div className="athena-result-title">
                  <Sparkles size={13} />
                  <span>Grounded synthesis</span>
                </div>
                <span className="athena-mode">{modeLabel(meta, degraded)}</span>
              </header>

              {prompt && (
                <p className="athena-result-question">
                  <span>Question</span>
                  {prompt}
                </p>
              )}

              <div className="athena-answer-body">
                {sanitizeMarkdownText(answer)}
                {phase === 'streaming' && <span className="athena-caret" aria-hidden="true" />}
              </div>

              {streamNotice && <p className="athena-notice">{streamNotice}</p>}

              {meta && meta.evidence.length > 0 && (
                <div className="athena-citations">
                  <div className="athena-citations-head">
                    <span className="athena-citations-title">
                      <BookOpen size={12} />
                      <span>Grounded evidence ({meta.evidence_count})</span>
                    </span>
                    <div className="athena-citation-flags">
                      {liveCitations > 0 && (
                        <span className="athena-flag athena-flag-live">
                          <i aria-hidden="true" />
                          {liveCitations} live
                        </span>
                      )}
                      {fixtureCitations > 0 && (
                        <span className="athena-flag athena-flag-fixture">
                          {fixtureCitations} test fixture
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="athena-citations-note">
                    Open any citation to inspect the source signal and verify the evidence.
                  </p>
                  <ul className="athena-citation-list">
                    {meta.evidence.map((ev, idx) => {
                      const detailHref = `/signals/${encodeURIComponent(ev.signal_id)}`
                      const isSynthetic = Boolean(ev.is_synthetic)
                      return (
                        <li key={`${ev.signal_id}-${idx}`}>
                          <div className="athena-citation-meta">
                            <span
                              className={`athena-flag ${
                                isSynthetic ? 'athena-flag-fixture' : 'athena-flag-live'
                              }`}
                            >
                              {isSynthetic && <i aria-hidden="true" />}
                              {isSynthetic ? 'Test fixture' : 'Live'}
                            </span>
                            <Link href={detailHref} className="athena-citation-link">
                              <strong>{sanitizeText(ev.title)}</strong>
                            </Link>
                            <span className="athena-citation-source">
                              <Link href={detailHref}>
                                {ev.source_id}
                                <ExternalLink size={10} />
                              </Link>
                              {ev.canonical_url && (
                                <a
                                  href={ev.canonical_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Open original source for ${ev.title}`}
                                >
                                  <ExternalLink size={11} />
                                </a>
                              )}
                            </span>
                          </div>
                          <p className="athena-citation-excerpt">{sanitizeText(ev.excerpt)}</p>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="athena-idle">
              <span className="athena-idle-mark" aria-hidden="true">
                <BrainCircuit size={26} />
              </span>
              <p className="eyebrow">Assistant ready</p>
              <h3>Athena is ready</h3>
              <p>
                Select a suggested prompt or enter a custom clinical query to generate a grounded,
                cited synthesis.
              </p>
              <ul className="athena-idle-facts">
                <li>
                  <Layers size={13} />
                  <span>Retrieval over 384-dimensional indexed evidence</span>
                </li>
                <li>
                  <ShieldCheck size={13} />
                  <span>PII/PHI scrubbed before inference</span>
                </li>
                <li>
                  <BookOpen size={13} />
                  <span>Every statement cites source signals</span>
                </li>
              </ul>
            </div>
          )}
        </section>
      </div>
    </>
  )
}
