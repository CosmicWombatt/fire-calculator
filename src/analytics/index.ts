import { browserOptsOut, readUsageCountsChoice, saveUsageCountsChoice } from './consent'
import { createAnalytics, sendsFromOrigin } from './track'
import { sendRequest } from './transport'

export type { UsageCountsChoice } from './consent'
export type { AnalyticsCalculator, AnalyticsErrorCode, AnalyticsEvent, AnalyticsPage, AnalyticsSection } from './events'

type Analytics = ReturnType<typeof createAnalytics>

let instance: Analytics | undefined

function getAnalytics(): Analytics {
  return instance ??= createAnalytics({
    send: sendRequest,
    enabled: sendsFromOrigin({ dev: import.meta.env.DEV, origin: location.origin }),
    browserOptOut: browserOptsOut(navigator),
    choice: readUsageCountsChoice(),
    referrer: document.referrer,
    siteOrigin: location.origin,
  })
}

export const analytics: Omit<Analytics, 'usageCountsStatus'> = {
  pageView: (page) => getAnalytics().pageView(page),
  sectionOpened: (section) => getAnalytics().sectionOpened(section),
  reset: (calculator) => getAnalytics().reset(calculator),
  exportFile: (calculator, format) => getAnalytics().exportFile(calculator, format),
  error: (code, page) => getAnalytics().error(code, page),
  holdError: (code, page) => getAnalytics().holdError(code, page),
  flush: () => getAnalytics().flush(),
  setUsageCounts: (on) => getAnalytics().setUsageCounts(on),
  isOn: () => getAnalytics().isOn(),
}

export function usageCountsStatus(): { browserOptOut: boolean; checked: boolean } {
  return getAnalytics().usageCountsStatus()
}

export function changeUsageCounts(on: boolean): boolean {
  analytics.setUsageCounts(on)
  return saveUsageCountsChoice(on)
}

export function installFlushOnHide(target: EventTarget = window): void {
  target.addEventListener('pagehide', () => analytics.flush())
  target.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') analytics.flush()
  })
}
