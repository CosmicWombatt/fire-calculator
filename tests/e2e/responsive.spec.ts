import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  assertNoOverflow,
  CHECKED_VIEWPORTS,
  openAllDisclosures,
  openDebtRecycling,
  openFirePlanner,
  saveScreenshot,
  waitForCurrent,
  waitForRecalculation,
} from './a11yHelpers'

async function assertProductNavigation(page: Page, narrow: boolean): Promise<void> {
  const desktop = page.locator('.product-nav--desktop')
  const menu = page.locator('.product-menu')
  if (narrow) {
    await expect(menu).toBeVisible()
    await expect(menu).toHaveJSProperty('open', false)
    await expect(desktop).toBeHidden()
  } else {
    await expect(desktop).toBeVisible()
    await expect(menu).toBeHidden()
  }
}

async function assertScrollable(region: Locator): Promise<void> {
  await expect(region).toBeVisible()
  const { scrollWidth, clientWidth } = await region.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  }))
  expect(scrollWidth, `${region} scrollWidth`).toBeGreaterThan(clientWidth)
}

for (const [width, height] of CHECKED_VIEWPORTS) {
  test(`checks every page at ${width}×${height}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height })
    const narrow = width <= 800

    for (const { path, name, heading } of [
      { path: '/', name: 'home', heading: 'Financial planning calculators' },
      { path: '/about', name: 'about', heading: 'About these calculators' },
    ]) {
      await test.step(name, async () => {
        await page.goto(path)
        await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible()
        await openAllDisclosures(page)
        await assertProductNavigation(page, narrow)
        await assertNoOverflow(page, `${name} at ${width}px`)
        await saveScreenshot(page, testInfo, `${name}-${width}`)
      })
    }

    await test.step('FIRE Planner', async () => {
      await openFirePlanner(page)
      await waitForCurrent(page)
      await assertProductNavigation(page, narrow)
      const navigation = page.getByRole('navigation', { name: 'Calculator sections' })
      await navigation.getByRole('button', { name: 'Your plan', exact: true }).click()
      await page.getByRole('group', { name: 'Extra super contributions', exact: true })
        .getByRole('radio', { name: 'On', exact: true }).check()
      await page.getByRole('group', { name: 'Work longer after reaching financial independence', exact: true })
        .getByRole('radio', { name: 'On', exact: true }).check()
      await page.getByRole('radiogroup', { name: 'Debt recycling', exact: true })
        .getByRole('radio', { name: 'On', exact: true }).check()
      await waitForRecalculation(page)

      const sections = navigation.getByRole('button')
      await expect(sections).toHaveCount(7)
      for (const section of await sections.all()) {
        const name = await section.innerText()
        await test.step(name, async () => {
          await section.click()
          await expect(section).toHaveAttribute('aria-current', 'step')
          await openAllDisclosures(page)
          await assertNoOverflow(page, `FIRE Planner, ${name} at ${width}px`)
        })
      }

      const panels = await page.locator('.workspace').evaluate((workspace) => {
        const input = workspace.querySelector('.input-panel')!.getBoundingClientRect()
        const results = workspace.querySelector('.results-panel')!.getBoundingClientRect()
        return {
          columns: getComputedStyle(workspace).gridTemplateColumns,
          inputRight: input.right,
          inputBottom: input.bottom,
          resultsLeft: results.left,
          resultsTop: results.top,
        }
      })
      if (width > 1100) {
        expect(panels.columns.split(' ')).toHaveLength(3)
        expect(panels.resultsLeft).toBeGreaterThanOrEqual(panels.inputRight - 1)
      } else {
        expect(panels.resultsTop).toBeGreaterThanOrEqual(panels.inputBottom - 1)
      }
      if (narrow) {
        await assertScrollable(navigation)
        await expect(navigation.locator('.section-nav__overflow')).toBeVisible()
        const scenarios = page.locator('.sequence-risk__scenario > summary')
        expect(await scenarios.count()).toBeGreaterThan(0)
        for (const scenario of await scenarios.all()) {
          await expect(scenario).toHaveCSS('display', 'list-item')
          await expect(scenario.locator('strong')).toHaveCSS('display', 'block')
          await expect(scenario.locator('strong')).toHaveCSS('float', 'none')
        }
      }

      await expect(page.locator('.projection-by-year')).toHaveJSProperty('open', true)
      const projection = page.locator('.projection-by-year__region')
      await expect(projection).toBeVisible()
      if (width === 390) await assertScrollable(projection)
      await saveScreenshot(page, testInfo, `fire-${width}`)
    })

    await test.step('Debt Recycling', async () => {
      await openDebtRecycling(page)
      await waitForCurrent(page)
      await openAllDisclosures(page)
      await assertProductNavigation(page, narrow)
      for (const name of ['Details', 'Compare loan split strategies', 'Year by year', 'Government values used']) {
        const disclosure = page.locator('details').filter({
          has: page.locator(':scope > summary').getByText(name, { exact: true }),
        })
        await expect(disclosure).toHaveJSProperty('open', true)
      }
      await expect(page.locator('.dr-workspace')).toHaveCSS('display', width > 1100 ? 'grid' : 'block')
      if (width === 390) {
        const yearlyRegions = page.locator('.dr-yearly-breakdown__region')
        await expect(yearlyRegions).toHaveCount(3)
        for (const region of await yearlyRegions.all()) await assertScrollable(region)
      }
      await assertNoOverflow(page, `Debt Recycling at ${width}px`)
      await saveScreenshot(page, testInfo, `dr-${width}`)
    })
  })
}
