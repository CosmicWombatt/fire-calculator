import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { openDebtRecycling, openFirePlanner, waitForCurrent } from './a11yHelpers'
import { debtRecyclingLimits, fireLimits, relianceStatement } from '../helpers/estimateCopy'

test.use({ viewport: { width: 794, height: 1123 } })

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-03-20T12:00:00'))
})

const sharedChrome = ['.product-header', '.calculator-header', '.app-footer', '.site-footer', '.calculation-status', '.chart-inspector']

async function checkPrintLayout(page: Page, chrome: string[], yearlyRegions: Locator, closedDisclosure: Locator) {
  await expect(closedDisclosure).toHaveJSProperty('open', false)
  const regionCount = await yearlyRegions.filter({ visible: true }).count()
  expect(regionCount).toBeGreaterThan(0)
  for (const selector of chrome) {
    await expect(page.locator(selector).first()).toBeVisible()
  }

  await page.emulateMedia({ media: 'print' })

  for (const selector of chrome) {
    await expect(page.locator(`${selector}:visible`)).toHaveCount(0)
  }
  await expect(yearlyRegions.filter({ visible: true })).toHaveCount(regionCount)
  for (const region of await yearlyRegions.all()) {
    await expect(region).toHaveCSS('overflow-x', 'visible')
    await expect(region.locator('thead')).toHaveCSS('display', 'table-header-group')
    await expect(region.locator('th[scope="row"]').first()).toHaveCSS('white-space', 'normal')
    const { scrollWidth, clientWidth } = await region.evaluate((element) => ({
      scrollWidth: element.scrollWidth, clientWidth: element.clientWidth,
    }))
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth)
  }
  const { scrollWidth, clientWidth } = await page.locator('html').evaluate((element) => ({
    scrollWidth: element.scrollWidth, clientWidth: element.clientWidth,
  }))
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth)
  await expect(closedDisclosure).toHaveJSProperty('open', false)
}

async function checkPrintedEstimates(page: Page, limits: string, changedRules: string) {
  const block = page.getByRole('region', { name: 'About these estimates', exact: true })
  await expect(block.getByText(relianceStatement('25 November 2026'), { exact: true })).toBeVisible()
  await expect(block.getByText('Main limits:', { exact: true })).toBeVisible()
  await expect(block.getByText(limits)).toBeVisible()
  await expect(block.getByRole('link', { name: 'All assumptions and limits' })).toBeVisible()
  await expect(block.getByText('Government rules may be out of date', { exact: true })).toBeVisible()
  await expect(block.getByText(`The government rules were last checked on 25 November 2026. ${changedRules} may have changed since then, so these results may not match the rules now in force.`, { exact: true })).toBeVisible()
}

async function attachPrintPdf(page: Page, testInfo: TestInfo, name: string) {
  const pdf = await page.pdf({ format: 'A4', printBackground: false })
  expect(pdf.subarray(0, 4).toString()).toBe('%PDF')
  expect(pdf.length).toBeGreaterThan(10_000)
  await testInfo.attach(`${name}.pdf`, { body: pdf, contentType: 'application/pdf' })
}

test('prints FIRE Planner results and the yearly projection', async ({ page }, testInfo) => {
  await openFirePlanner(page)
  await waitForCurrent(page)
  await page.locator('.projection-by-year > summary').click()

  await checkPrintLayout(
    page,
    [...sharedChrome, '.section-nav', '.input-panel', '.example-scenario'],
    page.locator('.projection-by-year__region'),
    page.locator('summary').filter({ hasText: /^How this total adds up$/ }).locator('..'),
  )
  await expect(page.getByRole('heading', { name: 'Financial independence', exact: true })).toBeVisible()
  await checkPrintedEstimates(page, fireLimits, 'Tax, super or Age Pension rules')
  await attachPrintPdf(page, testInfo, 'fire-planner')
})

test('prints Debt Recycling results, inputs and yearly tables', async ({ page }, testInfo) => {
  await openDebtRecycling(page)
  await waitForCurrent(page)
  await page.locator('.dr-details > summary').click()
  await page.locator('.dr-yearly-breakdown > summary').click()
  await page.locator('.dr-split-comparison > summary').click()

  await checkPrintLayout(
    page,
    sharedChrome,
    page.locator('.dr-yearly-breakdown__region'),
    page.locator('summary').filter({ hasText: /^Government values used$/ }).locator('..'),
  )
  await expect(page.getByRole('heading', { name: 'Results', exact: true })).toBeVisible()
  await expect(page.locator('.dr-inputs')).toBeVisible()
  await expect(page.locator('.dr-split-table-wrap')).toHaveCSS('overflow-x', 'visible')
  await expect(page.locator('.dr-split-table-wrap table')).toHaveCSS('min-width', '0px')
  await checkPrintedEstimates(page, debtRecyclingLimits, 'Tax or Medicare rules')
  await attachPrintPdf(page, testInfo, 'debt-recycling')
})
