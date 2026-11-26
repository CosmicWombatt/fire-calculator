import { expect, test } from '@playwright/test'
import {
  debtRecyclingInputFromDraft,
  defaultDebtRecyclingDraft,
  deriveDebtRecyclingAmortisationTermMonths,
  type DebtRecyclingDraft,
  updateDebtRecyclingMortgageDraft,
} from '../../src/features/debt-recycling/debtRecyclingDraft'
import { localTodayISODate } from '../../src/features/calculator/sessionDate'
import { formatDetailMoney, formatHeadlineMoney } from '../../src/features/displayMoney'
import { calculateDebtRecyclingScenarioMatrix } from '../../src/model/debtRecyclingScenarioMatrix'

const comparisonMonth = new Intl.DateTimeFormat('en-AU', {
  month: 'long', year: 'numeric', timeZone: 'UTC',
})

function formatComparisonMonth(date: string): string {
  const [year, month] = date.split('-').map(Number)
  return comparisonMonth.format(new Date(Date.UTC(year!, month! - 1, 1)))
}

function matrixFor(draft: DebtRecyclingDraft) {
  const submission = debtRecyclingInputFromDraft(draft, localTodayISODate())
  if (!submission.valid) throw new Error('invalid deterministic Debt Recycling fixture')
  return calculateDebtRecyclingScenarioMatrix(submission.input)
}

function selectedDrChartWealth(draft: DebtRecyclingDraft): string {
  return formatDetailMoney(matrixFor(draft).selected.debtRecycle.afterTaxStrategyWealthReal)
}

async function waitForCurrent(page: import('@playwright/test').Page): Promise<void> {
  await expect(page.getByText('Results up to date', { exact: true })).toBeVisible({ timeout: 15_000 })
}

test.beforeEach(async ({ page }) => {
  await page.goto('/debt-recycling')
  await expect(page.getByRole('heading', { name: 'Debt Recycling', exact: true })).toBeVisible()
})

test('renders the agreed primary hierarchy and revised input copy', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Results', exact: true })).toBeVisible()
  await expect(page.getByText('Example figures', { exact: true }).first()).toBeVisible()
  await expect(page.getByLabel('Annual mortgage interest rate')).toBeVisible()
  await expect(page.getByLabel('Required monthly mortgage repayment')).toBeVisible()
  await expect(page.getByLabel('Your annual taxable income')).toBeVisible()
  await expect(page.getByText('Excludes income from the investments modelled here.', { exact: true }).first()).toBeVisible()

  const directChildren = await page.locator('.dr-results > *').evaluateAll((elements) => elements.map((element) => element.className))
  expect(directChildren).toEqual([
    'dr-results__header',
    'dr-outcome-grid',
    'dr-comparison-date',
    'dr-wealth-chart result-chart',
    'dr-details',
  ])

  await expect(page.locator('.dr-outcome-grid h3')).toHaveText(['Prioritise offset', 'Invest directly', 'Debt recycle'])
  const expectedComparisonMonth = formatComparisonMonth(
    matrixFor(defaultDebtRecyclingDraft).comparisonDate,
  )
  await expect(page.locator('.dr-comparison-date strong')).toHaveText(expectedComparisonMonth)
  await expect(page.getByText('Changing the interest rate updates this repayment to keep the scheduled loan end month the same. Editing the repayment sets a new end month.', { exact: true })).toBeVisible()
  await expect(page.locator('.dr-comparison-date')).toContainText('the first 12-month anniversary on or after the baseline scheduled mortgage payoff month')
  await expect(page.getByRole('heading', { name: 'Projected after-tax wealth over time' })).toBeVisible()
  await expect(page.getByText('Scenario inputs', { exact: true })).toHaveCount(0)
  await expect(page.getByText('Scenario comparison', { exact: true })).toHaveCount(0)
  await expect(page.locator('.dr-best-summary')).toHaveCount(0)
  await expect(page.getByText('Highest projected outcome', { exact: true })).toHaveCount(0)
  await expect(page.getByText('Breakeven investment return', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /breakeven/i })).toHaveCount(0)
  await expect(page.getByText(/Ownership outcomes depend on income, distributions and franking/)).toHaveCount(0)

  const details = page.locator('.dr-details')
  await expect(details).not.toHaveAttribute('open', '')
  await expect(details.locator('summary').first()).toContainText('⌄')
  await details.locator('summary').first().click()
  await expect(details.getByRole('heading', { name: 'Outcome' })).toBeVisible()
  await expect(details.getByRole('heading', { name: 'Selected setup' })).toHaveCount(0)
  await expect(details.getByRole('heading', { name: 'Explore alternatives' })).toHaveCount(0)
})

test('chooses the best projected result from only the three visible selected cases', async ({ page }) => {
  const matrix = matrixFor(defaultDebtRecyclingDraft)
  const selectedWealth = matrix.selected.debtRecycle.afterTaxStrategyWealthReal
  const hiddenGlobalWealth = matrix.overall.highestProjectedOutcomes[0]!.afterTaxStrategyWealthReal
  expect(hiddenGlobalWealth).not.toBe(selectedWealth)

  await expect(page.locator('.dr-best-summary')).toHaveCount(0)

  const cards = page.locator('.dr-outcome-grid article')
  await expect(cards).toHaveCount(3)
  await expect(cards.nth(2)).toHaveClass(/dr-outcome-card--best/)
  await expect(cards.nth(2)).toContainText('Best projected')
  await expect(cards.nth(2)).toContainText(formatHeadlineMoney(selectedWealth))
  await expect(page.locator('.dr-outcome-grid')).not.toContainText(formatHeadlineMoney(hiddenGlobalWealth))
  await expect(cards.nth(0)).not.toHaveClass(/dr-outcome-card--best/)
  await expect(page.getByText('Best projected', { exact: true })).toHaveCount(1)
})

test('renders and reselects exactly three accessible current-strategy wealth series', async ({ page }) => {
  const chart = page.locator('.dr-wealth-chart')
  await expect(chart.locator('.dr-wealth-chart__legend li')).toHaveText([
    'Prioritise offset', 'Invest directly', 'Debt recycle',
  ])
  await expect(chart.locator('.dr-wealth-chart__line')).toHaveCount(3)
  await expect(chart.getByRole('img', { name: /Projected after-tax wealth over time/ })).toBeVisible()
  const linePatterns = await chart.locator('.dr-wealth-chart__line').evaluateAll((lines) => lines.map((line) => getComputedStyle(line).strokeDasharray))
  expect(new Set(linePatterns).size).toBe(3)
  await expect(chart).not.toContainText('$25k fixed')
  await expect(chart).not.toContainText('$100k fixed')
  await expect(chart).not.toContainText('$200k fixed')
  await expect(chart).not.toContainText('Ladder')

  const slider = chart.getByRole('slider', { name: 'Inspect year' })
  await slider.fill(await slider.getAttribute('max') ?? '0')
  await expect(chart.locator('.dr-wealth-chart__values')).toContainText(selectedDrChartWealth(defaultDebtRecyclingDraft))

  const originalDrPath = await chart.locator('.dr-wealth-chart__line--3').getAttribute('d')
  const ladderDraft = { ...defaultDebtRecyclingDraft, trancheStrategy: 'ladder' as const }
  await page.getByLabel('Stepped', { exact: true }).check()
  await waitForCurrent(page)
  await expect(chart.locator('.dr-wealth-chart__values')).toContainText(selectedDrChartWealth(ladderDraft))
  await expect.poll(() => chart.locator('.dr-wealth-chart__line--3').getAttribute('d')).not.toBe(originalDrPath)

  const ownerPath = await chart.locator('.dr-wealth-chart__line--3').getAttribute('d')
  const partnerDrDraft = { ...ladderDraft, debtRecyclingOwnership: 'partner' as const }
  await page.getByLabel('Partner', { exact: true }).nth(1).check()
  await waitForCurrent(page)
  await expect(chart.locator('.dr-wealth-chart__values')).toContainText(selectedDrChartWealth(partnerDrDraft))
  await expect.poll(() => chart.locator('.dr-wealth-chart__line--3').getAttribute('d')).not.toBe(ownerPath)

  const offsetPath = await chart.locator('.dr-wealth-chart__line--1').getAttribute('d')
  const partnerDirectDraft = { ...partnerDrDraft, directOwnership: 'partner' as const }
  await page.getByLabel('Partner', { exact: true }).nth(0).check()
  await waitForCurrent(page)
  const expected = matrixFor(partnerDirectDraft)
  await expect(chart.locator('.dr-wealth-chart__values')).toContainText(formatDetailMoney(expected.selected.offset.afterTaxStrategyWealthReal))
  await expect(chart.locator('.dr-wealth-chart__values')).toContainText(formatDetailMoney(expected.selected.directInvest.afterTaxStrategyWealthReal))
  await expect(chart.locator('.dr-wealth-chart__values')).toContainText(formatDetailMoney(expected.selected.debtRecycle.afterTaxStrategyWealthReal))
  await expect.poll(() => chart.locator('.dr-wealth-chart__line--1').getAttribute('d')).not.toBe(offsetPath)
})

test('shows the selected outcome, cumulative tax labels and focused split comparison', async ({ page }) => {
  const matrix = matrixFor(defaultDebtRecyclingDraft)
  const details = page.locator('.dr-details')
  await details.locator('summary').first().click()

  await expect(details).toContainText(formatDetailMoney(matrix.selected.debtRecycle.investmentMarketValueReal))
  expect(matrix.selected.debtRecycle.investmentMarketValueReal).not.toBe(matrix.selected.debtRecycle.investmentMarketValueNominal)
  await expect(details).not.toContainText(formatDetailMoney(matrix.selected.debtRecycle.investmentMarketValueNominal))
  await expect(details).toContainText('Gross before estimated CGT')
  await expect(details).toContainText(formatDetailMoney(matrix.selected.debtRecycle.terminalEmbeddedCgtTaxReal))
  await expect(details).toContainText('Home-loan debt recycled')
  await expect(details).toContainText('Loan splits required')
  await expect(details).toContainText(String(matrix.selected.debtRecycle.loanSplitsRequired))
  await expect(details).not.toContainText('Maximum investment loan splits')
  await expect(details).toContainText('Total deductible interest')
  await expect(details).toContainText('Total estimated tax benefit')
  await expect(page.getByRole('heading', { name: 'Projected CGT', exact: true })).toHaveCount(0)
  await expect(details).toContainText('This is an estimated liability, not tax already paid.')
  await expect(details).toContainText('does not determine whether interest on your actual loan is legally deductible')

  await expect(details.getByText('Mortgage balance at comparison', { exact: true })).toHaveCount(0)
  await expect(details.getByText('Selected setup', { exact: true })).toHaveCount(0)
  await expect(details.getByText('Explore alternatives', { exact: true })).toHaveCount(0)
  await expect(details.getByText('Owner of direct investments', { exact: true })).toHaveCount(0)
  await expect(details.getByText('Owner of debt-recycled investments', { exact: true })).toHaveCount(0)

  const comparison = details.locator('.dr-split-comparison')
  await expect(comparison).not.toHaveAttribute('open', '')
  await expect(comparison.getByRole('table')).toBeHidden()
  await comparison.locator('summary').click()
  await expect(comparison.getByRole('columnheader')).toHaveText([
    'Loan split strategy', 'Projected after-tax wealth', 'Loan splits required',
  ])
  await expect(comparison.locator('tbody tr')).toHaveCount(5)
  expect(await comparison.locator('tbody th').allTextContents()).toEqual([
    '$25k splits', '$50k splitsSelected', '$100k splits', '$200k splits', 'Stepped',
  ])
  const expectedComparison = matrix.debtRecycle.trancheComparisons.find((group) =>
    group.entries.some((entry) => entry.afterTaxStrategyWealthReal === matrix.selected.debtRecycle.afterTaxStrategyWealthReal),
  )!
  for (const [index, entry] of expectedComparison.entries.entries()) {
    await expect(comparison.locator('tbody tr').nth(index)).toContainText(formatDetailMoney(entry.afterTaxStrategyWealthReal))
    await expect(comparison.locator('tbody tr').nth(index)).toContainText(String(entry.loanSplitsRequired))
  }
  expect(expectedComparison.entries.map((entry) => entry.loanSplitsRequired)).toEqual([19, 10, 5, 3, 5])
  await expect(comparison.locator('tbody tr td:last-child')).toHaveText(['19', '10', '5', '3', '5'])
  await expect(comparison).not.toContainText('recycling events')
  await expect(comparison).not.toContainText('from best')
  await expect(page.locator('body')).not.toContainText('Maximum investment loan splits')
})

test('presents a tie between visible scenarios truthfully', async ({ page }) => {
  await page.getByLabel('Annual mortgage interest rate').fill('0')
  await page.getByText('Investment assumptions', { exact: true }).click()
  await page.getByLabel('Expected annual investment return').fill('0')
  await page.getByLabel('Inflation').fill('0')
  await waitForCurrent(page)
  await expect(page.locator('.dr-outcome-card--best')).toHaveCount(3)
  await expect(page.getByText('Best projected', { exact: true })).toHaveCount(3)
})

test('migrates obsolete saved state and uses context-sensitive approach help', async ({ page }) => {
  const legacy = { ...defaultDebtRecyclingDraft, currentLoanBalance: '777000', realisationStrategy: 'annual_sell_rebuy' }
  await page.evaluate((draft) => localStorage.setItem('fire-calculator:debt-recycling-scenario', JSON.stringify({ version: 1, draft })), legacy)
  await page.reload()

  await expect(page.getByLabel('Current home loan balance')).toHaveValue('777000')
  await expect(page.getByText('Annual Sell/Rebuy', { exact: true })).toHaveCount(0)
  const approach = page.locator('.dr-choice-group').filter({ hasText: 'Loan split strategy' })
  await expect(approach).toContainText('Each time enough cash is available, $50,000 of home-loan debt is converted into a separate investment-purpose loan split.')
  await page.getByLabel('Stepped', { exact: true }).check()
  await expect(approach).toContainText('Uses one planned loan split at each standard size: $25k, $50k, $100k, $200k, $400k and so on, plus a final remainder if needed.')
  await expect(approach).toContainText('As you save each additional $25k, eligible lower-rung investments can be consolidated to recycle the next larger split.')
  await expect(approach).not.toContainText('each new split doubles')
  await expect(approach).not.toContainText('save the full next split amount')
  await expect(page.getByText('Ladder', { exact: true })).toHaveCount(0)
  await expect(page.getByText(/\$\d+k fixed/)).toHaveCount(0)
})

test('uses final loan split terminology and aligned result-card metadata', async ({ page }) => {
  await expect(page.getByRole('group', { name: 'Loan split strategy' })).toBeVisible()
  for (const label of ['$25k splits', '$50k splits', '$100k splits', '$200k splits', 'Stepped']) {
    await expect(page.getByLabel(label, { exact: true })).toBeVisible()
  }

  const cards = page.locator('.dr-outcome-grid article')
  await expect(cards.nth(0).locator('.dr-card-metadata')).toContainText('Excess investments owner')
  await expect(cards.nth(0)).not.toContainText('Direct owner')
  const debtMetadata = cards.nth(2).locator('.dr-card-metadata')
  await expect(debtMetadata.locator('dt')).toHaveText([
    'Loan split strategy', 'Direct investments', 'Debt-recycled investments',
  ])
  await expect(debtMetadata.locator('dd')).toHaveCount(3)
})

test('keeps the untouched example result current on initial load', async ({ page }) => {
  await expect(page.locator('.calculation-status')).toHaveAttribute('data-phase', 'current')
  await expect(page.getByText('Showing the previous valid result while inputs update.')).toHaveCount(0)
})

test('updates repayment atomically while preserving payoff horizon and excess cash', async ({ page }) => {
  const repayment = page.getByLabel('Required monthly mortgage repayment')
  const rate = page.getByLabel('Annual mortgage interest rate')
  const excessCash = page.getByLabel('Monthly excess cash')
  const comparisonDate = page.locator('.dr-comparison-date strong')
  const initialTerm = deriveDebtRecyclingAmortisationTermMonths(defaultDebtRecyclingDraft)!
  const initialPayoff = matrixFor(defaultDebtRecyclingDraft).selected.baselineMortgagePayoffDate
  const initialComparison = await comparisonDate.textContent()
  const initialExcess = await excessCash.inputValue()
  let expected = {
    draft: defaultDebtRecyclingDraft,
    amortisationTermMonths: initialTerm,
  }

  for (const nextRate of ['6', '6.5', '5.8']) {
    expected = updateDebtRecyclingMortgageDraft(
      expected.draft,
      expected.amortisationTermMonths,
      'annualInterestRatePercent',
      nextRate,
    ) as typeof expected
    await rate.fill(nextRate)
    await waitForCurrent(page)
    expect(Number(await repayment.inputValue())).toBeCloseTo(
      Number(expected.draft.monthlyRepayment),
      10,
    )
    expect(matrixFor(expected.draft).selected.baselineMortgagePayoffDate).toBe(initialPayoff)
    await expect(comparisonDate).toHaveText(initialComparison!)
    await expect(excessCash).toHaveValue(initialExcess)
    await expect(page.getByText('This repayment is not enough to repay the loan at the entered interest rate.')).toHaveCount(0)
  }

  expect(Number(await repayment.inputValue())).toBeCloseTo(3_200, 10)
})

test('manual repayment and balance edits establish new rate-sensitivity anchors', async ({ page }) => {
  const repayment = page.getByLabel('Required monthly mortgage repayment')
  const rate = page.getByLabel('Annual mortgage interest rate')
  const balance = page.getByLabel('Current home loan balance')
  const comparisonDate = page.locator('.dr-comparison-date strong')

  await repayment.fill('3500')
  await waitForCurrent(page)
  const repaymentScheduleDate = await comparisonDate.textContent()
  const repaymentAnchor = deriveDebtRecyclingAmortisationTermMonths({
    ...defaultDebtRecyclingDraft,
    monthlyRepayment: '3500',
  })!
  const expectedAfterRepayment = updateDebtRecyclingMortgageDraft(
    { ...defaultDebtRecyclingDraft, monthlyRepayment: '3500' },
    repaymentAnchor,
    'annualInterestRatePercent',
    '6.5',
  )
  await rate.fill('6.5')
  await waitForCurrent(page)
  expect(Number(await repayment.inputValue())).toBeCloseTo(
    Number(expectedAfterRepayment.draft.monthlyRepayment),
    10,
  )
  await expect(comparisonDate).toHaveText(repaymentScheduleDate!)

  await balance.fill('500000')
  await waitForCurrent(page)
  const balanceScheduleDate = await comparisonDate.textContent()
  const balanceDraft = { ...expectedAfterRepayment.draft, currentLoanBalance: '500000' }
  const balanceAnchor = deriveDebtRecyclingAmortisationTermMonths(balanceDraft)!
  const expectedAfterBalance = updateDebtRecyclingMortgageDraft(
    balanceDraft,
    balanceAnchor,
    'annualInterestRatePercent',
    '5',
  )
  await rate.fill('5')
  await waitForCurrent(page)
  expect(Number(await repayment.inputValue())).toBeCloseTo(
    Number(expectedAfterBalance.draft.monthlyRepayment),
    10,
  )
  await expect(comparisonDate).toHaveText(balanceScheduleDate!)
})

test('shows inline validation while retaining the previous valid result', async ({ page }) => {
  const loan = page.getByLabel('Current home loan balance')
  await waitForCurrent(page)
  await loan.fill('')
  await expect(page.getByText('Home loan balance must be greater than zero.')).toBeVisible()
  await expect(page.getByText('Check inputs', { exact: true })).toBeVisible()
  await expect(page.getByText('Showing the previous valid result while inputs update.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Results', exact: true })).toBeVisible()
})

test('uses comprehensible desktop, tablet and mobile layouts without overflow', async ({ page }) => {
  for (const [width, height, expectedDisplay] of [[1440, 1000, 'grid'], [900, 900, 'block'], [390, 844, 'block']] as const) {
    await page.setViewportSize({ width, height })
    await page.reload()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    await expect(page.locator('.dr-inputs')).toBeVisible()
    await expect(page.locator('.dr-results')).toBeVisible()
    await expect(page.getByLabel('$50k splits', { exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Results', exact: true })).toBeVisible()
    await expect(page.locator('.dr-wealth-chart')).toBeVisible()
    expect(await page.locator('.dr-workspace').evaluate((element) => getComputedStyle(element).display)).toBe(expectedDisplay)
  }
})
