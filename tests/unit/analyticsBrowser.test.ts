import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const endpoint = 'https://ockercalcs.goatcounter.com/count'
const storageKey = 'fire-calculator:analytics'

beforeEach(() => vi.resetModules())
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it.each([false, true])('applies choice %s even when saving it fails', async (on) => {
  const fail = () => { throw new DOMException('Storage is blocked', 'SecurityError') }
  vi.stubGlobal('localStorage', {
    getItem: () => on ? 'off' : null,
    setItem: fail,
    removeItem: fail,
  })
  vi.stubGlobal('navigator', {})
  vi.stubGlobal('document', { referrer: '' })
  vi.stubGlobal('location', { origin: 'https://ockercalcs.pages.dev' })
  const { changeUsageCounts, usageCountsStatus } = await import('../../src/analytics')

  expect(usageCountsStatus()).toEqual({ browserOptOut: false, checked: !on })
  expect(changeUsageCounts(on)).toBe(false)
  expect(usageCountsStatus()).toEqual({ browserOptOut: false, checked: on })
})

it('flushes once on pagehide on the supplied target', async () => {
  const { analytics, installFlushOnHide } = await import('../../src/analytics')
  const target = new EventTarget()
  const flush = vi.spyOn(analytics, 'flush').mockImplementation(() => {})
  installFlushOnHide(target)

  target.dispatchEvent(new Event('pagehide'))
  expect(flush).toHaveBeenCalledExactlyOnceWith()
})

it('does not flush on visibilitychange while visible', async () => {
  vi.stubGlobal('document', { visibilityState: 'visible' })
  const { analytics, installFlushOnHide } = await import('../../src/analytics')
  const target = new EventTarget()
  const flush = vi.spyOn(analytics, 'flush').mockImplementation(() => {})
  installFlushOnHide(target)

  target.dispatchEvent(new Event('visibilitychange'))
  expect(flush).not.toHaveBeenCalled()
})

it('initialises the browser singleton lazily and flushes on page hide or hidden visibility', async () => {
  const fetch = vi.fn().mockResolvedValue(undefined)
  const getItem = vi.fn().mockReturnValue(null)
  const document = { referrer: '', visibilityState: 'visible' }
  const target = new EventTarget()
  vi.stubEnv('DEV', false)
  vi.stubGlobal('fetch', fetch)
  vi.stubGlobal('localStorage', { getItem })
  vi.stubGlobal('navigator', {})
  vi.stubGlobal('document', document)
  vi.stubGlobal('location', { origin: 'https://ockercalcs.pages.dev' })
  vi.stubGlobal('window', target)

  const { analytics, installFlushOnHide } = await import('../../src/analytics')
  installFlushOnHide()
  expect(getItem).not.toHaveBeenCalled()

  analytics.holdError('render_failed', 'fire')
  expect(getItem).toHaveBeenCalledExactlyOnceWith(storageKey)
  target.dispatchEvent(new Event('visibilitychange'))
  expect(fetch).not.toHaveBeenCalled()

  document.visibilityState = 'hidden'
  target.dispatchEvent(new Event('visibilitychange'))
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([endpoint + '?p=error-render-failed-fire&e=true'])

  analytics.holdError('worker_failed', 'fire')
  target.dispatchEvent(new Event('pagehide'))
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    endpoint + '?p=error-render-failed-fire&e=true',
    endpoint + '?p=error-worker-failed-fire&e=true',
  ])
  expect(getItem).toHaveBeenCalledTimes(1)
})
