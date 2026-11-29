import { expect, test } from '@playwright/test'

const checksHeading = 'How the calculators have been checked'

for (const width of [1280, 768]) {
  for (const calculator of ['FIRE Planner', 'Debt Recycling']) {
    test(`${calculator} results open the focused About checks at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/')
      await page.getByRole('button', { name: `Open ${calculator}`, exact: true }).click()
      await expect(page.getByText('Results up to date', { exact: true })).toBeVisible({ timeout: 15_000 })

      const checksLink = page.getByRole('button', { name: checksHeading, exact: true })
      if (calculator === 'Debt Recycling') {
        await expect(checksLink).toBeHidden()
        await page.locator('.dr-details > summary').press('Enter')
        const details = page.locator('.dr-details__content')
        await expect(details.getByRole('region', { name: 'Export', exact: true })).toBeVisible()
        await expect(details.locator('.dr-export + button:last-child')).toHaveText(checksHeading)
      } else {
        await expect(page.locator('.results-foot').getByRole('button')).toHaveText([
          'How this is calculated',
          checksHeading,
        ])
      }

      await checksLink.press('Enter')
      await expect(page).toHaveURL(/\/about$/)
      const checks = page.getByRole('region', { name: checksHeading, exact: true })
      await expect(checks).toBeFocused()
      await expect(checks.getByRole('heading', { name: checksHeading, exact: true })).toBeInViewport()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    })
  }
}
