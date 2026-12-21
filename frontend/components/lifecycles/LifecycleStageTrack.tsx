'use client'

import type { CSSProperties } from 'react'
import { Check } from 'lucide-react'
import { LIFECYCLE_STAGES, type AssetLifecycle } from '@/lib/lifecycle'

interface LifecycleStageTrackProps {
  summary: AssetLifecycle
  selectedIndex: number
  onSelect: (index: number) => void
  assetName: string
}

/**
 * The eight canonical lifecycle stages for one asset.
 *
 * A stage is "reached" filled when it has recorded events, "inferred" when
 * the asset passed it on the way to a later recorded stage but no event was
 * recorded there, "current" for the furthest stage reached, and muted while
 * still ahead. Clicking a stage shows its recorded events.
 */
export function LifecycleStageTrack({
  summary,
  selectedIndex,
  onSelect,
  assetName,
}: LifecycleStageTrackProps) {
  return (
    <ol className="lifecycle-track" aria-label={`Lifecycle stages for ${assetName}`}>
      {LIFECYCLE_STAGES.map((stage, index) => {
        const events = summary.eventsByStage.get(stage.key)
        const hasEvents = Boolean(events?.length)
        const isCurrent = index === summary.currentIndex
        const isReached = index < summary.currentIndex
        const state = isCurrent
          ? ' is-current'
          : isReached && hasEvents
            ? ' is-reached'
            : isReached
              ? ' is-inferred'
              : ''
        return (
          <li
            key={stage.key}
            className={`lifecycle-track-item${state}`}
            style={{ '--stage-delay': `${index * 65}ms` } as CSSProperties}
          >
            <button
              type="button"
              className="lifecycle-stage"
              aria-current={isCurrent ? 'step' : undefined}
              aria-pressed={selectedIndex === index}
              title={
                hasEvents
                  ? `${events!.length} recorded milestone${events!.length === 1 ? '' : 's'}`
                  : isReached
                    ? 'Passed on the way to a later stage; no milestone recorded here'
                    : isCurrent
                      ? 'Current stage'
                      : 'Not reached yet'
              }
              onClick={() => onSelect(index)}
            >
              <span className="lifecycle-stage-dot" aria-hidden="true">
                {(isReached && hasEvents) || isCurrent ? (
                  isCurrent ? (
                    index + 1
                  ) : (
                    <Check size={13} strokeWidth={3} />
                  )
                ) : (
                  index + 1
                )}
              </span>
              <span className="lifecycle-stage-label">{stage.label}</span>
              {hasEvents && (
                <span className="lifecycle-stage-count">
                  {events!.length} event{events!.length === 1 ? '' : 's'}
                </span>
              )}
            </button>
          </li>
        )
      })}
    </ol>
  )
}
