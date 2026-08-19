import { expect, test, type Page } from '@playwright/test'

async function waitForRecalculation(page: Page): Promise<void> {
  await expect(page.locator('.calculation-status')).toHaveAttribute('data-phase', /debouncing|calculating/)
  await expect(page.getByText('Model current', { exact: true })).toBeVisible({ timeout: 15_000 })
}

test('renders the approved result order and inspectable chart decompositions', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Model current', { exact: true })).toBeVisible()
  expect(await page.locator('.results-panel h2, .important-assumptions > summary > span, .results-panel h3').allTextContents()).toEqual([
    'Financial independence',
    'Important assumptions and limitations',
    'Required at FIRE',
    'Super position',
    'Retirement assets',
    'Retirement funding',
    'Super',
    'Later retirement',
    'Mortgage at FIRE',
  ])

  const assets = page.locator('.result-chart').filter({ hasText: 'Retirement assets' })
  await assets.getByLabel('Inspect month').fill('0')
  await expect(assets.locator('.chart-tooltip')).toContainText('Accessible retirement assets')

  const funding = page.locator('.result-chart').filter({ hasText: 'Retirement funding' })
  await funding.getByLabel('Inspect month').fill('0')
  const fundingTooltip = funding.locator('.chart-tooltip')
  await expect(fundingTooltip).toContainText('Household spending')
  await expect(fundingTooltip).toContainText('Living expenses')
  await expect(fundingTooltip).toContainText('Mortgage')
  await expect(fundingTooltip).toContainText('Portfolio withdrawals')
})

test('never calculates or presents a restored invalid draft as current', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Mortgage/ }).click()
  await page.locator('summary', { hasText: 'Advanced mortgage assumptions' }).click()
  await page.getByLabel('Current principal').fill('500000')
  await page.getByLabel('Current offset balance').fill('1')
  await page.getByLabel('Emergency fund').fill('75000')
  await page.waitForTimeout(500)
  await page.reload()
  await expect(page.getByText('Check inputs', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /Mortgage/ }).click()
  await page.locator('summary', { hasText: 'Advanced mortgage assumptions' }).click()
  await expect(page.getByLabel('Current offset balance')).toHaveValue('1')
  await expect(page.getByLabel('Emergency fund')).toHaveValue('75000')
  await expect(page.getByText('Model current', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Results unavailable' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Financial independence' })).toHaveCount(0)
})

test('latest rapid edit controls the consequential result', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Investments/ }).click()
  const investments = page.getByLabel('Non-super investment balance')
  const fireDate = page.locator('.fire-result__date')

  await investments.fill('120000')
  await waitForRecalculation(page)
  const expectedFinalDate = await fireDate.textContent()
  await investments.fill('100000')
  await waitForRecalculation(page)
  await expect(fireDate).not.toHaveText(expectedFinalDate!)

  await investments.fill('105000')
  await investments.fill('110000')
  await investments.fill('120000')
  await waitForRecalculation(page)
  await expect(fireDate).toHaveText(expectedFinalDate!)
})

test('mortgage strategy changes displayed financial results', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Mortgage/ }).click()
  await page.locator('summary', { hasText: 'Advanced mortgage assumptions' }).click()
  await page.getByLabel('Current principal').fill('500000')
  await page.getByLabel('Current offset balance').fill('100000')
  await page.getByLabel('Emergency fund').fill('25000')
  await waitForRecalculation(page)

  const total = page.locator('.capital-breakdown__total dd')
  const mortgageResult = page.locator('.secondary-detail').filter({ hasText: 'Mortgage at FIRE' })
  await expect(mortgageResult).toContainText('Continue repayments')
  const continueTotal = await total.textContent()
  const continueBalance = await mortgageResult.getByText(/\$[\d,]+/).first().textContent()

  await page.getByLabel('Pay off at retirement', { exact: true }).check()
  await waitForRecalculation(page)
  await expect(mortgageResult).toContainText('Pay off at retirement')
  await expect(mortgageResult).toContainText('Offset available for payoff')
  await expect(mortgageResult).toContainText('Remaining payoff from accessible assets')
  await expect(total).not.toHaveText(continueTotal!)
  await expect(mortgageResult.getByText(/\$[\d,]+/).first()).not.toHaveText(continueBalance!)
})

test('discloses active warnings and government-rule provenance without a compliance claim', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /People/ }).click()
  await page.getByLabel('Current super balance').first().fill('3200000')
  await waitForRecalculation(page)

  const assumptions = page.locator('.important-assumptions')
  await expect(assumptions.locator('summary').first()).toContainText('active')
  await assumptions.locator('summary').first().click()
  await expect(assumptions).toContainText('DIV296 NOT MODELLED')
  await assumptions.locator('.rule-provenance > summary').click()
  await expect(assumptions).toContainText('Government-rule projection details')
  await expect(assumptions).toContainText(/Projected|Explicit rule/)
  await expect(page.locator('body')).not.toContainText(/ASIC (approved|approval|compliant|compliance)/i)
})

test('has no responsive overflow and keeps key results printable', async ({ page }) => {
  for (const [width, height] of [[1440, 900], [1280, 800], [1024, 800], [768, 900]] as const) {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await expect(page.getByText('Model current', { exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  }

  await page.emulateMedia({ media: 'print' })
  await expect(page.getByRole('heading', { name: 'Financial independence' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Required at FIRE' })).toBeVisible()
  await expect(page.getByText('Total required at FIRE', { exact: true })).toBeVisible()
  await expect(page.getByText('Important assumptions and limitations')).toBeVisible()
  await expect(page.locator('.results-panel')).not.toBeEmpty()
})
