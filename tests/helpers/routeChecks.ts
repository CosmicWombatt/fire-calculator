import { expect, type Page } from '@playwright/test'

export const directRoutes = [
  ['/', 'Financial planning calculators', 'Ocker Calcs | Australian FIRE and debt recycling calculators'],
  ['/fire', 'FIRE Planner', 'FIRE Planner | Ocker Calcs'],
  ['/debt-recycling', 'Debt Recycling', 'Debt Recycling | Ocker Calcs'],
  ['/about', 'About these calculators', 'About | Ocker Calcs'],
  ['/terms', 'Terms of use', 'Terms of use | Ocker Calcs'],
  ['/privacy', 'Privacy', 'Privacy | Ocker Calcs'],
  ['/changes', 'Changes', 'Changes | Ocker Calcs'],
] as const

type RouteExpectation = typeof directRoutes[number]
export const [home, fire, , about] = directRoutes
export const nonCanonicalRoutes = [
  ['/unknown', home],
  ['/fire/', fire],
  ['/fire?x=1', fire],
  ['/?x=1#y', home],
] as const

export async function expectRoute(page: Page, [path, heading, title]: RouteExpectation) {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading)
  await expect.poll(() => page.title()).toBe(title)
  const url = new URL(page.url())
  expect(url.pathname).toBe(path)
  expect(url.search).toBe('')
  expect(url.hash).toBe('')
}
