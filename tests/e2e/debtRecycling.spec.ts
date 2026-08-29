import { expect, test } from '@playwright/test'
import { debtRecyclingInputFromDraft, defaultDebtRecyclingDraft, type DebtRecyclingDraft } from '../../src/features/debt-recycling/debtRecyclingDraft'
import { localTodayISODate } from '../../src/features/calculator/sessionDate'
import { calculateDebtRecyclingScenarioMatrix, ownershipId, trancheStrategyId } from '../../src/model/debtRecyclingScenarioMatrix'

const currency = new Intl.NumberFormat('en-AU', {
  style: 'currency', currency: 'AUD', maximumFractionDigits: 0,
})

function matrixFor(draft: DebtRecyclingDraft) {
  const submission = debtRecyclingInputFromDraft(draft, localTodayISODate())
  if (!submission.valid) throw new Error('invalid deterministic Debt Recycling fixture')
  return calculateDebtRecyclingScenarioMatrix(submission.input)
}

function selectedDrWealth(draft: DebtRecyclingDraft): string {
  return currency.format(matrixFor(draft).selected.debtRecycle.afterTaxStrategyWealthReal)
}

function signedCurrency(value: number): string {
  return `${value >= 0 ? '+' : '−'}${currency.format(Math.abs(value))}`
}

async function waitForCurrent(page: import('@playwright/test').Page): Promise<void> {
  await expect(page.getByText('Results up to date', { exact: true })).toBeVisible({ timeout: 15_000 })
}

test.beforeEach(async ({ page }) => {
  await page.goto('/debt-recycling')
  await expect(page.getByRole('heading', { name: 'Debt Recycling', exact: true })).toBeVisible()
})

test('supports the standalone route, scenario controls and local-only recalculation', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))

  await expect(page).toHaveURL(/\/debt-recycling$/)
  await expect(page.getByRole('heading', { name: 'Projected after-tax wealth' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Offset', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Invest directly', exact: true }).first()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Debt recycle', exact: true }).first()).toBeVisible()

  await page.getByLabel('Partner', { exact: true }).nth(1).check()
  await page.getByLabel('$25k fixed', { exact: true }).check()
  await expect(page.locator('.calculation-status')).toHaveAttribute('data-phase', /debouncing|calculating/)
  await expect(page.getByText('Results up to date', { exact: true })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('heading', { name: 'Compare debt-recycling approaches' })).toBeVisible()
  await expect(page.getByText('Ownership sensitivity', { exact: true })).toBeVisible()
  await expect(page.getByText('Annual Sell/Rebuy', { exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: 'Calculate selected DR breakeven' }).click()
  await expect(page.locator('.dr-breakeven-result')).toBeVisible()
  await expect(page.locator('.dr-tax-note')).toContainText('does not determine whether interest on your actual loan is tax deductible')
  await expect(page.locator('.dr-methodology')).toContainText('not forecasts')
  await expect(page.locator('.dr-methodology')).toContainText('eventually sold after employment income has ceased')
  await expect(page.locator('.dr-methodology')).toContainText('does not reduce investment returns before a sale')
  await expect(page.locator('.dr-methodology')).toContainText('uses the taxable income entered for that owner')

  expect(new URL(page.url()).search).toBe('')
  expect(requests.filter((url) => !url.startsWith('http://127.0.0.1:5173'))).toEqual([])
})

test('renders and reselects the three current-strategy wealth series', async ({ page }) => {
  const chart = page.locator('.dr-wealth-chart')
  await expect(chart.getByRole('heading', { name: 'Projected wealth over time' })).toBeVisible()
  await expect(chart.locator('.dr-wealth-chart__legend li')).toHaveText([
    'Offset', 'Invest directly', 'Debt recycle',
  ])
  await expect(chart.locator('.dr-wealth-chart__line')).toHaveCount(3)
  await expect(chart.getByRole('slider', { name: 'Inspect year' })).toBeVisible()
  await expect(chart).toContainText('Debt recycle: $50k fixed · DR owner You · Direct owner Joint 50/50')
  await expect(chart).not.toContainText('$25k fixed')
  await expect(chart).not.toContainText('$100k fixed')
  await expect(chart).not.toContainText('$200k fixed')
  await expect(chart).not.toContainText('Ladder')
  await expect(chart.locator('.dr-wealth-chart__values')).toContainText(selectedDrWealth(defaultDebtRecyclingDraft))

  const originalPath = await chart.locator('.dr-wealth-chart__line--3').getAttribute('d')
  const ladderDraft = { ...defaultDebtRecyclingDraft, trancheStrategy: 'ladder' as const }
  await page.getByLabel('Ladder', { exact: true }).check()
  await waitForCurrent(page)
  await expect(chart).toContainText('Debt recycle: Ladder · DR owner You · Direct owner Joint 50/50')
  await expect(chart.locator('.dr-wealth-chart__values')).toContainText(selectedDrWealth(ladderDraft))
  await expect.poll(() => chart.locator('.dr-wealth-chart__line--3').getAttribute('d')).not.toBe(originalPath)

  const ownerPath = await chart.locator('.dr-wealth-chart__line--3').getAttribute('d')
  const partnerDrDraft = { ...ladderDraft, debtRecyclingOwnership: 'partner' as const }
  await page.getByLabel('Partner', { exact: true }).nth(1).check()
  await waitForCurrent(page)
  await expect(chart).toContainText('Debt recycle: Ladder · DR owner Partner · Direct owner Joint 50/50')
  await expect(chart.locator('.dr-wealth-chart__values')).toContainText(selectedDrWealth(partnerDrDraft))
  await expect.poll(() => chart.locator('.dr-wealth-chart__line--3').getAttribute('d')).not.toBe(ownerPath)

  const partnerDirectDraft = { ...partnerDrDraft, directOwnership: 'partner' as const }
  await page.getByLabel('Partner', { exact: true }).nth(0).check()
  await waitForCurrent(page)
  await expect(chart).toContainText('Debt recycle: Ladder · DR owner Partner · Direct owner Partner')
  const expected = matrixFor(partnerDirectDraft)
  await expect(chart.locator('.dr-wealth-chart__values')).toContainText(currency.format(expected.selected.directInvest.afterTaxStrategyWealthReal))
  await expect(chart.locator('.dr-wealth-chart__values')).toContainText(currency.format(expected.selected.debtRecycle.afterTaxStrategyWealthReal))
  await expect(chart.locator('.dr-wealth-chart__line')).toHaveCount(3)
})

test('wires independent ownership and approach controls to the selected DR case', async ({ page }) => {
  const outcome = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Debt recycle', exact: true }) })
  await expect(outcome.locator('strong')).toHaveText(selectedDrWealth(defaultDebtRecyclingDraft))

  const partnerDraft = { ...defaultDebtRecyclingDraft, debtRecyclingOwnership: 'partner' as const }
  await page.getByLabel('Partner', { exact: true }).nth(1).check()
  await waitForCurrent(page)
  await expect(outcome.locator('strong')).toHaveText(selectedDrWealth(partnerDraft))

  const trancheDraft = { ...partnerDraft, trancheStrategy: '25000' as const }
  await page.getByLabel('$25k fixed', { exact: true }).check()
  await waitForCurrent(page)
  await expect(outcome.locator('strong')).toHaveText(selectedDrWealth(trancheDraft))

  const directDraft = { ...trancheDraft, directOwnership: 'partner' as const }
  await page.getByLabel('Partner', { exact: true }).nth(0).check()
  await waitForCurrent(page)
  await expect(outcome.locator('strong')).toHaveText(selectedDrWealth(directDraft))
  await expect(outcome).toContainText('DR ownership: Partner')
  await expect(outcome).toContainText('Direct ownership: Partner')
})

test('shows each strategy against its correct matched Offset and real detail values', async ({ page }) => {
  const matrix = matrixFor(defaultDebtRecyclingDraft)
  const input = debtRecyclingInputFromDraft(defaultDebtRecyclingDraft, localTodayISODate())
  if (!input.valid) throw new Error('invalid deterministic Debt Recycling fixture')
  const direct = matrix.directInvest.cases.find((scenario) =>
    ownershipId(scenario.directOwnership) === ownershipId(input.input.ownership))!
  const debt = matrix.debtRecycle.cases.find((scenario) =>
    ownershipId(scenario.directOwnership) === ownershipId(input.input.ownership) &&
    ownershipId(scenario.debtRecyclingOwnership) === ownershipId(input.input.debtRecyclingOwnership) &&
    trancheStrategyId(scenario.trancheStrategy) === trancheStrategyId(input.input.recyclingTrancheStrategy))!
  const offsets = new Map(matrix.offset.cases.map((scenario) => [scenario.id, scenario]))
  const directOffset = offsets.get(direct.matchedOffsetCaseId)!.result.afterTaxStrategyWealthReal
  const debtOffset = offsets.get(debt.matchedOffsetCaseId)!.result.afterTaxStrategyWealthReal
  expect(directOffset).toBe(debtOffset)

  const directCard = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Invest directly', exact: true }) })
  const debtCard = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Debt recycle', exact: true }) })
  await expect(directCard.locator('strong')).toHaveText(currency.format(direct.result.afterTaxStrategyWealthReal))
  await expect(debtCard.locator('strong')).toHaveText(currency.format(debt.result.afterTaxStrategyWealthReal))
  await expect(directCard).toContainText(signedCurrency(direct.result.afterTaxStrategyWealthReal - directOffset))
  await expect(debtCard).toContainText(signedCurrency(debt.result.afterTaxStrategyWealthReal - debtOffset))
  await page.getByText('Details', { exact: true }).click()
  const detail = page.locator('.dr-detail').filter({ hasText: 'Investment value' })
  await expect(detail).toContainText(currency.format(matrix.selected.debtRecycle.investmentMarketValueReal))
  expect(matrix.selected.debtRecycle.investmentMarketValueReal).not.toBe(matrix.selected.debtRecycle.investmentMarketValueNominal)
  await expect(detail).not.toContainText(currency.format(matrix.selected.debtRecycle.investmentMarketValueNominal))
})

test('presents tied highest DR configurations as a tie', async ({ page }) => {
  await page.getByLabel('Interest rate').fill('0')
  await page.getByText('Investment assumptions', { exact: true }).click()
  await page.getByLabel('Expected investment return').fill('0')
  await page.getByLabel('Inflation').fill('0')
  await waitForCurrent(page)
  await expect(page.locator('.dr-highlight')).toContainText('configurations tied')
})

test('migrates obsolete saved realisation state and explains repeated Ladder cycles', async ({ page }) => {
  const legacy = { ...defaultDebtRecyclingDraft, currentLoanBalance: '777000', realisationStrategy: 'annual_sell_rebuy' }
  await page.evaluate((draft) => localStorage.setItem('fire-calculator:debt-recycling-scenario', JSON.stringify({ version: 1, draft })), legacy)
  await page.reload()

  await expect(page.getByLabel('Current home loan balance')).toHaveValue('777000')
  await expect(page.getByText('Annual Sell/Rebuy', { exact: true })).toHaveCount(0)
  await page.getByLabel('Ladder', { exact: true }).check()
  await expect(page.getByText('How Ladder works', { exact: true })).toBeVisible()
  await expect(page.locator('.dr-choice-group').filter({ hasText: 'Debt-recycling approach' })).toContainText('Available cash can fund several consecutive splits immediately')
})

test('shows inline validation while retaining the previous valid result', async ({ page }) => {
  const loan = page.getByLabel('Current home loan balance')
  await expect(page.getByText('Results up to date', { exact: true })).toBeVisible()
  await loan.fill('')
  await expect(page.getByText('Home loan balance must be greater than zero.')).toBeVisible()
  await expect(page.getByText('Check inputs', { exact: true })).toBeVisible()
  await expect(page.getByText('Showing the previous valid result while inputs update.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Projected after-tax wealth' })).toBeVisible()
})

test('uses comprehensible desktop, tablet and mobile layouts without overflow', async ({ page }) => {
  for (const [width, height, expectedDisplay] of [[1440, 1000, 'grid'], [900, 900, 'block'], [390, 844, 'block']] as const) {
    await page.setViewportSize({ width, height })
    await page.reload()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    await expect(page.locator('.dr-inputs')).toBeVisible()
    await expect(page.locator('.dr-results')).toBeVisible()
    await expect(page.getByLabel('$50k fixed', { exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Projected after-tax wealth' })).toBeVisible()
    await expect(page.locator('.dr-wealth-chart')).toBeVisible()
    expect(await page.locator('.dr-workspace').evaluate((element) => getComputedStyle(element).display)).toBe(expectedDisplay)
  }
})
