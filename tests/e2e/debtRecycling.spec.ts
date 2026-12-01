import { expect, test, type Page } from '@playwright/test'
import {
  debtRecyclingInputFromDraft,
  defaultDebtRecyclingDraft,
  deriveDebtRecyclingAmortisationTermMonths,
  type DebtRecyclingDraft,
  updateDebtRecyclingMortgageDraft,
} from '../../src/features/debt-recycling/debtRecyclingDraft'
import {
  DEBT_RECYCLING_STORAGE_KEY,
  serializeDebtRecyclingDraft,
} from '../../src/features/debt-recycling/debtRecyclingPersistence'
import { localTodayISODate } from '../../src/features/calculator/sessionDate'
import { formatDetailMoney, formatHeadlineMoney } from '../../src/features/displayMoney'
import { calculateDebtRecyclingScenarioMatrix } from '../../src/model/debtRecyclingScenarioMatrix'
import type { DebtRecyclingComparisonInput } from '../../src/types/debtRecycling'
import { blockStorage } from './storageUnavailable'

declare global {
  interface Window {
    debtRecyclingWorkerRequests: Array<{
      input: DebtRecyclingComparisonInput
      resolve: (result: object) => void
      reject: (error: Error) => void
    }>
  }
}

const previousResultMessage = 'Showing the previous valid result while inputs update.'

async function mockDebtRecyclingWorkerClient(page: Page): Promise<void> {
  await page.route('**/src/features/debt-recycling/debtRecyclingCalculationClient.ts', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `
      window.debtRecyclingWorkerRequests = []
      export function calculateDebtRecyclingInWorker(input) {
        return new Promise((resolve, reject) => window.debtRecyclingWorkerRequests.push({ input, resolve, reject }))
      }
    `,
  }))
}

async function resolveWorkerRequest(page: Page, index = -1): Promise<void> {
  await expect.poll(() => workerRequestCount(page)).toBeGreaterThan(Math.max(index, 0))
  const input = await page.evaluate((index) => window.debtRecyclingWorkerRequests.at(index)!.input, index)
  // Playwright's argument type recursively unwraps handles, so use the wire object's type here.
  const result: object = calculateDebtRecyclingScenarioMatrix(input)
  await page.evaluate(({ index, result }) => window.debtRecyclingWorkerRequests.at(index)!.resolve(result), { index, result })
}

function workerRequestCount(page: Page): Promise<number> {
  return page.evaluate(() => window.debtRecyclingWorkerRequests.length)
}

async function restoreDebtRecyclingDraft(page: Page, draft: DebtRecyclingDraft): Promise<void> {
  await page.addInitScript(({ key, saved }) => localStorage.setItem(key, saved), {
    key: DEBT_RECYCLING_STORAGE_KEY,
    saved: serializeDebtRecyclingDraft(draft),
  })
}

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

async function waitForCurrent(page: Page): Promise<void> {
  await expect(page.getByText('Results up to date', { exact: true })).toBeVisible({ timeout: 15_000 })
}

async function openDebtRecycling(page: Page): Promise<void> {
  await page.goto('/debt-recycling')
  await expect(page.getByRole('heading', { name: 'Debt Recycling', exact: true })).toBeVisible()
}

test.describe('Debt Recycling saved drafts', () => {
  const unrestoredText = "Your saved scenario couldn't be restored. The example scenario is shown instead."
  const undeletedText = "Your saved scenario couldn't be deleted from this device."
  const resetConfirmation = 'Reset the Debt Recycling calculator to the example figures? This deletes the Debt Recycling scenario saved on this device.'

  const footerLabel = (page: Page) => page.locator('.app-footer > span')
  const loanBalance = (page: Page) => page.getByLabel('Current home loan balance')
  const readSaved = (page: Page) => page.evaluate((key) => localStorage.getItem(key), DEBT_RECYCLING_STORAGE_KEY)
  const writeSaved = (page: Page, value: string) => page.evaluate(
    ({ key, value }) => localStorage.setItem(key, value), { key: DEBT_RECYCLING_STORAGE_KEY, value },
  )

  async function resetDebtRecycling(page: Page): Promise<void> {
    const confirmation = page.waitForEvent('dialog').then(async (dialog) => {
      const message = dialog.message()
      await dialog.accept()
      return message
    })
    await page.getByRole('button', { name: 'Reset Debt Recycling calculator' }).click()
    expect(await confirmation).toBe(resetConfirmation)
  }

  const invalidDraft = JSON.parse(serializeDebtRecyclingDraft(defaultDebtRecyclingDraft))
  invalidDraft.draft.currentLoanBalance = 5
  for (const [description, seed] of [
    ['corrupt JSON', '{bad'],
    ['an unknown schema version', '{"version":3,"draft":{}}'],
    ['a non-string loan balance', JSON.stringify(invalidDraft)],
  ] as const) {
    test(`preserves ${description} until the first edit and keeps the notice until dismissed`, async ({ page }) => {
      await openDebtRecycling(page)
      await writeSaved(page, seed)
      await page.reload()

      const notice = page.getByRole('complementary', { name: unrestoredText, exact: true })
      await expect(notice.getByText(unrestoredText, { exact: true })).toBeVisible()
      await expect(footerLabel(page)).toHaveText('Example figures')
      await expect(page.locator('.dr-example-label')).toHaveText('Example figures')
      await expect(loanBalance(page)).toHaveValue(defaultDebtRecyclingDraft.currentLoanBalance)
      await waitForCurrent(page)
      expect(await readSaved(page)).toBe(seed)

      await loanBalance(page).fill('500000')
      await expect(footerLabel(page)).toHaveText('Saved on this device')
      expect(JSON.parse((await readSaved(page))!)).toMatchObject({
        version: 2,
        draft: { currentLoanBalance: '500000' },
      })
      await expect(page.locator('.dr-example-label')).toHaveCount(0)
      await expect(notice).toBeVisible()
      await notice.getByRole('button', { name: 'Dismiss', exact: true }).click()
      await expect(notice).toHaveCount(0)
    })
  }

  test('shows the untouched example and leaves storage empty', async ({ page }) => {
    await openDebtRecycling(page)
    await expect(footerLabel(page)).toHaveText('Example figures')
    await waitForCurrent(page)
    expect(await readSaved(page)).toBeNull()
  })

  for (const [group, label, field, value] of [
    ['Loan split strategy', '$100k splits', 'trancheStrategy', '100000'],
    ['Owner of direct investments', 'Partner', 'directOwnership', 'partner'],
    ['Owner of debt-recycled investments', 'Partner', 'debtRecyclingOwnership', 'partner'],
    ['Household type', 'Single', 'relationshipStatus', 'single'],
  ] as const) {
    test(`saves when only ${group.toLowerCase()} changes on the example`, async ({ page }) => {
      await openDebtRecycling(page)
      await expect(footerLabel(page)).toHaveText('Example figures')
      await page.getByRole('group', { name: group, exact: true }).getByLabel(label, { exact: true }).check()
      await expect(footerLabel(page)).toHaveText('Saved on this device')
      expect(JSON.parse((await readSaved(page))!)).toMatchObject({
        version: 2,
        draft: { [field]: value },
      })
    })
  }

  test('labels a restored v2 draft as saved before any edit', async ({ page }) => {
    await openDebtRecycling(page)
    await writeSaved(page, serializeDebtRecyclingDraft({ ...defaultDebtRecyclingDraft, currentLoanBalance: '500000' }))
    await page.reload()

    await expect(footerLabel(page)).toHaveText('Saved on this device')
    await expect(page.locator('aside.migration-notice')).toHaveCount(0)
    await expect(loanBalance(page)).toHaveValue('500000')
  })

  test('calculates when localStorage access throws and labels edits as unsaved', async ({ page }) => {
    const pageErrors: Error[] = []
    page.on('pageerror', (error) => pageErrors.push(error))
    await blockStorage(page)
    await openDebtRecycling(page)
    await waitForCurrent(page)
    await expect(footerLabel(page)).toHaveText('Example figures')
    await loanBalance(page).fill('500000')
    await expect(footerLabel(page)).toHaveText('Not saved on this device')
    await expect(page.locator('.dr-example-label')).toHaveCount(0)
    expect(pageErrors).toEqual([])
  })

  test('labels edits as unsaved when setItem throws', async ({ page }) => {
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => { throw new DOMException('Storage is full', 'QuotaExceededError') }
    })
    await openDebtRecycling(page)
    await loanBalance(page).fill('500000')
    await expect(footerLabel(page)).toHaveText('Not saved on this device')
    expect(await readSaved(page)).toBeNull()
  })

  test('removes the saved draft when reset is confirmed', async ({ page }) => {
    await openDebtRecycling(page)
    await loanBalance(page).fill('500000')
    await expect(footerLabel(page)).toHaveText('Saved on this device')
    expect(await readSaved(page)).not.toBeNull()
    await resetDebtRecycling(page)

    await expect(footerLabel(page)).toHaveText('Example figures')
    expect(await readSaved(page)).toBeNull()
    await page.reload()
    await expect(footerLabel(page)).toHaveText('Example figures')
    await expect(loanBalance(page)).toHaveValue(defaultDebtRecyclingDraft.currentLoanBalance)
  })

  test('restores the example and reports a failed deletion on reset', async ({ page }) => {
    await page.addInitScript(() => {
      Storage.prototype.removeItem = () => { throw new DOMException('Cannot remove saved draft', 'SecurityError') }
    })
    await openDebtRecycling(page)
    await loanBalance(page).fill('500000')
    await expect(footerLabel(page)).toHaveText('Saved on this device')
    const saved = await readSaved(page)
    await resetDebtRecycling(page)

    await expect(footerLabel(page)).toHaveText('Example figures')
    await expect(loanBalance(page)).toHaveValue(defaultDebtRecyclingDraft.currentLoanBalance)
    const notice = page.getByRole('complementary', { name: undeletedText, exact: true })
    await expect(notice.getByText(undeletedText, { exact: true })).toBeVisible()
    expect(await readSaved(page)).toBe(saved)
    await notice.getByRole('button', { name: 'Dismiss', exact: true }).click()
    await expect(notice).toHaveCount(0)
  })
})

for (const [width, saved] of [[1440, false], [768, true]] as const) {
  test(`calculates the ${saved ? 'saved draft' : 'example'} on first load at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 })
    await mockDebtRecyclingWorkerClient(page)
    const draft = saved ? { ...defaultDebtRecyclingDraft, trancheStrategy: 'ladder' as const } : defaultDebtRecyclingDraft
    if (saved) await restoreDebtRecyclingDraft(page, draft)
    await openDebtRecycling(page)

    const panel = page.getByRole('region', { name: 'Calculating results' })
    await expect(panel).toBeVisible()
    await expect(panel.getByText('Scenario results', { exact: true })).toBeVisible()
    const status = panel.getByRole('status')
    await expect(status.getByText('Calculating', { exact: true })).toBeVisible()
    await expect(status).toHaveAttribute('aria-live', 'polite')
    await expect(status).toHaveAttribute('aria-atomic', 'true')
    await expect(status.locator('.sr-only')).toHaveText('Calculating results.')
    await expect(page.getByText(previousResultMessage, { exact: true })).toHaveCount(0)
    await expect(page.locator('.dr-outcome-grid article')).toHaveCount(0)
    await page.getByText('Investment assumptions', { exact: true }).click()
    await expect(page.getByLabel('Inflation')).toBeVisible()
    await expect(panel).toBeVisible()

    await resolveWorkerRequest(page)
    await waitForCurrent(page)
    await expect(page.locator('.calculation-status .sr-only')).toHaveText('Results are up to date.')
    await expect(page.locator('.dr-outcome-grid h3')).toHaveText(['Prioritise offset', 'Invest directly', 'Debt recycle'])
    await expect(page.locator('.dr-outcome-grid article').nth(2)).toContainText(saved ? 'Stepped' : '$50k splits')
    await expect(page.getByText(previousResultMessage, { exact: true })).toHaveCount(0)
  })
}

test('restores an invalid Debt Recycling draft without a worker request', async ({ page }) => {
  await mockDebtRecyclingWorkerClient(page)
  await restoreDebtRecyclingDraft(page, { ...defaultDebtRecyclingDraft, currentLoanBalance: '' })
  await openDebtRecycling(page)

  const panel = page.getByRole('region', { name: 'Results unavailable' })
  await expect(panel.getByText('Correct the highlighted inputs to see results.', { exact: true })).toBeVisible()
  await expect(panel.getByRole('status').getByText('Check inputs', { exact: true })).toBeVisible()
  await expect(panel.locator('.sr-only')).toHaveText('Inputs need attention.')
  await expect(page.getByLabel('Current home loan balance')).toHaveValue('')
  await expect(page.getByText('Home loan balance must be greater than zero.')).toBeVisible()
  await expect(page.getByText(previousResultMessage, { exact: true })).toHaveCount(0)
  expect(await workerRequestCount(page)).toBe(0)
})

test('shows the Debt Recycling calculation error if the first worker fails', async ({ page }) => {
  await mockDebtRecyclingWorkerClient(page)
  await openDebtRecycling(page)
  await expect(page.getByRole('heading', { name: 'Calculating results' })).toBeVisible()
  await expect.poll(() => workerRequestCount(page)).toBeGreaterThan(0)
  await page.evaluate(() => window.debtRecyclingWorkerRequests.at(-1)!.reject(new Error('Worker failed')))

  const panel = page.getByRole('region', { name: 'Results unavailable' })
  await expect(panel.getByText("The calculation couldn't be completed. Check your inputs or reset to the example figures.", { exact: true })).toBeVisible()
  await expect(panel.getByRole('status').getByText('Calculation error', { exact: true })).toBeVisible()
  await expect(panel.locator('.sr-only')).toHaveText("The calculation couldn't be completed.")
  await expect(page.getByText(previousResultMessage, { exact: true })).toHaveCount(0)
})

test('marks the retained Debt Recycling result pending and keeps its original input', async ({ page }) => {
  await mockDebtRecyclingWorkerClient(page)
  await openDebtRecycling(page)
  await resolveWorkerRequest(page)
  await waitForCurrent(page)
  const initialRequests = await workerRequestCount(page)
  await page.getByText('Details', { exact: true }).click()
  const exports = page.getByRole('region', { name: 'Export', exact: true })
  const csv = exports.getByRole('button', { name: 'Download yearly breakdown (CSV)' })
  const summary = exports.getByRole('button', { name: 'Download scenario summary' })
  await expect(csv).toBeEnabled()
  await expect(summary).toBeEnabled()

  const afterEdit = await page.getByLabel('Stepped', { exact: true }).evaluate((choice) => {
    (choice as HTMLInputElement).click()
    return {
      status: document.querySelector('.calculation-status span[aria-hidden="true"]:nth-child(2)')?.textContent,
      phase: document.querySelector('.calculation-status')?.getAttribute('data-phase'),
      freshness: document.querySelector('.result-freshness')?.textContent,
      announcement: document.querySelector('.calculation-status .sr-only')?.textContent,
      card: document.querySelector('.dr-outcome-grid article:last-child')?.textContent,
    }
  })
  expect(afterEdit.phase).toBe('debouncing')
  expect(afterEdit.status).toBe('Update pending')
  expect(afterEdit.freshness).toBe(previousResultMessage)
  expect(afterEdit.announcement).toBe('Update pending. Previous results are shown.')
  expect(afterEdit.card).toContain('$50k splits')
  await expect(csv).toBeDisabled()
  await expect(summary).toBeDisabled()
  await expect(csv).toHaveAccessibleDescription('Available when results are up to date.')
  await expect(summary).toHaveAccessibleDescription('Available when results are up to date.')

  await expect(page.locator('.calculation-status')).toHaveAttribute('data-phase', 'calculating')
  await expect(page.getByText(previousResultMessage, { exact: true })).toBeVisible()
  await resolveWorkerRequest(page, initialRequests)
  await waitForCurrent(page)
  await expect(page.locator('.dr-outcome-grid article').nth(2)).toContainText('Stepped')
  await expect(csv).toBeEnabled()
  await expect(summary).toBeEnabled()
  await expect(page.getByText(previousResultMessage, { exact: true })).toHaveCount(0)
})

test('discards the Debt Recycling result on reset and ignores the superseded response', async ({ page }) => {
  await mockDebtRecyclingWorkerClient(page)
  await openDebtRecycling(page)
  await resolveWorkerRequest(page)
  await waitForCurrent(page)
  const initialRequests = await workerRequestCount(page)

  await page.getByLabel('Stepped', { exact: true }).check()
  await expect.poll(() => workerRequestCount(page)).toBe(initialRequests + 1)
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Reset Debt Recycling calculator' }).click()
  const panel = page.getByRole('region', { name: 'Calculating results' })
  await expect(panel.getByRole('status').getByText('Calculating', { exact: true })).toBeVisible()
  await expect(page.getByText(previousResultMessage, { exact: true })).toHaveCount(0)
  await expect(page.locator('.dr-outcome-grid article')).toHaveCount(0)
  await expect.poll(() => workerRequestCount(page)).toBe(initialRequests + 2)

  await resolveWorkerRequest(page, initialRequests)
  await expect(panel).toBeVisible()
  await expect(page.getByText(previousResultMessage, { exact: true })).toHaveCount(0)
  await resolveWorkerRequest(page, initialRequests + 1)
  await waitForCurrent(page)
  await expect(page.locator('.dr-outcome-grid article').nth(2)).toContainText('$50k splits')

  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Reset Debt Recycling calculator' }).click()
  await expect(panel).toBeVisible()
  await resolveWorkerRequest(page, initialRequests + 2)
  await waitForCurrent(page)
})

test('renders the agreed primary hierarchy and revised input copy', async ({ page }) => {
  await openDebtRecycling(page)
  await waitForCurrent(page)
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
    'dr-highest-caveat',
    'dr-comparison-date',
    'dr-wealth-chart result-chart',
    'about-estimates',
    'dr-details',
    'support-panel',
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
  for (const name of ['Highest projected outcome', 'Highest estimate']) {
    await expect(page.getByRole('heading', { name, exact: true })).toHaveCount(0)
    await expect(page.getByRole('region', { name, exact: true })).toHaveCount(0)
  }
  await expect(page.getByText('Breakeven investment return', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /breakeven/i })).toHaveCount(0)
  await expect(page.getByText(/Ownership outcomes depend on income, distributions and franking/)).toHaveCount(0)

  const details = page.locator('.dr-details')
  await expect(details).not.toHaveAttribute('open', '')
  await details.locator('summary').first().click()
  await expect(details.getByRole('heading', { name: 'Outcome' })).toBeVisible()
  await expect(details.getByRole('heading', { name: 'Selected setup' })).toHaveCount(0)
  await expect(details.getByRole('heading', { name: 'Explore alternatives' })).toHaveCount(0)
})

for (const width of [375, 768, 1440]) {
  test(`stacks result metadata and fits native disclosure rows at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await openDebtRecycling(page)
    await waitForCurrent(page)

    const asAt = page.locator('.dr-results__header .result-meta > p').filter({ hasText: /^As at / })
    const status = page.locator('.dr-results__header .result-meta > [role="status"]')
    const asAtBox = (await asAt.boundingBox())!
    const statusBox = (await status.boundingBox())!
    expect(statusBox.y).toBeGreaterThanOrEqual(asAtBox.y + asAtBox.height)
    expect(statusBox.x).toBe(asAtBox.x)

    const assumptions = page.locator('.dr-input-disclosure > summary')
    await assumptions.press('Enter')
    await expect(page.getByLabel('Franking credits relative to distributions')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await assumptions.press('Enter')

    const details = page.locator('.dr-details > summary')
    await details.press('Enter')
    for (const summary of [
      details,
      page.locator('.dr-split-comparison > summary'),
      page.locator('.dr-yearly-breakdown > summary'),
      page.locator('.dr-details .rule-provenance > summary'),
    ]) {
      await expect(summary).toHaveCSS('display', 'list-item')
      await expect(summary).toHaveCSS('list-style-type', /disclosure-(open|closed)/)
      const fits = await summary.evaluate((element) => {
        const row = element.getBoundingClientRect()
        return element.scrollWidth <= element.clientWidth && row.left >= 0 && row.right <= document.documentElement.clientWidth
      })
      expect(fits).toBe(true)
    }
    const compare = page.locator('.dr-split-comparison > summary')
    await compare.press('Enter')
    await expect(compare).toBeFocused()
    await expect(compare).toHaveCSS('outline-style', 'solid')
    await expect(page.getByRole('region', { name: 'Compare loan split strategies' })).toBeVisible()
  })
}

test('marks the highest estimate from only the three visible selected cases', async ({ page }) => {
  await openDebtRecycling(page)
  await waitForCurrent(page)
  const matrix = matrixFor(defaultDebtRecyclingDraft)
  const selectedWealth = matrix.selected.debtRecycle.afterTaxStrategyWealthReal
  const hiddenGlobalWealth = matrix.overall.highestProjectedOutcomes[0]!.afterTaxStrategyWealthReal
  expect(hiddenGlobalWealth).not.toBe(selectedWealth)

  await expect(page.locator('.dr-best-summary')).toHaveCount(0)

  const cards = page.locator('.dr-outcome-grid article')
  await expect(cards).toHaveCount(3)
  await expect(cards.nth(2)).toHaveClass(/dr-outcome-card--highest/)
  await expect(cards.nth(2)).toContainText('Highest estimate')
  await expect(cards.nth(2)).toContainText(formatHeadlineMoney(selectedWealth))
  await expect(page.locator('.dr-outcome-grid')).not.toContainText(formatHeadlineMoney(hiddenGlobalWealth))
  await expect(cards.nth(0)).not.toHaveClass(/dr-outcome-card--highest/)
  await expect(page.getByText('Highest estimate', { exact: true })).toHaveCount(1)
  await expect(page.getByText(/Highest projected/)).toHaveCount(0)

  const accent = await cards.nth(2).evaluate((element) => {
    const sample = document.createElement('span')
    sample.style.color = 'var(--brand-orange-hover)'
    element.append(sample)
    const colour = getComputedStyle(sample).color
    sample.remove()
    return colour
  })
  await expect(cards.nth(2)).toHaveCSS('border-color', accent)
  await expect(cards.nth(2)).toHaveCSS('box-shadow', `${accent} 0px 3px 0px 0px inset`)
  for (const card of [cards.nth(0), cards.nth(1)]) {
    await expect(card).not.toHaveCSS('border-color', accent)
    await expect(card).toHaveCSS('box-shadow', 'none')
  }

  // The caveat appears once, directly after the cards and before Compared at.
  const caveat = page.getByText("Which strategy has the highest estimate depends on the assumptions entered, especially the investment return and interest rate. It isn't a recommendation of a strategy or financial product.", { exact: true })
  await expect(caveat).toHaveCount(1)
  const order = await page.evaluate(() => {
    const grid = document.querySelector('.dr-outcome-grid')!
    const caveatElement = grid.nextElementSibling
    return { caveatClass: caveatElement?.className, next: caveatElement?.nextElementSibling?.className }
  })
  expect(order).toEqual({ caveatClass: 'dr-highest-caveat', next: 'dr-comparison-date' })
})

test('renders and reselects exactly three accessible current-strategy wealth series', async ({ page }) => {
  await openDebtRecycling(page)
  await waitForCurrent(page)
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
  await openDebtRecycling(page)
  await waitForCurrent(page)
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
  await expect(details).toContainText('The calculator assumes recycled borrowing is kept separate and used only for the modelled investments. It does not determine whether interest on your actual loan is tax deductible.')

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
  await openDebtRecycling(page)
  await page.getByLabel('Annual mortgage interest rate').fill('0')
  await page.getByText('Investment assumptions', { exact: true }).click()
  await page.getByLabel('Investment return', { exact: true }).fill('0')
  await page.getByLabel('Inflation').fill('0')
  await waitForCurrent(page)
  await expect(page.locator('.dr-outcome-card--highest')).toHaveCount(3)
  await expect(page.getByText('Highest estimate', { exact: true })).toHaveCount(3)
})

test('migrates obsolete saved state and uses context-sensitive approach help', async ({ page }) => {
  await openDebtRecycling(page)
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
  await openDebtRecycling(page)
  await waitForCurrent(page)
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

test('shows two mortgage rate decimals on blur without changing the editable draft', async ({ page }) => {
  await openDebtRecycling(page)
  const rate = page.getByLabel('Annual mortgage interest rate')
  const display = rate.locator('..').locator('.numeric-control__display')
  const repayment = page.getByLabel('Required monthly mortgage repayment')
  for (const width of [1440, 768]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(display).toBeVisible()
    await expect(display).toHaveText('6.20')
    await rate.focus()
    await expect(rate).toHaveValue('6.2')
    await expect(display).toHaveCount(0)
    await page.keyboard.press('Tab')
    await expect(repayment).toBeFocused()
    await expect(display).toHaveText('6.20')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  }
})

test('updates repayment atomically while preserving payoff horizon and excess cash', async ({ page }) => {
  await openDebtRecycling(page)
  await waitForCurrent(page)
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

  for (const nextRate of ['6', '6.5', '6.2']) {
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
  await openDebtRecycling(page)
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
  await openDebtRecycling(page)
  const loan = page.getByLabel('Current home loan balance')
  await waitForCurrent(page)
  await loan.fill('')
  await expect(page.getByText('Home loan balance must be greater than zero.')).toBeVisible()
  await expect(page.getByText('Check inputs', { exact: true })).toBeVisible()
  await expect(page.getByText('Showing the previous valid result while inputs update.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Results', exact: true })).toBeVisible()
})

test('uses comprehensible desktop, tablet and mobile layouts without overflow', async ({ page }) => {
  await openDebtRecycling(page)
  for (const [width, height, expectedDisplay] of [[1440, 1000, 'grid'], [900, 900, 'block'], [390, 844, 'block']] as const) {
    await page.setViewportSize({ width, height })
    await page.reload()
    await waitForCurrent(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    await expect(page.locator('.dr-inputs')).toBeVisible()
    await expect(page.locator('.dr-results')).toBeVisible()
    await expect(page.getByLabel('$50k splits', { exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Results', exact: true })).toBeVisible()
    await expect(page.locator('.dr-wealth-chart')).toBeVisible()
    expect(await page.locator('.dr-workspace').evaluate((element) => getComputedStyle(element).display)).toBe(expectedDisplay)
  }
})

for (const width of [1440, 768]) {
  test(`opens the yearly tables and downloads both files at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await openDebtRecycling(page)
    await waitForCurrent(page)
    const result = matrixFor(defaultDebtRecyclingDraft)

    await page.getByText('Details', { exact: true }).click()
    const toggle = page.locator('summary').filter({ hasText: 'Year by year' })
    const yearly = toggle.locator('..')
    await expect(yearly.getByRole('table')).toHaveCount(0)
    await toggle.focus()
    await page.keyboard.press('Enter')
    await expect(yearly.getByRole('table')).toHaveCount(3)
    await expect(yearly.locator('caption')).toHaveText(['Prioritise offset', 'Invest directly', 'Debt recycle'])

    const region = yearly.getByRole('region', { name: 'Prioritise offset' })
    await page.keyboard.press('Tab')
    await expect(region).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => region.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0)
    expect(await region.getByRole('rowheader').first().evaluate((cell) => getComputedStyle(cell).position)).toBe('sticky')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)

    await expect(page.getByText("These files contain the figures you entered, including taxable income. They're created on this device and aren't sent anywhere.", { exact: true })).toBeVisible()
    for (const [label, name, extension] of [
      ['Download yearly breakdown (CSV)', 'yearly', 'csv'],
      ['Download scenario summary', 'summary', 'json'],
    ]) {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: label, exact: true }).click(),
      ])
      expect(download.suggestedFilename()).toBe(`ocker-calcs-debt-recycling-${name}-${result.asOfDate}-v${result.modelVersion}.${extension}`)
      expect(await download.failure()).toBeNull()
    }
  })
}
