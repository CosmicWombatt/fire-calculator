import { readSaved, removeSaved, writeSaved } from '../features/savedDraftStorage'

export const ANALYTICS_KEY = 'fire-calculator:analytics'

export type UsageCountsChoice = 'on' | 'off' | 'unreadable'

interface BrowserPrivacySignals {
  globalPrivacyControl?: boolean
  doNotTrack?: string | null
}

export function browserOptsOut(nav: BrowserPrivacySignals): boolean {
  return nav.globalPrivacyControl === true || nav.doNotTrack === '1'
}

export function readUsageCountsChoice(): UsageCountsChoice {
  const saved = readSaved(ANALYTICS_KEY)
  if (!saved.ok) return 'unreadable'
  return saved.value === 'off' ? 'off' : 'on'
}

export function saveUsageCountsChoice(on: boolean): boolean {
  return on ? removeSaved(ANALYTICS_KEY) : writeSaved(ANALYTICS_KEY, 'off')
}
