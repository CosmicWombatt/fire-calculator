import { expect, test } from '@playwright/test'

import { assertNoOverflow, waitForCurrent } from './a11yHelpers'

const heading = 'Help keep Ocker Calcs free'

for (const [width, height] of [[1440, 900], [768, 1024]] as const) {
  test.describe(`Support panel at ${width}px`, () => {
    test.use({ viewport: { width, height } })

    for (const { path, container, previous, level } of [
      { path: '/fire', container: '.results-panel', previous: '.results-foot', level: 3 },
      { path: '/debt-recycling', container: '.dr-results', previous: 'details.dr-details', level: 3 },
      { path: '/about', container: 'main', previous: '#calculator-checks', level: 2 },
    ]) {
      test(`is last in ${path} and hidden in print`, async ({ page }) => {
        await page.goto(path)
        if (path !== '/about') await waitForCurrent(page)

        const panel = page.locator('.support-panel')
        await expect(panel).toBeVisible()
        await expect(page.locator(`${container} > ${previous} + .support-panel:last-child`)).toBeVisible()
        await expect(page.getByRole('region', { name: heading, exact: true }).getByRole('heading', {
          name: heading, level, exact: true,
        })).toBeVisible()
        const link = panel.getByRole('link', { name: 'Donate on Ko-fi (opens in a new tab)', exact: true })
        await link.focus()
        await expect(link).toBeFocused()
        await assertNoOverflow(page, path)

        await page.emulateMedia({ media: 'print' })
        await expect(panel).toHaveCSS('display', 'none')
      })
    }
  })
}

for (const path of ['/', '/terms', '/privacy', '/changes']) {
  test(`has no support panel on ${path}`, async ({ page }) => {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.locator('.support-panel')).toHaveCount(0)
  })
}

test('has no support panel while FIRE waits for its first result', async ({ page }) => {
  // Load a worker that never posts a result, keeping the first calculation pending.
  await page.route('**/src/features/calculator/fireCalculation.worker.ts*', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: '',
  }))
  await page.goto('/fire')
  await expect(page.getByRole('heading', { name: 'Calculating results', exact: true })).toBeVisible()
  await expect(page.locator('.support-panel')).toHaveCount(0)
})
