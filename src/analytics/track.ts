import type { UsageCountsChoice } from './consent'
import { eventUrl, type AnalyticsCalculator, type AnalyticsErrorCode, type AnalyticsPage, type AnalyticsSection } from './events'

export const PRODUCTION_ORIGIN = 'https://ockercalcs.pages.dev'

export function sendsFromOrigin({ dev, origin }: { dev: boolean; origin: string }): boolean {
  return dev === false && origin === PRODUCTION_ORIGIN
}

interface AnalyticsOptions {
  send: (url: string) => void
  enabled: boolean
  browserOptOut: boolean
  choice: UsageCountsChoice
  referrer: string
  siteOrigin: string
}

function externalReferrerOrigin(referrer: string, siteOrigin: string): string | undefined {
  try {
    const { origin } = new URL(referrer)
    if (origin !== 'null' && origin !== siteOrigin) return origin
  } catch {
    // A missing or invalid referrer adds no origin.
  }
}

export function createAnalytics({ send, enabled, browserOptOut, choice, referrer, siteOrigin }: AnalyticsOptions) {
  let usageCountsOn = choice === 'on'
  let lastPage: AnalyticsPage | undefined
  let loadPageViewDone = false
  const openedSections = new Set<AnalyticsSection>()
  const sentErrors = new Set<string>()
  const heldErrors = new Set<string>()

  function isOn(): boolean {
    return enabled && !browserOptOut && usageCountsOn
  }

  function sendError(url: string): void {
    if (sentErrors.has(url)) return
    heldErrors.delete(url)
    sentErrors.add(url)
    send(url)
  }

  function flush(): void {
    if (!isOn()) return
    for (const url of heldErrors) sendError(url)
  }

  return {
    pageView(page: AnalyticsPage): void {
      const loadPageView = !loadPageViewDone
      loadPageViewDone = true
      if (!isOn() || page === lastPage) return
      flush()
      const origin = loadPageView ? externalReferrerOrigin(referrer, siteOrigin) : undefined
      lastPage = page
      openedSections.clear()
      send(eventUrl({ type: 'page_view', page }, origin))
    },

    sectionOpened(section: AnalyticsSection): void {
      if (!isOn() || openedSections.has(section)) return
      openedSections.add(section)
      send(eventUrl({ type: 'section_opened', section }))
    },

    reset(calculator: AnalyticsCalculator): void {
      if (isOn()) send(eventUrl({ type: 'reset', calculator }))
    },

    exportFile(calculator: AnalyticsCalculator, format: 'csv' | 'summary'): void {
      if (isOn()) send(eventUrl({ type: 'export', calculator, format }))
    },

    error(code: AnalyticsErrorCode, page: AnalyticsPage): void {
      if (isOn()) sendError(eventUrl({ type: 'error', code, page }))
    },

    holdError(code: AnalyticsErrorCode, page: AnalyticsPage): void {
      if (!isOn()) return
      const url = eventUrl({ type: 'error', code, page })
      if (!sentErrors.has(url)) heldErrors.add(url)
    },

    flush,

    setUsageCounts(on: boolean): void {
      usageCountsOn = on
      if (!on) heldErrors.clear()
    },

    usageCountsStatus(): { browserOptOut: boolean; checked: boolean } {
      return { browserOptOut, checked: usageCountsOn }
    },

    isOn,
  }
}
