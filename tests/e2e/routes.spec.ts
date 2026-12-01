import { expect, test } from '@playwright/test'

import { about, directRoutes, expectRoute, fire, home, nonCanonicalRoutes } from '../helpers/routeChecks'

for (const route of directRoutes) {
  test(`loads ${route[0]} directly`, async ({ page }) => {
    await page.goto(route[0])
    await expectRoute(page, route)
  })
}

for (const [path, route] of nonCanonicalRoutes) {
  test(`normalises ${path}`, async ({ page }) => {
    await page.goto(path)
    await expectRoute(page, route)
  })
}

for (const width of [1280, 768]) {
  test.describe(`navigation at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } })

    test('follows browser history and preserves navigation focus', async ({ page }) => {
      await page.goto('/')
      await page.getByRole('button', { name: 'Open FIRE Planner' }).click()
      await expectRoute(page, fire)
      await expect(page.locator('#main-content')).toBeFocused()

      const menu = page.getByText('Menu', { exact: true })
      if (await menu.isVisible()) await menu.press('Enter')
      await page.getByRole('button', { name: 'About', exact: true }).press('Enter')
      await expectRoute(page, about)
      await expect(page.locator('#main-content')).toBeFocused()
      await expect(page.locator('.product-menu')).toHaveJSProperty('open', false)

      await page.goBack()
      await expectRoute(page, fire)
      await page.goBack()
      await expectRoute(page, home)
      await page.goForward()
      await expectRoute(page, fire)
    })
  })
}

test('replaces the unknown path in browser history', async ({ page }) => {
  await page.goto('/about')
  await expectRoute(page, about)
  await page.goto('/unknown')
  await expectRoute(page, home)
  await page.getByRole('button', { name: 'Open FIRE Planner' }).click()

  await page.goBack()
  await expectRoute(page, home)
  await page.goBack()
  await expectRoute(page, about)
})

test('pushes the Home route and focuses the methodology section', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open FIRE Planner' }).click()
  await page.getByRole('button', { name: 'How the calculation works', exact: true }).click()
  await expectRoute(page, home)
  await expect(page.locator('#fire-methodology')).toBeFocused()
  await page.goBack()
  await expectRoute(page, fire)
})
