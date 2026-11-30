import { expect, test } from '@playwright/test'
import {
  assertNoOverflow,
  openDebtRecycling,
  openFirePlanner,
  waitForCurrent,
  waitForRecalculation,
} from './a11yHelpers'

const activePoliteRegions = '[aria-live="polite"], [role="status"]:not([aria-live="off"]), output:not([aria-live="off"])'

for (const [width, height] of [[1440, 900], [768, 1024]] as const) {
  for (const { calculator, open, sliderName } of [
    { calculator: 'FIRE Planner', open: openFirePlanner, sliderName: 'Inspect month' },
    { calculator: 'Debt Recycling', open: openDebtRecycling, sliderName: 'Inspect year' },
  ]) {
    test(`${calculator} chart readout follows slider focus and date at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await open(page)
      await waitForCurrent(page)
      const chart = page.locator('.result-chart').first()
      const slider = chart.getByRole('slider', { name: sliderName, exact: true })
      const readout = chart.locator('output')
      const date = readout.locator('strong')

      await expect(slider).toBeVisible()
      await expect.soft(readout).toHaveAttribute('aria-live', 'off')
      await slider.focus()
      await expect(readout).toHaveAttribute('aria-live', 'polite')
      // FIRE initially selects the last month. Start at the first point so Right can advance.
      await page.keyboard.press('Home')
      await expect(slider).toHaveValue('0')
      const initialDate = await date.innerText()
      await expect.soft(slider).toHaveAttribute('aria-valuetext', initialDate)
      await page.keyboard.press('ArrowRight')
      await expect(date).not.toHaveText(initialDate)
      await expect.soft(slider).toHaveAttribute('aria-valuetext', await date.innerText())

      await page.keyboard.press('Tab')
      await expect(slider).not.toBeFocused()
      await expect(readout).toHaveAttribute('aria-live', 'off')
    })
  }
}

test('FIRE Planner has one active polite region after recalculation', async ({ page }) => {
  await openFirePlanner(page)
  await waitForCurrent(page)
  await page.getByRole('button', { name: 'Investments', exact: true }).click()
  await page.getByRole('textbox', { name: 'Investments outside super', exact: true }).fill('410000')
  await waitForRecalculation(page)
  await expect(page.locator('.result-chart output')).toHaveCount(2)
  await expect(page.locator(activePoliteRegions)).toHaveCount(1)
})

test('Debt Recycling has one active polite region after recalculation', async ({ page }) => {
  await openDebtRecycling(page)
  await waitForCurrent(page)
  await page.getByLabel('Monthly excess cash', { exact: true }).fill('2100')
  await waitForRecalculation(page)
  await expect(page.locator('.result-chart output')).toHaveCount(1)
  await expect(page.locator(activePoliteRegions)).toHaveCount(1)
})

test('the narrow loan-split comparison scrolls by keyboard inside its named region', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openDebtRecycling(page)
  await waitForCurrent(page)
  await page.locator('.dr-details > summary').press('Enter')
  await page.locator('.dr-split-comparison > summary').press('Enter')

  const region = page.locator('.dr-split-table-wrap')
  await page.keyboard.press('Tab')
  await expect(region).toBeFocused()
  await expect(region).toHaveAccessibleName('Compare loan split strategies')
  await expect(region.getByRole('table')).toHaveAccessibleName('Compare loan split strategies')
  await expect(region).toHaveJSProperty('scrollLeft', 0)
  for (let press = 0; press < 3; press += 1) await page.keyboard.press('ArrowRight')
  await expect.poll(() => region.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0)
  await assertNoOverflow(page, 'Debt Recycling loan-split comparison at 390px')
})

test('FIRE Planner gives both retirement graphs their titles as accessible names', async ({ page }) => {
  await openFirePlanner(page)
  await waitForCurrent(page)
  const images = page.locator('.result-chart svg[role="img"]')
  await expect(images).toHaveCount(2)
  await expect.soft(images.nth(0)).toHaveAccessibleName('Retirement assets')
  await expect.soft(images.nth(1)).toHaveAccessibleName('Retirement funding')
})
