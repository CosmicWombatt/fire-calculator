import { expect, test } from '@playwright/test'

for (const width of [1440, 390]) {
  for (const path of ['/fire', '/debt-recycling']) {
    test(`opens and focuses the example figures in ${path} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
      await page.goto(path)
      const link = page.getByRole('link', { name: 'About the example figures', exact: true })
      const fire = path === '/fire'
      const section = fire
        ? page.getByRole('region', { name: 'Returns & horizon', exact: true })
        : page.locator('details').filter({ has: page.locator('summary', { hasText: /^Investment assumptions$/ }) })
      const summary = section.locator('summary', { hasText: /^About the example figures$/ })
      const copy = section.getByText('Every example figure can be changed.', { exact: true })

      if (fire) await expect(section).toHaveCount(0)
      else await expect(section).toHaveJSProperty('open', false)
      await link.click()
      await expect(section).toBeVisible()
      await expect(summary).toBeFocused()
      await expect(summary).toBeInViewport()
      await expect(summary.locator('..')).toHaveJSProperty('open', true)
      await expect(copy).toBeVisible()
      await expect(section.getByText(/current to 25 November 2026\./)).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)

      await page.keyboard.press('Enter')
      await expect(copy).toBeHidden()
      await expect(summary).toBeFocused()
      await link.focus()
      await page.keyboard.press('Enter')
      await expect(summary).toBeFocused()
      await expect(summary).toHaveCSS('outline-width', '2px')
      await expect(copy).toBeVisible()

      await section.getByLabel('Inflation', { exact: true }).fill('3')
      await expect(link).toHaveCount(0)
      await expect(copy).toBeVisible()

      await expect(page.locator('.calculation-status')).toHaveAttribute('data-phase', 'current')
      const limitsSummary = page.locator('summary', { hasText: fire ? /^Important assumptions$/ : /^Details/ })
      await limitsSummary.click()
      const fixedHeading = page.getByText("These assumptions are fixed and can't be changed in the calculator:", { exact: true })
      await expect(fixedHeading).toBeVisible()
      await expect(fixedHeading.locator('../following-sibling::ul[1]/li')).toHaveCount(fire ? 4 : 8)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    })
  }
}
