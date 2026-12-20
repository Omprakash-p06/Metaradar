import type { LifecycleTimelineItem } from '@/types/api'

/**
 * Canonical asset lifecycle stages.
 *
 * Order and keys mirror `config/haemophilia.yaml` (`lifecycle_stages`) and the
 * backend state machine in `backend/app/workflows/nodes/lifecycle.py`
 * (`LIFECYCLE_STAGE_ORDER`). The last stage, `discontinued`, is terminal and
 * sits outside the progression track: an asset can stop at any point.
 */
export const LIFECYCLE_STAGES = [
  { key: 'announced', label: 'Announced', detail: 'Program announced or first disclosed' },
  { key: 'in_trial', label: 'In trial', detail: 'Phase I/II/III trial under way' },
  { key: 'interim_result', label: 'Interim result', detail: 'Interim or cohort readout reported' },
  { key: 'final_result', label: 'Final result', detail: 'Pivotal or primary-endpoint readout' },
  { key: 'congress_publication', label: 'Congress / publication', detail: 'Presented or published' },
  { key: 'regulatory_development', label: 'Regulatory review', detail: 'Filing submitted or under review' },
  { key: 'approved', label: 'Approved', detail: 'Marketing authorization granted' },
  { key: 'post_market', label: 'Post-market', detail: 'Durability or real-world evidence readout' },
] as const

export type LifecycleStageKey = (typeof LIFECYCLE_STAGES)[number]['key'] | 'discontinued'

const STAGE_INDEX = new Map<string, number>(
  LIFECYCLE_STAGES.map((stage, index) => [stage.key, index]),
)

/**
 * Map a raw stage string to a canonical stage.
 *
 * The backend emits canonical keys (`in_trial`, `approved`, ...). Seeded
 * milestone events use free-text titles ("Phase III FRONTIER-2 Pivotal
 * Initiation"). Both are classified here so the track always shows the same
 * eight stages. Rules run most-specific first.
 */
export function classifyStage(raw: string): LifecycleStageKey {
  const text = raw.trim().toLowerCase()
  if (STAGE_INDEX.has(text) || text === 'discontinued') {
    return text as LifecycleStageKey
  }
  if (/discontinu|terminated|trial halt/.test(text)) return 'discontinued'
  if (/durability|long[- ]term|sustained|real[- ]world|registry readout|years|months efficacy/.test(text)) {
    return 'post_market'
  }
  // "Label expansion" in the seed data is a granted approval, not a filing.
  if (/label expansion/.test(text)) return 'approved'
  if (/approv|marketing authori[sz]ation/.test(text)) return 'approved'
  if (/regulatory|dossier|submission|filing|bla|maa|\bnda\b|under review|acceptance/.test(text)) {
    return 'regulatory_development'
  }
  if (/congress|presentation|poster|publication|abstract/.test(text)) {
    return 'congress_publication'
  }
  if (/interim|cohort clearance|dose regimen/.test(text)) return 'interim_result'
  if (/primary endpoint|topline|endpoint met|readout/.test(text)) return 'final_result'
  if (/phase|trial|initiation|first-in-human|enrolling/.test(text)) return 'in_trial'
  return 'announced'
}

export interface AssetLifecycle {
  /** Index into LIFECYCLE_STAGES of the furthest stage reached. */
  currentIndex: number
  /** True when any event classifies as discontinued. */
  discontinued: boolean
  /** Events grouped by canonical stage key, oldest first. */
  eventsByStage: Map<LifecycleStageKey, LifecycleTimelineItem[]>
  /** Date of the most recent event, or null. */
  lastEventDate: string | null
}

export function summariseLifecycle(events: LifecycleTimelineItem[]): AssetLifecycle {
  const eventsByStage = new Map<LifecycleStageKey, LifecycleTimelineItem[]>()
  let currentIndex = 0
  let discontinued = false
  let lastEventDate: string | null = null

  const sorted = [...events].sort(
    (a, b) => new Date(a.event_date).getTime() - new Date(b.event_date).getTime(),
  )
  for (const event of sorted) {
    const stage = classifyStage(event.stage)
    const bucket = eventsByStage.get(stage) ?? []
    bucket.push(event)
    eventsByStage.set(stage, bucket)
    if (stage === 'discontinued') {
      discontinued = true
    } else {
      currentIndex = Math.max(currentIndex, STAGE_INDEX.get(stage) ?? 0)
    }
    if (!lastEventDate || new Date(event.event_date) > new Date(lastEventDate)) {
      lastEventDate = event.event_date
    }
  }

  return { currentIndex, discontinued, eventsByStage, lastEventDate }
}

export function formatStageDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}
