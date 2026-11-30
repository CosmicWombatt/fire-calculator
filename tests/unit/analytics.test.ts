import { afterEach, assertType, describe, expect, it, vi } from 'vitest'

import { browserOptsOut, readUsageCountsChoice, saveUsageCountsChoice } from '../../src/analytics/consent'
import { eventUrl, pageFromPath, type AnalyticsEvent } from '../../src/analytics/events'
import { createAnalytics, sendsFromOrigin } from '../../src/analytics/track'
import { sendRequest } from '../../src/analytics/transport'

const endpoint = 'https://ockercalcs.goatcounter.com/count'
const storageKey = 'fire-calculator:analytics'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('analytics pages from paths', () => {
  it.each([
    ['/fire', 'fire'],
    ['/debt-recycling', 'debt_recycling'],
    ['/about', 'about'],
    ['/terms', 'terms'],
    ['/privacy', 'privacy'],
    ['/changes', 'changes'],
    ['/', 'home'],
    ['/unknown', 'home'],
    ['/nope', 'home'],
    ['/fire/extra', 'home'],
    ['/fire/', 'home'],
    ['', 'home'],
  ] as const)('maps %j to %s', (pathname, page) => {
    expect(pageFromPath(pathname)).toBe(page)
  })
})

describe('analytics event URLs', () => {
  it.each<{ event: AnalyticsEvent; query: string }>([
    { event: { type: 'page_view', page: 'home' }, query: '?p=/' },
    { event: { type: 'page_view', page: 'fire' }, query: '?p=/fire' },
    { event: { type: 'page_view', page: 'debt_recycling' }, query: '?p=/debt-recycling' },
    { event: { type: 'page_view', page: 'about' }, query: '?p=/about' },
    { event: { type: 'page_view', page: 'terms' }, query: '?p=/terms' },
    { event: { type: 'page_view', page: 'privacy' }, query: '?p=/privacy' },
    { event: { type: 'page_view', page: 'changes' }, query: '?p=/changes' },
    { event: { type: 'section_opened', section: 'important_assumptions' }, query: '?p=fire-section-important-assumptions&e=true' },
    { event: { type: 'section_opened', section: 'government_values' }, query: '?p=fire-section-government-values&e=true' },
    { event: { type: 'section_opened', section: 'methodology' }, query: '?p=fire-section-methodology&e=true' },
    { event: { type: 'section_opened', section: 'details' }, query: '?p=dr-section-details&e=true' },
    { event: { type: 'section_opened', section: 'loan_split_comparison' }, query: '?p=dr-section-loan-split-comparison&e=true' },
    { event: { type: 'section_opened', section: 'yearly_breakdown' }, query: '?p=dr-section-yearly-breakdown&e=true' },
    { event: { type: 'reset', calculator: 'fire' }, query: '?p=fire-reset&e=true' },
    { event: { type: 'reset', calculator: 'debt_recycling' }, query: '?p=dr-reset&e=true' },
    { event: { type: 'export', calculator: 'fire', format: 'csv' }, query: '?p=fire-export-csv&e=true' },
    { event: { type: 'export', calculator: 'fire', format: 'summary' }, query: '?p=fire-export-summary&e=true' },
    { event: { type: 'export', calculator: 'debt_recycling', format: 'csv' }, query: '?p=dr-export-csv&e=true' },
    { event: { type: 'export', calculator: 'debt_recycling', format: 'summary' }, query: '?p=dr-export-summary&e=true' },
    { event: { type: 'error', code: 'calculation_failed', page: 'debt_recycling' }, query: '?p=error-calculation-failed-dr&e=true' },
    { event: { type: 'error', code: 'render_failed', page: 'home' }, query: '?p=error-render-failed-home&e=true' },
    { event: { type: 'error', code: 'render_failed', page: 'terms' }, query: '?p=error-render-failed-terms&e=true' },
    { event: { type: 'error', code: 'render_failed', page: 'privacy' }, query: '?p=error-render-failed-privacy&e=true' },
    { event: { type: 'error', code: 'render_failed', page: 'changes' }, query: '?p=error-render-failed-changes&e=true' },
    { event: { type: 'error', code: 'worker_failed', page: 'about' }, query: '?p=error-worker-failed-about&e=true' },
    { event: { type: 'error', code: 'saved_draft_unreadable', page: 'fire' }, query: '?p=error-saved-draft-unreadable-fire&e=true' },
    { event: { type: 'error', code: 'storage_unavailable', page: 'fire' }, query: '?p=error-storage-unavailable-fire&e=true' },
    { event: { type: 'error', code: 'reset_not_deleted', page: 'fire' }, query: '?p=error-reset-not-deleted-fire&e=true' },
  ])('uses the query $query', ({ event, query }) => {
    expect(eventUrl(event)).toBe(endpoint + query)
  })

  it('encodes a referrer origin and includes it only on a page view', () => {
    const origin = 'https://www.google.com'
    expect(eventUrl({ type: 'page_view', page: 'fire' }, origin))
      .toBe(endpoint + '?p=/fire&r=https%3A%2F%2Fwww.google.com')
    expect(eventUrl({ type: 'reset', calculator: 'fire' }, origin))
      .toBe(endpoint + '?p=fire-reset&e=true')
  })
})

// Checked by typecheck:tests.
assertType<() => void>(() => {
  // @ts-expect-error Unknown page.
  eventUrl({ type: 'page_view', page: 'unknown' })
  // @ts-expect-error Unknown section.
  eventUrl({ type: 'section_opened', section: 'unknown' })
  // @ts-expect-error Unknown error code.
  eventUrl({ type: 'error', code: 'unknown', page: 'fire' })
  // @ts-expect-error Extra event fields are forbidden.
  eventUrl({ type: 'page_view', page: 'fire', amount: 123 })
})

describe('analytics consent', () => {
  it.each([
    [{ globalPrivacyControl: true }, true],
    [{ doNotTrack: '1' }, true],
    [{ doNotTrack: '0' }, false],
    [{ doNotTrack: null }, false],
    [{}, false],
    [{ globalPrivacyControl: false }, false],
  ] as const)('checks browser privacy signal %j', (nav, expected) => {
    expect(browserOptsOut(nav)).toBe(expected)
  })

  it.each([
    ['off', 'off'],
    [null, 'on'],
    ['unknown', 'on'],
  ])('reads a stored value of %j as %s', (value, expected) => {
    const getItem = vi.fn().mockReturnValue(value)
    vi.stubGlobal('localStorage', { getItem })

    expect(readUsageCountsChoice()).toBe(expected)
    expect(getItem).toHaveBeenCalledExactlyOnceWith(storageKey)
  })

  it('reports unreadable storage and propagates write and removal failures', () => {
    vi.stubGlobal('localStorage', undefined)
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() { throw new DOMException('blocked', 'SecurityError') },
    })

    expect(readUsageCountsChoice()).toBe('unreadable')
    expect(saveUsageCountsChoice(false)).toBe(false)
    expect(saveUsageCountsChoice(true)).toBe(false)
  })

  it('stores off and removes the key when switched on', () => {
    const setItem = vi.fn()
    const removeItem = vi.fn()
    vi.stubGlobal('localStorage', { setItem, removeItem })

    expect(saveUsageCountsChoice(false)).toBe(true)
    expect(setItem).toHaveBeenCalledExactlyOnceWith(storageKey, 'off')
    expect(removeItem).not.toHaveBeenCalled()

    expect(saveUsageCountsChoice(true)).toBe(true)
    expect(removeItem).toHaveBeenCalledExactlyOnceWith(storageKey)
    expect(setItem).toHaveBeenCalledTimes(1)
  })
})

describe('analytics sending origin', () => {
  it('allows the exact production origin in a production build', () => {
    expect(sendsFromOrigin({ dev: false, origin: 'https://ockercalcs.pages.dev' })).toBe(true)
  })

  it('blocks the production origin in development', () => {
    expect(sendsFromOrigin({ dev: true, origin: 'https://ockercalcs.pages.dev' })).toBe(false)
  })

  it.each([
    'http://127.0.0.1:4173',
    'http://localhost:4173',
    'https://abc123.ockercalcs.pages.dev',
    'http://ockercalcs.pages.dev',
    'https://ockercalcs.pages.dev:8443',
    'https://ockercalcs.pages.dev.example.com',
    'null',
  ])('blocks %s in a production build', (origin) => {
    expect(sendsFromOrigin({ dev: false, origin })).toBe(false)
  })
})

function recordAnalytics(options: Partial<Parameters<typeof createAnalytics>[0]> = {}) {
  const send = vi.fn<(url: string) => void>()
  const analytics = createAnalytics({
    enabled: true,
    browserOptOut: false,
    choice: 'on',
    referrer: '',
    siteOrigin: 'https://ockercalcs.pages.dev',
    ...options,
    send,
  })
  return { analytics, send }
}

describe('analytics tracking', () => {
  it.each<Partial<Parameters<typeof createAnalytics>[0]>>([
    { enabled: false },
    { browserOptOut: true },
    { choice: 'off' },
    { choice: 'unreadable' },
  ])('does not send when off (%j)', (options) => {
    const { analytics, send } = recordAnalytics(options)

    expect(analytics.isOn()).toBe(false)
    analytics.pageView('home')
    analytics.sectionOpened('details')
    analytics.reset('fire')
    analytics.exportFile('fire', 'csv')
    analytics.error('saved_draft_unreadable', 'fire')
    analytics.holdError('calculation_failed', 'fire')
    analytics.flush()
    expect(send).not.toHaveBeenCalled()
  })

  it('counts page changes and de-duplicates sections within each page view', () => {
    const { analytics, send } = recordAnalytics()

    analytics.pageView('home')
    analytics.pageView('home')
    expect(send.mock.calls).toEqual([[endpoint + '?p=/']])
    analytics.pageView('fire')
    expect(send.mock.calls).toEqual([[endpoint + '?p=/'], [endpoint + '?p=/fire']])

    analytics.sectionOpened('details')
    analytics.pageView('fire')
    analytics.sectionOpened('details')
    expect(send).toHaveBeenCalledTimes(3)

    analytics.pageView('home')
    analytics.sectionOpened('details')
    expect(send.mock.calls.slice(2)).toEqual([
      [endpoint + '?p=dr-section-details&e=true'],
      [endpoint + '?p=/'],
      [endpoint + '?p=dr-section-details&e=true'],
    ])
  })

  it('sends the projection disclosure once per FIRE page view', () => {
    const { analytics, send } = recordAnalytics()
    const event = endpoint + '?p=fire-section-projection-by-year&e=true'

    analytics.pageView('fire')
    analytics.sectionOpened('projection_by_year')
    analytics.sectionOpened('projection_by_year')
    expect(send.mock.calls).toEqual([[endpoint + '?p=/fire'], [event]])

    analytics.pageView('home')
    analytics.pageView('fire')
    analytics.sectionOpened('projection_by_year')
    expect(send.mock.calls.slice(2)).toEqual([[endpoint + '?p=/'], [endpoint + '?p=/fire'], [event]])
  })

  it('counts every reset and export', () => {
    const { analytics, send } = recordAnalytics()

    analytics.reset('fire')
    analytics.reset('fire')
    analytics.exportFile('debt_recycling', 'csv')
    analytics.exportFile('debt_recycling', 'csv')
    expect(send.mock.calls).toEqual([
      [endpoint + '?p=fire-reset&e=true'],
      [endpoint + '?p=fire-reset&e=true'],
      [endpoint + '?p=dr-export-csv&e=true'],
      [endpoint + '?p=dr-export-csv&e=true'],
    ])
  })

  it('counts immediate errors once per name across page views', () => {
    const { analytics, send } = recordAnalytics()

    analytics.error('saved_draft_unreadable', 'fire')
    analytics.error('saved_draft_unreadable', 'fire')
    expect(send).toHaveBeenCalledExactlyOnceWith(endpoint + '?p=error-saved-draft-unreadable-fire&e=true')
    analytics.pageView('home')
    analytics.error('saved_draft_unreadable', 'fire')
    analytics.error('saved_draft_unreadable', 'debt_recycling')

    expect(send.mock.calls.slice(1)).toEqual([
      [endpoint + '?p=/'],
      [endpoint + '?p=error-saved-draft-unreadable-dr&e=true'],
    ])
  })

  it('flushes held errors before a page view and never queues a sent name', () => {
    const { analytics, send } = recordAnalytics()

    analytics.holdError('calculation_failed', 'fire')
    analytics.holdError('calculation_failed', 'fire')
    expect(send).not.toHaveBeenCalled()

    analytics.pageView('home')
    expect(send.mock.calls).toEqual([
      [endpoint + '?p=error-calculation-failed-fire&e=true'],
      [endpoint + '?p=/'],
    ])

    analytics.holdError('calculation_failed', 'fire')
    analytics.flush()
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('flushes errors in the order held and empties the queue', () => {
    const { analytics, send } = recordAnalytics()
    analytics.holdError('worker_failed', 'debt_recycling')
    analytics.holdError('storage_unavailable', 'fire')

    analytics.flush()
    expect(send.mock.calls).toEqual([
      [endpoint + '?p=error-worker-failed-dr&e=true'],
      [endpoint + '?p=error-storage-unavailable-fire&e=true'],
    ])
    analytics.flush()
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('counts a queued name only once if the same error is sent immediately', () => {
    const { analytics, send } = recordAnalytics()
    analytics.holdError('render_failed', 'fire')
    analytics.error('render_failed', 'fire')
    expect(send).toHaveBeenCalledExactlyOnceWith(endpoint + '?p=error-render-failed-fire&e=true')
    analytics.flush()
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('discards held errors when off and sends nothing on re-enable or a repeated page', () => {
    const { analytics, send } = recordAnalytics()

    analytics.holdError('calculation_failed', 'fire')
    analytics.setUsageCounts(false)
    expect(analytics.isOn()).toBe(false)
    analytics.holdError('worker_failed', 'fire')
    analytics.setUsageCounts(true)
    expect(analytics.isOn()).toBe(true)
    analytics.flush()
    expect(send).not.toHaveBeenCalled()

    analytics.pageView('fire')
    analytics.setUsageCounts(false)
    analytics.setUsageCounts(true)
    analytics.pageView('fire')
    expect(send).toHaveBeenCalledExactlyOnceWith(endpoint + '?p=/fire')
  })

  it.each<Partial<Parameters<typeof createAnalytics>[0]>>([
    { enabled: false },
    { browserOptOut: true },
  ])('stays off for a load with %j after changing the user choice', (options) => {
    const { analytics, send } = recordAnalytics(options)

    analytics.setUsageCounts(true)
    expect(analytics.isOn()).toBe(false)
    analytics.pageView('home')
    expect(send).not.toHaveBeenCalled()
  })

  it('accepts a new choice to turn usage counts on after an unreadable load', () => {
    const { analytics, send } = recordAnalytics({ choice: 'unreadable' })

    analytics.pageView('about')
    expect(analytics.isOn()).toBe(false)
    expect(send).not.toHaveBeenCalled()

    analytics.setUsageCounts(true)
    expect(analytics.isOn()).toBe(true)
    expect(send).not.toHaveBeenCalled()
    analytics.pageView('home')
    expect(send).toHaveBeenCalledExactlyOnceWith(endpoint + '?p=/')
  })

  it('sends only the external referrer origin and only on the first page view', () => {
    const { analytics, send } = recordAnalytics({ referrer: 'https://www.google.com/search?q=x' })

    analytics.pageView('fire')
    analytics.pageView('about')
    expect(send.mock.calls).toEqual([
      [endpoint + '?p=/fire&r=https%3A%2F%2Fwww.google.com'],
      [endpoint + '?p=/about'],
    ])
  })

  it('never sends the referrer after the load page view, even if counts are turned on later', () => {
    const { analytics, send } = recordAnalytics({ choice: 'off', referrer: 'https://www.google.com/search?q=x' })

    analytics.pageView('home')
    analytics.pageView('about')
    analytics.setUsageCounts(true)
    analytics.pageView('fire')
    expect(send.mock.calls).toEqual([[endpoint + '?p=/fire']])
  })

  it.each(['https://ockercalcs.pages.dev/about', '', 'not a url', 'android-app://com.google.android.gm/'])('omits referrer %j', (referrer) => {
    const { analytics, send } = recordAnalytics({ referrer })
    analytics.pageView('fire')
    expect(send).toHaveBeenCalledExactlyOnceWith(endpoint + '?p=/fire')
  })
})

describe('analytics transport', () => {
  it('posts with exactly the specified options and no body', () => {
    const fetch = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('fetch', fetch)
    const url = endpoint + '?p=/'

    expect(sendRequest(url)).toBeUndefined()
    expect(fetch).toHaveBeenCalledExactlyOnceWith(url, {
      method: 'POST',
      mode: 'no-cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      keepalive: true,
    })
    expect(Object.keys(fetch.mock.calls[0]![1] as object)).toEqual(['method', 'mode', 'credentials', 'referrerPolicy', 'keepalive'])
  })

  it.each([
    ['rejecting', () => Promise.reject(new Error('offline'))],
    ['throwing', () => { throw new Error('blocked') }],
  ] as const)('ignores a %s fetch without logging', async (_label, implementation) => {
    const spies = Object.getOwnPropertyNames(console).flatMap((key) => {
      const method = key as keyof Console
      return typeof console[method] === 'function' ? [vi.spyOn(console, method)] : []
    })
    const fetch = vi.fn(implementation)
    vi.stubGlobal('fetch', fetch)

    expect(sendRequest(endpoint + '?p=/')).toBeUndefined()
    await Promise.resolve()

    expect(fetch).toHaveBeenCalledTimes(1)
    for (const spy of spies) expect(spy).not.toHaveBeenCalled()
  })
})
