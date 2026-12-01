import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

import { assessRuleCurrency } from '../../src/engine'
import { CALCULATOR_STORAGE_KEY, serializeCalculatorDraft } from '../../src/features/calculator/calculatorPersistence'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { householdDraftFromInputs } from '../../src/features/calculator/householdDraft'
import { presentValueSentence } from '../helpers/estimateCopy'
import { blockStorage } from './storageUnavailable'

declare global {
  interface Window {
    fireWorkerRequests: Array<{ resolve: (result: object) => void; reject: (error: Error) => void }>
  }
}

async function mockFireWorkerClient(page: Page): Promise<void> {
  await page.route('**/src/features/calculator/fireCalculationClient.ts', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `
      window.fireWorkerRequests = []
      export function calculateFirePlanInWorker() {
        return new Promise((resolve, reject) => window.fireWorkerRequests.push({ resolve, reject }))
      }
    `,
  }))
}

async function resolveNoFireResult(page: Page, hasWarning = false): Promise<void> {
  await page.evaluate(({ ruleCurrency, hasWarning }) => window.fireWorkerRequests.at(-1)!.resolve({
    asOfDate: '2026-08-01',
    modelVersion: '2026.11.0',
    projectionEndDate: '2082-04-01',
    fireDate: null,
    financialIndependenceDate: null,
    fireNumberTodayReal: null,
    targetAge: 95,
    superAccessByPerson: {},
    projection: [],
    ruleSetSummary: {},
    ruleCurrency,
    warnings: hasWarning ? [{ code: 'NEGATIVE_INVESTABLE_SURPLUS', message: 'Cash flow diagnostic.' }] : [],
  }), { ruleCurrency: assessRuleCurrency('2026-08-01'), hasWarning })
}

async function waitForRecalculation(page: Page): Promise<void> {
  await expect(page.locator('.calculation-status')).toHaveAttribute('data-phase', /debouncing|calculating/)
  await expect(page.getByText('Results up to date', { exact: true })).toBeVisible({ timeout: 15_000 })
}

async function openFirePlanner(page: Page): Promise<void> {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open FIRE Planner' }).click()
  await expect(page.getByRole('heading', { name: 'FIRE Planner', exact: true })).toBeVisible()
}

async function reloadFirePlanner(page: Page): Promise<void> {
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'FIRE Planner' })).toBeVisible()
}

test('shows calculating on first load and the error copy if the worker fails', async ({ page }) => {
  await mockFireWorkerClient(page)
  await openFirePlanner(page)
  await expect(page.getByRole('heading', { name: 'Calculating results' })).toBeVisible()
  const status = page.locator('.results-panel').getByRole('status')
  await expect(status.getByText('Calculating', { exact: true })).toBeVisible()
  await expect(status.locator('.sr-only')).toHaveText('Calculating results.')
  await expect(page.locator('.results-panel__context')).toHaveCount(0)
  await page.evaluate(() => window.fireWorkerRequests.at(-1)!.reject(new Error('Worker failed')))
  await expect(page.getByRole('heading', { name: 'Results unavailable' })).toBeVisible()
  await expect(status.getByText('Calculation error', { exact: true })).toBeVisible()
  await expect(status.locator('.sr-only')).toHaveText("The calculation couldn't be completed.")
  await expect(page.locator('.results-panel__context')).toHaveText("The calculation couldn't be completed. Check your inputs or reset to the example figures.")
})

test('restores an invalid draft without submitting a fallback to the worker', async ({ page }) => {
  await mockFireWorkerClient(page)
  const draft = householdDraftFromInputs(exampleInputs)
  draft.mortgage!.currentOffsetBalance = '1'
  draft.mortgage!.minimumRingfencedOffsetBalance = '75000'
  await page.addInitScript(({ key, saved }) => localStorage.setItem(key, saved), {
    key: CALCULATOR_STORAGE_KEY,
    saved: serializeCalculatorDraft(draft),
  })

  await openFirePlanner(page)
  await expect(page.getByRole('heading', { name: 'Results unavailable' })).toBeVisible()
  const status = page.locator('.results-panel').getByRole('status')
  await expect(status.getByText('Check inputs', { exact: true })).toBeVisible()
  await expect(status.locator('.sr-only')).toHaveText('Inputs need attention.')
  await expect(page.getByText('Correct the highlighted inputs to see results.')).toBeVisible()
  expect(await page.evaluate(() => window.fireWorkerRequests.length)).toBe(0)
})

test('marks a retained No FIRE result pending on edit and clears it on reset', async ({ page }) => {
  await mockFireWorkerClient(page)
  await openFirePlanner(page)
  const estimates = page.getByRole('region', { name: 'About these estimates', exact: true })
  await expect(page.getByRole('heading', { name: 'Calculating results' })).toBeVisible()
  await expect(estimates).toHaveCount(0)
  await resolveNoFireResult(page)
  const status = page.locator('.results-panel').getByRole('status')
  await expect(status.getByText('Results up to date', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: /Investments/ }).click()
  const investments = page.getByRole('textbox', { name: 'Investments outside super', exact: true })
  await investments.focus()
  const statusAfterEdit = await investments.evaluate((input) => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    setValue.call(input, '123456')
    input.dispatchEvent(new InputEvent('input', { bubbles: true }))
    return {
      status: document.querySelector('.calculation-status')?.textContent,
      heading: document.querySelector('#result-heading')?.textContent,
      freshness: document.querySelector('.result-freshness')?.textContent,
      announcement: document.querySelector('.calculation-status .sr-only')?.textContent,
    }
  })
  expect(statusAfterEdit.status).not.toContain('Results up to date')
  expect(statusAfterEdit.heading).toBe('No FIRE date found')
  expect(statusAfterEdit.freshness).toBe('Update pending — showing the previous result.')
  expect(statusAfterEdit.announcement).toBe('Update pending. Previous results are shown.')

  await expect(status).toHaveAttribute('data-phase', 'calculating')
  await expect(estimates).toBeVisible()
  const requestsBeforeReset = await page.evaluate(() => window.fireWorkerRequests.length)
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Reset calculator to example figures' }).click()
  await expect(page.getByRole('heading', { name: 'Calculating results' })).toBeVisible()
  await expect(status.getByText('Calculating', { exact: true })).toBeVisible()
  await expect(page.locator('.result-freshness')).toHaveCount(0)
  await expect(estimates).toHaveCount(0)
  expect(await page.evaluate(() => window.fireWorkerRequests.length)).toBe(requestsBeforeReset + 1)
  await page.evaluate(() => window.fireWorkerRequests.at(-2)!.resolve({}))
  await expect(page.getByRole('heading', { name: 'Calculating results' })).toBeVisible()
  await resolveNoFireResult(page)
  await expect(status.getByText('Results up to date', { exact: true })).toBeVisible()
})

test('keeps mortgage assumptions tied to the retained result during a housing edit', async ({ page }) => {
  await mockFireWorkerClient(page)
  await openFirePlanner(page)
  await resolveNoFireResult(page)
  const status = page.locator('.calculation-status')
  await expect(status).toHaveAttribute('data-phase', 'current')
  const summary = page.locator('summary').filter({ hasText: 'Important assumptions' })
  await summary.click()
  const emergencyCash = page.locator('.assumption-list').getByText(
    'Emergency cash is kept aside and is never used for retirement spending or the retirement cash reserve.',
    { exact: true },
  )
  await expect(emergencyCash).toBeVisible()

  await page.getByRole('radio', { name: 'Renting', exact: true }).check()
  await expect(status).toHaveAttribute('data-phase', 'calculating')
  await expect(emergencyCash).toBeVisible()

  await resolveNoFireResult(page)
  await expect(status).toHaveAttribute('data-phase', 'current')
  await expect(emergencyCash).toHaveCount(0)
})

for (const width of [1440, 768]) {
  test(`shows applicable mortgage and debt recycling assumptions at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await openFirePlanner(page)
    const status = page.locator('.calculation-status')
    await expect(status).toHaveAttribute('data-phase', 'current')
    const summary = page.locator('summary').filter({ hasText: 'Important assumptions' })
    const assumptions = page.locator('.assumption-list')
    const emergencyCash = assumptions.getByText(
      'Emergency cash is kept aside and is never used for retirement spending or the retirement cash reserve.',
      { exact: true },
    )
    const debtRecycling = assumptions.getByText(
      'Debt recycling assumes the recycled borrowing is kept in separate loan splits used only for the modelled investments. The offset reduces interest on private debt first, and on deductible debt only once private debt is fully offset.',
      { exact: true },
    )

    await expect(assumptions).toBeHidden()
    await summary.focus()
    await expect(summary).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(emergencyCash).toBeVisible()
    await expect(debtRecycling).toHaveCount(0)

    await page.getByRole('button', { name: /Your plan/ }).click()
    await page.getByRole('radiogroup', { name: 'Debt recycling', exact: true }).getByRole('radio', { name: 'On' }).check()
    await waitForRecalculation(page)
    await expect(emergencyCash).toBeVisible()
    await expect(debtRecycling).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)

    await page.getByRole('button', { name: /Household/ }).click()
    await page.getByRole('radio', { name: 'Renting', exact: true }).check()
    await waitForRecalculation(page)
    await expect(assumptions).toBeVisible()
    await expect(emergencyCash).toHaveCount(0)
    await expect(debtRecycling).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  })
}

for (const width of [1440, 390]) {
  test(`shows current ages and the plan end in Household at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.clock.setFixedTime(new Date('2026-08-01T12:00:00'))
    await openFirePlanner(page)
    await expect(page.getByText('Results up to date', { exact: true })).toBeVisible()

    const details = page.locator('dl[aria-label="Household details"]')
    await expect(details.locator('dt')).toHaveText(['You', 'Partner', 'Plan ends'])
    await expect(details.locator('dd')).toHaveText(['Age 41', 'Age 39', 'Apr 2079'])
    await expect(details).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)

    const single = page.getByRole('radio', { name: 'Single', exact: true })
    await page.getByRole('radio', { name: 'Couple', exact: true }).focus()
    await page.keyboard.press('ArrowLeft')
    await expect(single).toBeFocused()
    await expect(single).toBeChecked()
    await expect(details.locator('dt')).toHaveText(['You', 'Plan ends'])
    await expect(page.getByText('Results up to date', { exact: true })).toBeVisible()
    await expect(details.locator('dd')).toHaveText(['Age 41', 'Nov 2076'])
  })
}

test('hides the plan end in Household while the result is not current', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-08-01T12:00:00'))
  await openFirePlanner(page)
  await expect(page.getByText('Results up to date', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /Income & super/ }).click()
  await page.getByLabel('Date of birth').first().fill('2027-01-01')
  await page.getByRole('button', { name: /Household/ }).click()
  const details = page.locator('dl[aria-label="Household details"]')
  await expect(details.locator('dt')).toHaveText(['You', 'Partner'])
  await expect(details.locator('dd')).toHaveText(['Not available', 'Age 39'])
})

test('provides a restrained product Home and preserves the FIRE draft across navigation', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Available calculators' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'How the FIRE calculation works' })).toBeVisible()
  await expect(page.getByText('The calculator projects your household month by month using the income, spending, investments, super, mortgage and assumptions you enter. It tracks the period before each person can access super, then continues through retirement to the plan-through age and ending balance you choose.', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Debt Recycling', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Open FIRE Planner' }).click()
  await expect(page.getByRole('heading', { name: 'How the FIRE calculation works' })).toHaveCount(0)
  await page.getByRole('button', { name: /Investments/ }).click()
  await page.getByRole('textbox', { name: 'Investments outside super', exact: true }).fill('123456')
  await waitForRecalculation(page)
  await page.locator('.product-nav--desktop').getByRole('button', { name: 'Home' }).click()
  await page.locator('.product-nav--desktop').getByRole('button', { name: 'FIRE Planner' }).click()
  await page.getByRole('button', { name: /Investments/ }).click()
  await expect(page.getByRole('textbox', { name: 'Investments outside super', exact: true })).toHaveValue('123456')
})

for (const width of [1440, 768, 375]) {
  test('shows native no-FIRE disclosure markers at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await mockFireWorkerClient(page)
    await openFirePlanner(page)
    await resolveNoFireResult(page, true)

    const results = page.locator('.results-panel')
    await expect(results.getByRole('heading', { name: 'No FIRE date found' })).toBeVisible()
    await expect(results.locator('.about-estimates > p').first()).toHaveText(presentValueSentence)
    for (const name of ['Needs attention', 'Important assumptions', 'Government values used']) {
      const summary = results.locator('summary').filter({ hasText: name })
      await expect(summary).toHaveCSS('display', 'list-item')
      await summary.press('Enter')
      await expect(summary.locator('..')).toHaveJSProperty('open', true)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  })
}

for (const width of [1440, 768]) {
  test('follows the FIRE header methodology button at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await openFirePlanner(page)
    await expect(page.getByText('Results up to date', { exact: true })).toBeVisible({ timeout: 15_000 })

    const methodologyButton = page.getByRole('button', { name: 'How the calculation works', exact: true })
    await expect(methodologyButton).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await methodologyButton.press('Enter')
    await expect(page.locator('#fire-methodology')).toBeFocused()
    await expect(page.getByRole('heading', { name: 'How the FIRE calculation works' })).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await expect(page.getByRole('heading', { name: 'Available calculators' })).toBeVisible()
    await expect(page.locator('.results-panel')).toHaveCount(0)

    await page.getByRole('button', { name: 'Open Debt Recycling' }).click()
    const metadata = page.locator('.dr-results__header .result-meta')
    await expect(metadata).toHaveText(/As at \d{1,2} [A-Z][a-z]{2,3} \d{4} · Calculator version 2026\.12\.1/)
    expect(await metadata.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(
      await metadata.evaluate((element) => element.clientWidth),
    )
  })
}

test('renders the approved result order and inspectable chart decompositions', async ({ page }) => {
  await openFirePlanner(page)
  await expect(page.getByText('Results up to date', { exact: true })).toBeVisible()
  await expect(page.locator('.product-header')).not.toContainText('Results up to date')
  await expect(page.locator('.results-panel')).toContainText(/As at \d{1,2} [A-Z][a-z]{2,3} \d{4}/)
  await expect(page.locator('body')).not.toContainText('Model current')
  expect(await page.locator('.results-panel h2, .results-panel h3, .important-assumptions > details > summary').allTextContents()).toEqual([
    'Financial independence',
    'About these estimates',
    'Investments needed when you retire',
    'Retirement funding after super becomes available',
    'Retirement assets',
    'Retirement funding',
    'Sequence risk',
    'Super access',
    'Later-life outlook',
    'Planning context',
    'Export',
    'Important assumptions',
    'Government values used',
    'Income tax',
    'Medicare levy',
    'Super rules',
    'Age Pension',
    'Help keep Ocker Calcs free',
  ])
  const immediateRetirementContext = page.locator('.planning-context .result-basis > span').filter({ hasText: 'Investments needed to retire today' })
  await expect(immediateRetirementContext).toHaveCount(1)
  await expect(immediateRetirementContext).toBeVisible()
  await expect(page.getByText('Core accessible investments required if retirement began today, before any selected retirement cash reserve.', { exact: true })).toBeVisible()
  await expect(page.getByText('This is not your current shortfall.')).toHaveCount(0)
  await expect(page.getByText('Projected super and other investments are more than the later years need.', { exact: true })).toBeVisible()
  await expect(page.getByText("This surplus can't be spent before super can be withdrawn, so it doesn't reduce the investments needed when you retire.", { exact: true })).toBeVisible()
  await expect(page.locator('.results-panel')).not.toContainText('Amount to leave at the end')
  await expect(page.locator('.results-panel')).not.toContainText('Plan runs until')
  await expect(page.locator('.results-panel')).not.toContainText('How this total adds up')
  await expect(page.locator('.results-panel')).not.toContainText('How this is calculated')

  const hierarchy = await page.locator('.results-panel').evaluate((panel) => {
    const targets: Array<[string, string]> = [
      ['.fire-result__label', 'Estimated retirement date'],
      ['h3', 'About these estimates'],
      ['h3', 'Investments needed when you retire'],
      ['h3', 'Retirement funding after super becomes available'],
      ['h3', 'Retirement assets'],
      ['h3', 'Retirement funding'],
      ['h3', 'Sequence risk'],
      ['h3', 'Super access'],
      ['h3', 'Later-life outlook'],
      ['h3', 'Planning context'],
      ['.result-basis > span', 'Investments needed to retire today'],
      ['h3', 'Export'],
      ['.important-assumptions summary', 'Important assumptions'],
      ['.important-assumptions summary', 'Government values used'],
      ['.results-foot button', 'How the calculators have been checked'],
    ]
    const descendants = Array.from(panel.querySelectorAll('*'))
    return targets.map(([selector, label]) => descendants.findIndex((element) => {
      const text = (element.textContent ?? '').trim()
      return element.matches(selector) && (selector === '.result-basis > span' ? text.startsWith(label) : text === label)
    }))
  })
  expect(hierarchy.every((position) => position >= 0)).toBe(true)
  expect(hierarchy).toEqual([...hierarchy].sort((a, b) => a - b))

  await page.getByRole('button', { name: /Returns & horizon/ }).click()
  await expect(page.getByLabel('Amount to leave at the end')).toBeVisible()

  const assets = page.locator('.result-chart').filter({ hasText: 'Retirement assets' })
  await assets.getByLabel('Inspect month').fill('0')
  await expect(assets.locator('.chart-tooltip')).toContainText('Assets available to spend')

  const funding = page.locator('.result-chart').filter({ hasText: 'Retirement funding' })
  await funding.getByLabel('Inspect month').fill('0')
  const fundingTooltip = funding.locator('.chart-tooltip')
  await expect(fundingTooltip).toContainText('Total household spending')
  await expect(fundingTooltip).toContainText('Living expenses')
  await expect(fundingTooltip).toContainText('Mortgage')
  await expect(fundingTooltip).toContainText('Withdrawn from investments')
})

test('edits the retirement reserve and exposes accessible Sequence risk details', async ({ page }) => {
  await openFirePlanner(page)
  await expect(page.getByText('Results up to date', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /Your plan/ }).click()
  const reserve = page.getByLabel('Reserve duration')
  await expect(reserve).toHaveValue('0')
  await expect(page.getByText('months of retirement spending')).toBeVisible()
  await reserve.fill('12')
  await waitForRecalculation(page)

  const outcome = page.locator('.fire-result')
  await expect(outcome.getByText('Estimated retirement date')).toBeVisible()
  await expect(outcome.getByText(/Financially independent from —/)).toBeVisible()
  await expect(outcome.getByText(/Retirement plan ready from —/)).toBeVisible()

  const sequence = page.locator('.sequence-risk')
  await expect(sequence.getByRole('heading', { name: 'Sequence risk' })).toBeVisible()
  await expect(sequence.locator('.sequence-risk__scenario summary')).toHaveText([
    /Expected returns/,
    /Early downturn \(−10%, 0%\)/,
    /Market crash \(−40%\)/,
    /Extended downturn \(−13%, −17%, −20%\)/,
  ])
  for (const display of await sequence.locator('.sequence-risk__scenario > summary').evaluateAll((summaries) => summaries.map((summary) => getComputedStyle(summary).display))) {
    expect(display).toBe('list-item')
  }
  await sequence.locator('.sequence-risk__scenario summary').first().focus()
  await page.keyboard.press('Enter')
  await expect(sequence.getByText('Retirement cash used').first()).toBeVisible()
  await expect(sequence.getByText('How these stress tests work')).toHaveCount(0)
  await expect(sequence).not.toContainText(/used (first )?(only )?during negative-return/i)
  await expect(sequence).toContainText('Retirement cash reserve')
  await expect(sequence).not.toContainText(/ of .* target/)
  await expect(page.locator('.result-chart h3')).toHaveText([
    'Retirement assets',
    'Retirement funding',
  ])
  const assets = page.locator('.result-chart').filter({ hasText: 'Retirement assets' })
  await expect(assets.locator('.chart-tooltip')).toContainText('Retirement cash reserve')
  await expect(assets.locator('.chart-tooltip')).toContainText('Emergency cash kept aside')

  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await expect(page.locator('.section-nav__overflow')).toBeVisible()
})

test('keeps routine mortgage inputs visible and segmented choices geometrically consistent', async ({ page }) => {
  await openFirePlanner(page)
  const householdSegments = page.locator('.household-form .segmented-control').first().locator('label > span')
  const heights = await householdSegments.evaluateAll((segments) => segments.map((segment) => segment.getBoundingClientRect().height))
  expect(new Set(heights.map((height) => Math.round(height))).size).toBe(1)
  await householdSegments.last().click()
  await expect(householdSegments.last()).toHaveCSS('background-color', 'rgb(234, 240, 246)')
  const yourHome = page.getByRole('group', { name: 'Your home' })
  for (const [width, height] of [[1440, 900], [768, 900]]) {
    await page.setViewportSize({ width, height })
    const homeSegments = await yourHome.locator('label > span').evaluateAll((segments) =>
      segments.map((segment) => Math.round(segment.getBoundingClientRect().top)),
    )
    expect(new Set(homeSegments).size).toBe(1)
    const withMortgage = yourHome.getByRole('radio', { name: 'Own with a mortgage' })
    const renting = yourHome.getByRole('radio', { name: 'Renting' })
    const outright = yourHome.getByRole('radio', { name: 'Own outright' })
    await expect(withMortgage).toBeChecked()
    await withMortgage.focus()
    await page.keyboard.press('ArrowLeft')
    await expect(renting).toBeFocused()
    await expect(renting).toBeChecked()
    await expect(renting.locator('xpath=following-sibling::span')).toHaveCSS('outline-style', 'solid')
    await outright.check()
    await expect(outright).toBeChecked()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    await withMortgage.check()

    await page.getByRole('button', { name: 'Mortgage', exact: true }).click()
    const rate = page.getByLabel('Interest rate', { exact: true })
    const display = rate.locator('..').locator('.numeric-control__display')
    const fees = page.getByLabel('Mortgage fees per year')
    await expect(fees).toBeVisible()
    await expect(fees).toHaveAccessibleDescription('dollars Yearly fees charged on the loan, such as a package fee.')
    await expect(display).toBeVisible()
    await expect(display).toHaveText('6.20')
    await rate.focus()
    await expect(rate).toHaveValue('6.2')
    await expect(display).toHaveCount(0)
    await page.keyboard.press('Tab')
    await expect(fees).toBeFocused()
    await expect(display).toHaveText('6.20')
    await expect(page.getByLabel('Cash currently in offset')).toBeVisible()
    await expect(page.getByLabel('Emergency cash kept aside')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    await page.getByRole('button', { name: 'Household', exact: true }).click()
  }
})

for (const width of [1440, 390]) {
  test(`shows mortgage inputs only when Your home has a mortgage at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await openFirePlanner(page)
    await expect(page.getByText('Results up to date', { exact: true })).toBeVisible()

    const navigation = page.getByRole('navigation', { name: 'Calculator sections' })
    const steps = navigation.locator('.section-nav__number')
    const mortgage = navigation.getByRole('button', { name: 'Mortgage', exact: true })
    const household = navigation.getByRole('button', { name: 'Household', exact: true })
    const yourHome = page.getByRole('group', { name: 'Your home' })
    const balance = page.getByLabel('Current mortgage balance')
    const plan = navigation.getByRole('button', { name: 'Your plan', exact: true })
    const checkNavigation = async (modelsMortgage: boolean) => {
      if (modelsMortgage) {
        await expect(mortgage).toBeVisible()
      } else {
        await expect(mortgage).toHaveCount(0)
      }
      await expect(steps).toHaveText(modelsMortgage
        ? ['1', '2', '3', '4', '5', '6', '7']
        : ['1', '2', '3', '4', '5', '6'])
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    }

    await checkNavigation(true)
    await yourHome.getByRole('radio', { name: 'Renting' }).check()
    await waitForRecalculation(page)
    await checkNavigation(false)
    await plan.click()
    await expect(page.getByRole('group', { name: 'While working' })).toHaveCount(0)
    await expect(page.getByRole('group', { name: 'At retirement' })).toHaveCount(0)

    await household.click()
    await yourHome.getByRole('radio', { name: 'Own with a mortgage' }).check()
    await checkNavigation(true)
    await mortgage.click()
    await expect(balance).toHaveValue('460000')

    await household.click()
    await yourHome.getByRole('radio', { name: 'Own outright' }).check()
    await checkNavigation(false)
    await expect(balance).toHaveCount(0)

    await yourHome.getByRole('radio', { name: 'Own with a mortgage' }).check()
    await mortgage.click()
    await expect(balance).toHaveValue('460000')
    await household.click()
    await yourHome.getByRole('radio', { name: 'Renting' }).check()
    await expect(household).toHaveAttribute('aria-current', 'step')
    await checkNavigation(false)
    await expect(balance).toHaveCount(0)
    await expect(page.getByText('Results up to date', { exact: true })).toBeVisible({ timeout: 15_000 })
  })
}

test('never calculates or presents a restored invalid draft as current', async ({ page }) => {
  await openFirePlanner(page)
  await page.getByRole('button', { name: /Mortgage/ }).click()
  await page.getByLabel('Current mortgage balance').fill('500000')
  await page.getByLabel('Cash currently in offset').fill('1')
  await page.getByLabel('Emergency cash kept aside').fill('75000')
  await page.waitForTimeout(500)
  await reloadFirePlanner(page)
  await expect(page.getByText('Check inputs', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /Mortgage/ }).click()
  await expect(page.getByLabel('Cash currently in offset')).toHaveValue('1')
  await expect(page.getByLabel('Emergency cash kept aside')).toHaveValue('75000')
  await expect(page.getByText('Results up to date', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Results unavailable' })).toBeVisible()
  await expect(page.getByText('Correct the highlighted inputs to see results.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Financial independence' })).toHaveCount(0)
})

test('latest rapid edit controls the consequential result', async ({ page }) => {
  await openFirePlanner(page)
  await page.getByRole('button', { name: /Investments/ }).click()
  const investments = page.getByRole('textbox', { name: 'Investments outside super', exact: true })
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
  await openFirePlanner(page)
  await page.getByRole('button', { name: /Mortgage/ }).click()
  await page.getByLabel('Current mortgage balance').fill('500000')
  await page.getByLabel('Cash currently in offset').fill('100000')
  await page.getByLabel('Emergency cash kept aside').fill('25000')
  await waitForRecalculation(page)

  const total = page.locator('.capital-summary > .capital-breakdown .capital-breakdown__total dd')
  const continueTotal = await total.textContent()
  await expect(page.locator('.results-panel').getByRole('heading', { name: 'Mortgage when you retire' })).toHaveCount(0)
  await expect(page.locator('.capital-summary > .capital-breakdown')).toContainText('To cover mortgage costs until super is available')
  await expect(page.getByText('While working', { exact: true })).toHaveCount(0)
  await expect(page.getByText('At retirement', { exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: /Your plan/ }).click()
  await expect(total).toHaveText(continueTotal!)
  await page.getByLabel('Pay off', { exact: true }).check()
  await waitForRecalculation(page)
  await expect(total).not.toHaveText(continueTotal!)
  await expect(page.getByLabel('Pay off', { exact: true })).toBeChecked()
})

test('integrates FIRE DR controls, opening gain, result metric, and exact displayed totals responsively', async ({ page }) => {
  test.setTimeout(60_000)
  await openFirePlanner(page)
  await page.getByRole('button', { name: /Mortgage/ }).click()
  await expect(page.getByText('While working', { exact: true })).toHaveCount(0)
  await expect(page.getByText('At retirement', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: /Your plan/ }).click()
  await expect(page.getByText('While working', { exact: true })).toBeVisible()
  await expect(page.getByText('At retirement', { exact: true })).toBeVisible()

  const debtRecycling = page.getByRole('radiogroup', { name: 'Debt recycling' })
  const prioritiseOffset = page.getByRole('radiogroup', { name: 'Prioritise offset' })
  await expect(page.getByLabel('Current deductible debt')).toHaveCount(0)
  await debtRecycling.getByLabel('On').check()
  await expect(page.getByLabel('Current deductible debt')).toBeVisible()
  await expect(page.getByLabel('Current debt-recycled investments')).toBeVisible()
  await expect(page.getByRole('radiogroup', { name: 'Debt-recycled investments owner' })).toBeVisible()
  await expect(prioritiseOffset.getByLabel('On')).toBeDisabled()

  await page.getByLabel('Current debt-recycled investments').fill('100000')
  await page.getByLabel('Current deductible debt').fill('100000')
  await page.getByRole('radiogroup', { name: 'Debt-recycled investments owner' }).getByLabel('Partner').check()
  await page.getByLabel('Pay off', { exact: true }).check()
  await waitForRecalculation(page)
  await expect(page.getByText('Estimated tax benefit from deductible interest')).toBeVisible()

  await page.getByRole('button', { name: /Investments/ }).click()
  await page.locator('.investments-opening-gain > summary').click()
  await page.getByLabel('Current unrealised capital gain').fill('50000')
  await waitForRecalculation(page)
  await expect(page.getByLabel('Current unrealised capital gain')).toHaveValue('50000')
  const mainBreakdown = page.locator('.capital-summary > .capital-breakdown')
  await expect(mainBreakdown).not.toContainText('Projection and tax adjustment')

  const displayed = await mainBreakdown.evaluate((breakdown) => {
    const parse = (value: string) => Number(value.replace(/[^0-9-]/g, ''))
    const rows = Array.from(breakdown.querySelectorAll(':scope > div:not(.capital-breakdown__total) dd'))
      .map((element) => parse(element.textContent ?? ''))
    const total = parse(breakdown.querySelector('.capital-breakdown__total dd')?.textContent ?? '')
    return { rowSum: rows.reduce((sum, value) => sum + value, 0), total }
  })
  expect(displayed.rowSum).toBe(displayed.total)

  await page.setViewportSize({ width: 480, height: 900 })
  await page.getByRole('button', { name: /Mortgage/ }).click()
  await expect(page.getByLabel('Current deductible debt')).toHaveCount(0)
  await page.getByRole('button', { name: /Your plan/ }).click()
  await expect(page.getByRole('radiogroup', { name: 'Debt-recycled investments owner' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)

  await debtRecycling.getByLabel('Off').check()
  await prioritiseOffset.getByLabel('On').check()
  await waitForRecalculation(page)
  await expect(page.getByLabel('Current deductible debt')).toHaveCount(0)
  await expect(page.getByText('Estimated tax benefit from deductible interest')).toHaveCount(0)
})

test('discloses active warnings and government-rule provenance without a compliance claim', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-08-01T12:00:00'))
  await page.setViewportSize({ width: 1440, height: 900 })
  await openFirePlanner(page)
  await expect(page.getByText('Results up to date', { exact: true })).toBeVisible()
  const assumptions = page.locator('.important-assumptions')
  const provenance = assumptions.locator('.rule-provenance')
  const summary = provenance.getByText('Government values used', { exact: true })
  await summary.focus()
  await summary.press('Enter')
  const maximumRate = provenance.getByText('Maximum Age Pension rate: Estimated using an approximation from 20 Mar 2027, using your Inflation assumption. Rounding: unrounded.', { exact: true })
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 })
    for (const name of ['Income tax', 'Medicare levy', 'Super rules', 'Age Pension']) {
      await expect(provenance.getByRole('heading', { name, exact: true })).toBeVisible()
    }
    const links = provenance.getByRole('link', { name: 'Source', exact: true })
    await expect(links).toHaveCount(6)
    for (const link of await links.all()) {
      await expect(link).toHaveAttribute('target', '_blank')
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    }
    const laterTaxValues = provenance.getByText('Show values', { exact: true }).first()
    const laterTaxTable = provenance.getByRole('cell', { name: '14%', exact: true })
    await expect(laterTaxTable).toBeHidden()
    await laterTaxValues.focus()
    await laterTaxValues.press('Enter')
    await expect(laterTaxTable).toBeVisible()
    await laterTaxValues.press('Enter')
    await expect(laterTaxTable).toBeHidden()
    await expect(provenance).not.toContainText(/At plan end|residentRates/)
    await expect(maximumRate).toBeVisible()
    await expect(provenance).not.toContainText('Known legislated value')
    expect(await provenance.evaluate((detail) => detail.scrollWidth <= detail.clientWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await summary.click()
  await assumptions.locator('summary').first().click()
  await expect(assumptions).toContainText('Some minimum-rate CGT exemptions are not modelled')
  await page.getByRole('button', { name: /Income & super/ }).click()
  await page.getByLabel('Current super balance').first().fill('3200000')
  await waitForRecalculation(page)

  await expect(assumptions.locator('summary').first()).toContainText('Important assumptions')
  await expect(assumptions).toContainText('Tax on large super balances is not included')
  await expect(page.locator('body')).not.toContainText(/ASIC (approved|approval|compliant|compliance)/i)
  await expect(page.locator('body')).not.toContainText(/DIV296_NOT_MODELLED|CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED|statutory_indexation|hold_nominal|legislated_schedule|\bv1\b|\bsolver\b|\bPV\b/i)
})

test('edits one ownership share and exposes the revised return assumptions progressively', async ({ page }) => {
  await openFirePlanner(page)
  await page.getByRole('button', { name: /Investments/ }).click()
  const ownership = page.getByLabel('Your share of investments outside super')
  await expect(ownership).toHaveValue('50')
  await ownership.fill('60')
  await expect(page.getByText('Partner share', { exact: true }).locator('..')).toContainText('40%')
  await waitForRecalculation(page)
  await page.getByRole('button', { name: /Household/ }).click()
  await page.getByLabel('Single').check()
  await page.getByRole('button', { name: /Investments/ }).click()
  await expect(page.getByLabel('Your share of investments outside super')).toHaveCount(0)

  await page.getByRole('button', { name: /Returns & horizon/ }).click()
  await expect(page.getByLabel('Investment return outside super')).toBeVisible()
  await page.getByLabel('Investment return outside super').fill('6.25')
  await waitForRecalculation(page)
  await expect(page.getByLabel('Super investment return')).toBeVisible()
  const incomeShare = page.getByLabel('Income share of investment return')
  const capitalGrowth = page.getByText('Capital growth', { exact: true }).locator('..')
  const franking = page.getByLabel('Franking credits relative to distributions')
  const advanced = page.locator('summary').filter({ hasText: /^Advanced$/ })
  for (const width of [1440, 768]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(incomeShare).toBeHidden()
    await expect(capitalGrowth).toBeHidden()
    await expect(franking).toBeHidden()
    await advanced.focus()
    await page.keyboard.press('Enter')
    await expect(incomeShare).toBeVisible()
    await expect(incomeShare).toHaveValue('35')
    await expect(capitalGrowth).toBeVisible()
    await expect(capitalGrowth).toContainText('65%')
    await expect(franking).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(incomeShare).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(franking).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    await advanced.click()
  }
  await expect(page.getByText(/Super return before retirement|Super return after retirement/)).toHaveCount(0)
})

for (const width of [1440, 390]) {
  test(`recalculates and saves the future investments owner at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await openFirePlanner(page)
    await expect(page.getByText('Results up to date', { exact: true })).toBeVisible()

    const investments = page.getByRole('button', { name: 'Investments', exact: true })
    await investments.click()
    const owner = page.getByRole('group', { name: 'Owner of future investments outside super' })
    const joint = owner.getByRole('radio', { name: 'Joint 50/50' })
    const partner = owner.getByRole('radio', { name: 'Partner' })
    await expect(owner).toHaveAccessibleDescription('Used for new investments from here on. Debt-recycled investments use the separate owner in Your plan.')
    await expect(owner.getByRole('radio', { name: 'You' })).toBeVisible()
    await expect(joint).toBeChecked()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)

    await page.getByLabel('Your share of investments outside super').focus()
    await page.keyboard.press('Tab')
    await expect(joint).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await expect(partner).toBeChecked()
    await waitForRecalculation(page)
    await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible()

    await reloadFirePlanner(page)
    await investments.click()
    await expect(partner).toBeChecked()
  })
}

test('keeps a pre-v6 saved draft until the first edit and the notice until dismissed', async ({ page }) => {
  const key = 'fire-calculator:scenario'
  const savedDraft = '{"version":5,"draft":{"nonSuperBalance":"987654"}}'
  const noticeText = "Your saved scenario is from an earlier version of the calculator and can't be restored. The example scenario is shown instead."
  await page.addInitScript(({ key, savedDraft }) => localStorage.setItem(key, savedDraft), { key, savedDraft })

  await openFirePlanner(page)
  const notice = page.getByLabel(noticeText, { exact: true })
  await expect(notice.getByText(noticeText, { exact: true })).toBeVisible()
  await expect(page.getByText('Example figures', { exact: true })).toBeVisible()
  await expect(page.getByText('Results up to date', { exact: true })).toBeVisible()
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe(savedDraft)

  await page.getByRole('button', { name: /Investments/ }).click()
  const investments = page.getByRole('textbox', { name: 'Investments outside super', exact: true })
  await expect(investments).toHaveValue('420000')
  await investments.fill('123456')
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).version, key)).toBe(11)
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible()
  await expect(notice).toBeVisible()
  await notice.getByRole('button', { name: 'Dismiss' }).click()
  await expect(notice).toHaveCount(0)
})

test.describe('FIRE Planner saved drafts', () => {
  const unrestoredText = "Your saved scenario couldn't be restored. The example scenario is shown instead."
  const undeletedText = "Your saved scenario couldn't be deleted from this device."
  const resetConfirmation = 'Reset the calculator to the example figures? This deletes the FIRE Planner scenario saved on this device.'

  const footerLabel = (page: Page) => page.locator('.app-footer > span')
  const readSaved = (page: Page) => page.evaluate((key) => localStorage.getItem(key), CALCULATOR_STORAGE_KEY)

  async function editInvestments(page: Page): Promise<void> {
    await page.getByRole('button', { name: /Investments/ }).click()
    await page.getByRole('textbox', { name: 'Investments outside super', exact: true }).fill('123456')
  }

  async function resetFirePlanner(page: Page): Promise<string> {
    const confirmation = page.waitForEvent('dialog').then(async (dialog) => {
      const message = dialog.message()
      await dialog.accept()
      return message
    })
    await page.getByRole('button', { name: 'Reset calculator to example figures' }).click()
    return confirmation
  }

  for (const [description, seed] of [
    ['corrupt JSON', '{bad'],
    ['an unknown schema version', '{"version":12,"draft":{}}'],
    ['an invalid ownership field', 'invalidOwnership'],
    ['a missing contribution mode', 'missingMode'],
    ['an unknown contribution mode', 'unknownMode'],
  ] as const) {
    test(`preserves ${description} until the first edit and keeps the notice until dismissed`, async ({ page }) => {
      await openFirePlanner(page)
      if (!seed.startsWith('{')) {
        await editInvestments(page)
        await expect.poll(() => readSaved(page)).not.toBeNull()
      }
      const storedSeed = await page.evaluate(({ key, seed }) => {
        let value: string = seed
        if (!seed.startsWith('{')) {
          const saved = JSON.parse(localStorage.getItem(key)!)
          if (seed === 'invalidOwnership') saved.draft.nonSuperOwnershipShareForPrimaryPerson = 50
          if (seed === 'missingMode') delete saved.draft.people[1].extraContributionMode
          if (seed === 'unknownMode') saved.draft.people[1].extraContributionMode = 'unknown'
          value = JSON.stringify(saved)
        }
        localStorage.setItem(key, value)
        return value
      }, { key: CALCULATOR_STORAGE_KEY, seed })
      await reloadFirePlanner(page)

      const notice = page.getByRole('complementary', { name: unrestoredText, exact: true })
      await expect(notice.getByText(unrestoredText, { exact: true })).toBeVisible()
      await expect(footerLabel(page)).toHaveText('Example figures')
      await expect(page.getByText('Example figures are shown.', { exact: true })).toBeVisible()
      await expect(page.getByText('Results up to date', { exact: true })).toBeVisible({ timeout: 15_000 })
      expect(await readSaved(page)).toBe(storedSeed)

      await editInvestments(page)
      await expect(footerLabel(page)).toHaveText('Saved on this device')
      const saved = JSON.parse((await readSaved(page))!)
      expect(saved.version).toBe(11)
      expect(saved.draft.nonSuperBalance).toBe('123456')
      expect(saved.draft.nonSuperOwnershipShareForPrimaryPerson).toEqual(expect.any(String))
      await expect(page.getByText('Example figures are shown.', { exact: true })).toHaveCount(0)
      await expect(notice).toBeVisible()
      await notice.getByRole('button', { name: 'Dismiss', exact: true }).click()
      await expect(notice).toHaveCount(0)
    })
  }

  test('shows the untouched example and leaves storage empty', async ({ page }) => {
    await openFirePlanner(page)
    await expect(footerLabel(page)).toHaveText('Example figures')
    await expect(page.getByText('Results up to date', { exact: true })).toBeVisible({ timeout: 15_000 })
    expect(await readSaved(page)).toBeNull()
  })

  test('labels a restored v11 draft as saved before any edit', async ({ page }) => {
    await openFirePlanner(page)
    await editInvestments(page)
    await expect.poll(() => readSaved(page)).not.toBeNull()
    expect(JSON.parse((await readSaved(page))!).version).toBe(11)
    await reloadFirePlanner(page)

    await expect(footerLabel(page)).toHaveText('Saved on this device')
    await expect(page.locator('aside.migration-notice')).toHaveCount(0)
    await page.getByRole('button', { name: /Investments/ }).click()
    await expect(page.getByRole('textbox', { name: 'Investments outside super', exact: true })).toHaveValue('123456')
  })

  test('calculates when localStorage access throws and labels edits as unsaved', async ({ page }) => {
    const pageErrors: Error[] = []
    page.on('pageerror', (error) => pageErrors.push(error))
    await blockStorage(page)
    await openFirePlanner(page)
    await expect(page.getByText('Results up to date', { exact: true })).toBeVisible({ timeout: 15_000 })
    await expect(footerLabel(page)).toHaveText('Example figures')
    await editInvestments(page)
    await expect(footerLabel(page)).toHaveText('Not saved on this device')
    await expect(page.getByText('Saved on this device', { exact: true })).toHaveCount(0)
    expect(pageErrors).toEqual([])
  })

  test('labels edits as unsaved when setItem throws', async ({ page }) => {
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => { throw new DOMException('Storage is full', 'QuotaExceededError') }
    })
    await openFirePlanner(page)
    await editInvestments(page)
    await expect(footerLabel(page)).toHaveText('Not saved on this device')
  })

  test('uses the session as-of date when restoring a v11 draft', async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 11, 1, 10))
    await openFirePlanner(page)
    await editInvestments(page)
    await expect.poll(() => readSaved(page)).not.toBeNull()
    await page.evaluate((key) => {
      const saved = JSON.parse(localStorage.getItem(key)!)
      saved.draft.asOfDate = '2020-01-01'
      localStorage.setItem(key, JSON.stringify(saved))
    }, CALCULATOR_STORAGE_KEY)
    await reloadFirePlanner(page)

    await expect(footerLabel(page)).toHaveText('Saved on this device')
    await expect(page.locator('.result-meta > p').first()).toHaveText('As at 1 Dec 2026 · Calculator version 2026.12.1', { timeout: 15_000 })
  })

  test('removes the saved draft when reset is confirmed', async ({ page }) => {
    await openFirePlanner(page)
    await editInvestments(page)
    await expect.poll(() => readSaved(page)).not.toBeNull()
    expect(await resetFirePlanner(page)).toBe(resetConfirmation)

    expect(await readSaved(page)).toBeNull()
    await reloadFirePlanner(page)
    await expect(footerLabel(page)).toHaveText('Example figures')
  })

  test('restores the example and reports a failed deletion on reset', async ({ page }) => {
    await openFirePlanner(page)
    await editInvestments(page)
    await expect.poll(() => readSaved(page)).not.toBeNull()
    const saved = await readSaved(page)
    await page.evaluate(() => {
      const removeItem = Storage.prototype.removeItem
      Storage.prototype.removeItem = () => {
        Storage.prototype.removeItem = removeItem
        throw new DOMException('Cannot remove saved draft', 'SecurityError')
      }
    })
    await resetFirePlanner(page)

    await expect(footerLabel(page)).toHaveText('Example figures')
    await expect(page.getByText('Example figures are shown.', { exact: true })).toBeVisible()
    const notice = page.getByRole('complementary', { name: undeletedText, exact: true })
    await expect(notice.getByText(undeletedText, { exact: true })).toBeVisible()
    expect(await readSaved(page)).toBe(saved)
    await page.getByRole('button', { name: /Investments/ }).click()
    await expect(page.getByRole('textbox', { name: 'Investments outside super', exact: true })).toHaveValue('420000')

    await resetFirePlanner(page)
    await expect(notice).toHaveCount(0)
    expect(await readSaved(page)).toBeNull()
  })
})

test('keeps the investment-return migration notice until it is acknowledged', async ({ page }) => {
  await openFirePlanner(page)
  await page.getByRole('button', { name: /Investments/ }).click()
  await page.getByRole('textbox', { name: 'Investments outside super', exact: true }).fill('123456')
  await waitForRecalculation(page)
  await page.evaluate(() => {
    const key = 'fire-calculator:scenario'
    const current = JSON.parse(localStorage.getItem(key)!)
    const { nonSuperNominalReturnAfterFeesBeforeTax, superNominalReturnAfterFeesBeforeTax, incomeReturnShare: _incomeReturnShare, frankingCreditRate: _frankingCreditRate, ...other } = current.draft.assumptions
    current.version = 6
    current.draft.homeownership = current.draft.yourHome === 'renting' ? 'nonHomeowner' : 'homeowner'
    delete current.draft.yourHome
    delete current.draft.nonSuperFutureAdditionsOwner
    current.draft.assumptions = { ...other, nonSuperNominalReturnAfterTaxFees: nonSuperNominalReturnAfterFeesBeforeTax, superAccumulationNominalReturnAfterTaxFees: superNominalReturnAfterFeesBeforeTax, superRetirementNominalReturnAfterTaxFees: superNominalReturnAfterFeesBeforeTax }
    delete current.uiMeta
    localStorage.setItem(key, JSON.stringify(current))
  })
  await reloadFirePlanner(page)
  const notice = page.getByLabel('Investment return assumptions updated')
  await expect(notice).toBeVisible()
  await reloadFirePlanner(page)
  await expect(notice).toBeVisible()
  await notice.getByRole('button', { name: 'Dismiss' }).click()
  await reloadFirePlanner(page)
  await expect(notice).toHaveCount(0)
})

test('uses one household Division 293 source and public contribution wording', async ({ page }) => {
  await openFirePlanner(page)
  await page.getByRole('button', { name: /Your plan/ }).click()
  await expect(page.getByText('Maximum extra contribution included').first()).toBeVisible()
  await expect(page.getByText('Maximum modelled extra contribution')).toHaveCount(0)
  await page.getByLabel('Off').first().check()
  await waitForRecalculation(page)
  await page.getByRole('button', { name: /Income & super/ }).click()
  await page.getByLabel('Salary before tax, excluding super').first().fill('300000')
  await waitForRecalculation(page)
  await page.getByRole('button', { name: /Your plan/ }).click()
  await expect(page.getByRole('heading', { name: 'Division 293 tax' })).toBeVisible()
  await expect(page.getByLabel('Pay Division 293 tax from')).toHaveCount(1)
  await expect(page.getByLabel('Pay Division 293 tax from').locator('option')).toHaveText(['Household cash', "Each affected person's super"])
  await expect(page.getByText("This choice applies to both people. If super is selected, each affected person's Division 293 tax is deducted from their own super balance.")).toBeVisible()
})

for (const [width, height] of [[1440, 900], [768, 1024], [390, 844]] as const) {
  test(`uses and restores Max super for one person at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.clock.setFixedTime(new Date(2026, 11, 1, 10))
    await openFirePlanner(page)
    const upToDate = page.getByText('Results up to date', { exact: true })
    await expect(upToDate).toBeVisible({ timeout: 15_000 })
    const openPlan = () => page.getByRole('button', { name: /Your plan/ }).click()
    await openPlan()

    const extraSuper = page.getByRole('group', { name: 'Extra super contributions', exact: true })
    const you = extraSuper.getByRole('region', { name: 'You', exact: true })
    const partner = extraSuper.getByRole('region', { name: 'Partner', exact: true })
    const youChoice = you.getByRole('radiogroup', { name: 'Contribution', exact: true })
    const youAmount = youChoice.getByRole('radio', { name: 'Amount', exact: true })
    const youMaxSuper = youChoice.getByRole('radio', { name: 'Max super', exact: true })
    const amountField = 'Extra pre-tax super contribution'
    const maxThisYear = you.getByText('$15,100 this year', { exact: true })
    const off = extraSuper.getByRole('radio', { name: 'Off', exact: true })
    const on = extraSuper.getByRole('radio', { name: 'On', exact: true })

    await expect(youAmount).toBeChecked()
    await on.focus()
    await page.keyboard.press('Tab')
    await expect(youAmount).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(youMaxSuper).toBeFocused()
    await expect(youMaxSuper).toBeChecked()
    await expect(youMaxSuper.locator('xpath=following-sibling::span')).toHaveCSS('outline-width', '2px')
    await expect(youChoice).toHaveAccessibleDescription(/Each year's amount is the general concessional cap/)
    await waitForRecalculation(page)
    await expect(maxThisYear).toBeVisible()
    await expect(you.getByRole('textbox', { name: amountField })).toHaveCount(0)
    await expect(partner.getByRole('radio', { name: 'Amount', exact: true })).toBeChecked()
    await expect(partner.getByText('$19,900 / year', { exact: true })).toBeVisible()
    await expect(partner.getByRole('textbox', { name: amountField })).toHaveValue('5000')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)

    await reloadFirePlanner(page)
    await expect(upToDate).toBeVisible({ timeout: 15_000 })
    await openPlan()
    await expect(youMaxSuper).toBeChecked()
    await expect(maxThisYear).toBeVisible()

    await off.check()
    await expect(extraSuper.getByRole('radiogroup', { name: 'Contribution' })).toHaveCount(0)
    await expect(extraSuper.getByText('Saved contribution amounts are excluded while this is Off.')).toBeVisible()
    await waitForRecalculation(page)
    await on.check()
    await expect(youMaxSuper).toBeChecked()
    await expect(maxThisYear).toBeVisible()
    await waitForRecalculation(page)
    await youAmount.check()
    await expect(you.getByRole('textbox', { name: amountField })).toHaveValue('10000')
  })
}

test('uses the bonus super choice for current-year contribution headroom', async ({ page }) => {
  await openFirePlanner(page)
  await page.getByRole('button', { name: /Income & super/ }).click()
  const bonus = page.getByLabel('Expected annual bonus before tax').first()
  const bonusSuper = page.getByLabel('Does your employer pay super on bonuses?').first()
  await expect(page.getByLabel('Does your employer pay super on bonuses?')).toHaveCount(2)
  await expect(bonus).toBeVisible()
  await expect(bonusSuper).not.toBeChecked()
  await bonus.fill('20000')
  await waitForRecalculation(page)

  await page.getByRole('button', { name: /Your plan/ }).click()
  await expect(page.getByText('$15,100 / year')).toBeVisible()

  await page.getByRole('button', { name: /Income & super/ }).click()
  await bonusSuper.check()
  await waitForRecalculation(page)
  await page.getByRole('button', { name: /Your plan/ }).click()
  await expect(page.getByText('$12,700 / year')).toBeVisible()
  await expect(page.getByText('Based on current earnings, employer super and the general concessional cap.').first()).toBeVisible()
  await page.getByLabel('Extra pre-tax super contribution').first().fill('12700')
  await waitForRecalculation(page)

  await expect(page.getByText('Current-year concessional contributions exceed the cap')).toHaveCount(0)
  await expect(page.locator('body')).not.toContainText('CONCESSIONAL_CAP_EXCEEDED')
})

for (const { width, salary, maximum, filled } of [
  { width: 1440, salary: '144804.53', maximum: '15,123', filled: '15123.45' },
  { width: 768, salary: '144804.53', maximum: '15,123', filled: '15123.45' },
  { width: 1440, salary: '140005.25', maximum: '15,699', filled: '15699.36' },
]) {
  test(`updates the maximum contribution for salary ${salary} without reloading at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.clock.setFixedTime(new Date('2026-08-01T12:00:00'))
    await openFirePlanner(page)
    await page.getByRole('button', { name: /Income & super/ }).click()
    await page.getByLabel('Salary before tax, excluding super').first().fill(salary)
    await page.getByRole('button', { name: /Your plan/ }).click()

    const contribution = page.getByLabel('Extra pre-tax super contribution').first()
    await contribution.fill('20000')
    await expect(contribution).toHaveAttribute('aria-invalid', 'true')
    const error = page.getByText(`Enter up to $${maximum} per year. Carry-forward concessional cap amounts are not included.`)
    await expect(error).toBeVisible()
    await expect(contribution).toHaveValue('20000')

    const useMaximum = page.getByRole('button', { name: 'Use maximum included amount' })
    if (width === 1440) {
      await useMaximum.click()
    } else {
      await page.keyboard.press('Tab')
      await expect(useMaximum).toBeFocused()
      await page.keyboard.press('Enter')
    }
    await expect(contribution).toHaveValue(filled)
    await expect(contribution).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.getByText(maximum, { exact: true })).toBeVisible()
    await expect(error).toHaveCount(0)
    await expect(contribution).not.toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByText('Results up to date', { exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  })
}

for (const width of [1440, 768]) {
  test(`shows plan units and inline draft errors at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await openFirePlanner(page)
    await expect(page.getByText('Results up to date', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: /Your plan/ }).click()

    const workLonger = page.getByRole('group', { name: 'Work longer after reaching financial independence' })
    await workLonger.getByRole('radio', { name: 'On' }).check()
    await expect(workLonger.getByLabel('Extra time')).toBeVisible()
    await expect(workLonger.getByText('months', { exact: true })).toBeVisible()

    const reserve = page.getByLabel('Reserve duration')
    await reserve.fill('1.5')
    await reserve.press('Tab')
    await expect(page.locator('.retirement-cash-reserve-input .numeric-control__display')).toHaveText('1.5')
    await expect(reserve).toHaveAccessibleDescription(/Enter a whole number of months, from 0 upwards\./)
    await reserve.fill('0')

    await page.getByRole('radiogroup', { name: 'Debt recycling', exact: true }).getByRole('radio', { name: 'On' }).check()
    for (const label of ['Current deductible debt', 'Current debt-recycled investments']) {
      const field = page.getByLabel(label, { exact: true })
      await field.fill('abc')
      await expect(field).toHaveAccessibleDescription(/Enter a number\./)
      await expect(field).toHaveAttribute('aria-invalid', 'true')
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  })
}

test('has no responsive overflow and keeps key results printable', async ({ page }) => {
  for (const [width, height] of [[1440, 900], [1280, 800], [1024, 800], [768, 900]] as const) {
    await page.setViewportSize({ width, height })
    await openFirePlanner(page)
    await expect(page.getByText('Results up to date', { exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    if (width === 1024) {
      const gap = await page.evaluate(() => {
        const input = document.querySelector('.input-panel')!.getBoundingClientRect()
        const navigation = document.querySelector('.section-nav')!.getBoundingClientRect()
        const results = document.querySelector('.results-panel')!.getBoundingClientRect()
        return results.top - Math.max(input.bottom, navigation.bottom)
      })
      expect(Math.abs(gap)).toBeLessThanOrEqual(1)
    }
  }

  await page.emulateMedia({ media: 'print' })
  await expect(page.getByRole('heading', { name: 'Financial independence' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Investments needed when you retire' })).toBeVisible()
  await expect(page.locator('.capital-summary > .capital-breakdown').getByText('Total investments needed at retirement', { exact: true })).toBeVisible()
  await expect(page.getByText('Important assumptions')).toBeVisible()
  await expect(page.locator('.results-panel')).not.toBeEmpty()
})

for (const width of [1440, 390]) {
  test(`switches projection dollar basis without changing years at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.clock.setFixedTime(new Date('2026-08-01T12:00:00'))
    await openFirePlanner(page)
    await expect(page.getByText('Results up to date', { exact: true })).toBeVisible({ timeout: 15_000 })
    const summary = page.locator('summary').filter({ hasText: /^Projection by year$/ })
    const disclosure = summary.locator('..')
    await expect(disclosure).toHaveJSProperty('open', false)
    await summary.focus()
    await page.keyboard.press('Enter')
    await expect(disclosure.getByRole('region')).toHaveCount(1)
    await expect(disclosure.getByRole('table')).toHaveCount(1)
    const region = disclosure.getByRole('region', { name: 'Projection by year', exact: true })
    await expect(region.getByRole('table', { name: 'Projection by year', exact: true })).toBeVisible()
    const years = region.locator('th[scope="row"]')
    const firstYearIncome = region.locator('tbody tr').first().locator('td').first()
    await expect(region).toBeVisible()
    const today = await firstYearIncome.textContent()
    const labels = await years.allTextContents()
    expect(labels.length).toBeGreaterThan(1)
    const todayRadio = disclosure.getByRole('radio', { name: "Today's dollars" })
    await expect(todayRadio).toBeChecked()
    await todayRadio.focus()
    await page.keyboard.press('ArrowRight')
    await expect(disclosure.getByRole('radio', { name: 'Future dollars' })).toBeChecked()
    await expect(firstYearIncome).not.toHaveText(today!)
    expect(await years.allTextContents()).toEqual(labels)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)

    if (width === 390) {
      await region.focus()
      await page.keyboard.press('ArrowRight')
      await expect.poll(() => region.evaluate((element) => element.scrollLeft)).toBeGreaterThan(15)
      const yearOffset = await region.evaluate((element) =>
        element.querySelector('th[scope="row"]')!.getBoundingClientRect().left - element.getBoundingClientRect().left)
      expect(yearOffset).toBeCloseTo(0, 0)
    }

    await page.emulateMedia({ media: 'print' })
    await expect(region).toHaveCSS('overflow-x', 'visible')
    await expect(region.locator('thead')).toHaveCSS('display', 'table-header-group')
    expect(await region.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(
      await region.evaluate((element) => element.clientWidth),
    )
  })
}

for (const width of [1440, 768]) {
  test(`downloads the current FIRE result at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.clock.setFixedTime(new Date('2026-08-01T12:00:00'))
    await openFirePlanner(page)
    const group = page.getByRole('region', { name: 'Export', exact: true })
    const csv = group.getByRole('button', { name: 'Download monthly projection (CSV)', exact: true })
    const summary = group.getByRole('button', { name: 'Download scenario summary', exact: true })
    await expect(page.getByText('Results up to date', { exact: true })).toBeVisible({ timeout: 15_000 })
    await expect(csv).toBeEnabled()
    await expect(summary).toBeEnabled()
    await csv.focus()
    await expect(csv).toBeFocused()
    const [projectionFile] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')])
    expect(projectionFile.suggestedFilename()).toBe('ocker-calcs-fire-projection-2026-08-01-v2026.12.1.csv')
    expect(await readFile(await projectionFile.path(), 'utf8')).toMatch(/^Month,Retired,Today's-dollar factor,You: age,/)
    const [summaryFile] = await Promise.all([page.waitForEvent('download'), summary.click()])
    expect(summaryFile.suggestedFilename()).toBe('ocker-calcs-fire-summary-2026-08-01-v2026.12.1.json')
    expect(JSON.parse(await readFile(await summaryFile.path(), 'utf8'))).toMatchObject({ calculator: 'fire', formatVersion: 1 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)

    await page.getByRole('button', { name: /Investments/ }).click()
    await page.getByRole('textbox', { name: 'Investments outside super', exact: true }).fill('invalid')
    for (const button of [csv, summary]) {
      await expect(button).toBeDisabled()
      await expect(button).toHaveAccessibleDescription('Available when results are up to date.')
    }
  })
}
