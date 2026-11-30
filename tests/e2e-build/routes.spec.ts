import { expect } from '@playwright/test'

import { directRoutes, expectRoute, nonCanonicalRoutes } from '../helpers/routeChecks'
import { isAnalyticsRequest, test, type RecordedRequest } from './network'

function expectLoadPageView(requests: RecordedRequest[], path: string) {
  return expect.poll(() => requests.map(({ url }) => new URL(url))
    .filter(isAnalyticsRequest).map(({ search }) => search)).toEqual([`?p=${path}`])
}

for (const route of directRoutes) {
  test(`loads ${route[0]} directly`, async ({ page, requests }) => {
    await page.goto(route[0])
    await expectRoute(page, route)
    await expectLoadPageView(requests, route[0])
  })
}

for (const [path, route] of nonCanonicalRoutes) {
  test(`normalises ${path} and counts the view shown`, async ({ page, requests }) => {
    await page.goto(path)
    await expectRoute(page, route)
    await expectLoadPageView(requests, route[0])
  })
}
