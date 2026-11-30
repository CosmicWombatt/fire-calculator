import { expect, test as base, type Request } from '@playwright/test'
import { PRODUCTION_ORIGIN } from '../../src/analytics/track'

export const previewOrigin = 'http://127.0.0.1:4173'
export const origin = PRODUCTION_ORIGIN
export const salary = '123457'
export const investments = '234568'
export const loanBalance = '765432'
export const monthlyExcessCash = '3457'
export const monthlyRepayment = '5123'
export const sentinels = [
  salary, investments, loanBalance, monthlyExcessCash, monthlyRepayment,
  '123,457', '234,568', '765,432', '3,457', '5,123',
]

const analyticsEndpoint = 'https://ockercalcs.goatcounter.com/count'
const analyticsSearch = /^\?p=(\/|\/fire|\/debt-recycling|\/about|\/terms|\/privacy|\/changes|fire-section-(important-assumptions|government-values|projection-by-year|methodology)|dr-section-(details|loan-split-comparison|yearly-breakdown)|(fire|dr)-reset|(fire|dr)-export-(csv|summary)|error-[a-z]+(-[a-z]+)*-(home|fire|dr|about|terms|privacy|changes))(&e=true)?(&r=https?%3A%2F%2F[^&]+)?$/

export interface RecordedRequest {
  method: string
  url: string
  postData: string | null
}

export function isAnalyticsRequest(url: URL) {
  return url.origin + url.pathname === analyticsEndpoint
}

async function expectAnalyticsRequest(request: Request) {
  const url = new URL(request.url())
  expect(url.origin + url.pathname).toBe(analyticsEndpoint)
  expect(request.method()).toBe('POST')
  expect(request.postData()).toBeNull()
  expect(await request.headerValue('cookie')).toBeNull()
  expect(url.search).toMatch(analyticsSearch)
  expect(url.searchParams.has('e')).toBe(!url.searchParams.get('p')?.startsWith('/'))
  for (const sentinel of sentinels) {
    expect(url.href).not.toContain(sentinel)
    expect(decodeURIComponent(url.href)).not.toContain(sentinel)
  }
}

export const test = base.extend<{ requests: RecordedRequest[] }>({
  requests: [async ({ context }, use) => {
    const requests: RecordedRequest[] = []
    const analyticsRequests: Request[] = []
    const unexpected: string[] = []

    await context.addCookies([{
      name: 'analytics-cookie-test',
      value: 'present',
      domain: '.goatcounter.com',
      path: '/',
      secure: true,
      sameSite: 'None',
    }])

    // The context also sees requests made by dedicated workers.
    context.on('request', (request) => requests.push({
      method: request.method(),
      url: request.url(),
      postData: request.postData(),
    }))
    await context.route('**/*', async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.origin === origin) {
        const response = await route.fetch({ url: previewOrigin + url.pathname + url.search })
        return route.fulfill({ response })
      }
      if (url.origin === previewOrigin) return route.continue()
      if (isAnalyticsRequest(url)) {
        analyticsRequests.push(request)
        return route.fulfill({ status: 200, body: '' })
      }

      unexpected.push(url.href)
      return route.abort()
    })

    await use(requests)
    expect(unexpected, 'Unexpected cross-origin request URLs').toEqual([])
    for (const request of analyticsRequests) await expectAnalyticsRequest(request)
  }, { auto: true }],
})
