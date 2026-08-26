import { expect, test, type Page } from '@playwright/test'

async function waitForRecalculation(page: Page): Promise<void> {
  await expect(page.locator('.calculation-status')).toHaveAttribute('data-phase', /debouncing|calculating/)
  await expect(page.getByText('Results up to date', { exact: true })).toBeVisible({ timeout: 15_000 })
}

async function openFirePlanner(page: Page): Promise<void> {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open FIRE Planner' }).click()
  await expect(page.getByRole('heading', { name: 'FIRE Planner', exact: true })).toBeVisible()
}

test('provides a restrained product Home and preserves the FIRE draft across navigation', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Available calculators' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'How the FIRE calculation works' })).toBeVisible()
  await expect(page.getByText('While you are working, any savings left after expenses, tax, super contributions and mortgage commitments are assumed to be invested in liquid, income-producing assets outside super.')).toBeVisible()
  await expect(page.getByText(/Debt Recycling/)).toHaveCount(0)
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

test('renders the approved result order and inspectable chart decompositions', async ({ page }) => {
  await openFirePlanner(page)
  await expect(page.getByText('Results up to date', { exact: true })).toBeVisible()
  await expect(page.locator('.product-header')).not.toContainText('Results up to date')
  await expect(page.locator('.results-panel')).toContainText(/As at \d{1,2} [A-Z][a-z]{2} \d{4}/)
  await expect(page.locator('body')).not.toContainText('Model current')
  expect(await page.locator('.results-panel h2, .important-assumptions > details > summary > span, .results-panel h3').allTextContents()).toEqual([
    'Financial independence',
    'Important assumptions',
    'Investments needed when you retire',
    'Retirement funding after super becomes available',
    'Sequence risk',
    'Retirement assets',
    'Retirement funding',
    'Super access',
    'Later-life outlook',
  ])
  await expect(page.getByText('Investments needed to retire today')).toBeVisible()
  await expect(page.getByText('Accessible investments required if retirement began today.')).toBeVisible()
  await expect(page.getByText('This is not your current shortfall.')).toHaveCount(0)
  await expect(page.getByText("Covers the later retirement years as each person's super becomes available and can be withdrawn.")).toBeVisible()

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
    /Early downturn/,
    /Market crash/,
    /Extended downturn/,
  ])
  await sequence.locator('.sequence-risk__scenario summary').first().focus()
  await page.keyboard.press('Enter')
  await expect(sequence.getByText('Retirement cash used').first()).toBeVisible()
  const methodology = sequence.locator('.sequence-risk__methodology')
  await methodology.locator('summary').focus()
  await page.keyboard.press('Enter')
  await expect(methodology.getByText(/reference market level of 1.0 at retirement/)).toBeVisible()
  await expect(methodology.getByText(/including during 0% or positive recovery periods/)).toBeVisible()
  await expect(methodology.getByText(/cash protection does not reactivate later/)).toBeVisible()
  await expect(methodology).not.toContainText(/used (first )?(only )?during negative-return/i)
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
})

test('never calculates or presents a restored invalid draft as current', async ({ page }) => {
  await openFirePlanner(page)
  await page.getByRole('button', { name: /Mortgage/ }).click()
  await page.locator('summary', { hasText: 'Advanced mortgage assumptions' }).click()
  await page.getByLabel('Current mortgage balance').fill('500000')
  await page.getByLabel('Cash currently in offset').fill('1')
  await page.getByLabel('Emergency cash kept aside').fill('75000')
  await page.waitForTimeout(500)
  await page.reload()
  await page.getByRole('button', { name: 'Open FIRE Planner' }).click()
  await expect(page.getByText('Check inputs', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /Mortgage/ }).click()
  await page.locator('summary', { hasText: 'Advanced mortgage assumptions' }).click()
  await expect(page.getByLabel('Cash currently in offset')).toHaveValue('1')
  await expect(page.getByLabel('Emergency cash kept aside')).toHaveValue('75000')
  await expect(page.getByText('Results up to date', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Results unavailable' })).toBeVisible()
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
  await page.locator('summary', { hasText: 'Advanced mortgage assumptions' }).click()
  await page.getByLabel('Current mortgage balance').fill('500000')
  await page.getByLabel('Cash currently in offset').fill('100000')
  await page.getByLabel('Emergency cash kept aside').fill('25000')
  await waitForRecalculation(page)

  const total = page.locator('.capital-breakdown__total dd')
  const continueTotal = await total.textContent()
  await expect(page.locator('.results-panel').getByRole('heading', { name: 'Mortgage when you retire' })).toHaveCount(0)
  await expect(page.locator('.capital-breakdown')).toContainText('Mortgage costs before super is available')

  await page.getByRole('button', { name: /Your plan/ }).click()
  await page.getByLabel('Pay off when you retire', { exact: true }).check()
  await waitForRecalculation(page)
  await expect(total).not.toHaveText(continueTotal!)
  await expect(page.getByLabel('Pay off when you retire', { exact: true })).toBeChecked()
})

test('discloses active warnings and government-rule provenance without a compliance claim', async ({ page }) => {
  await openFirePlanner(page)
  const assumptions = page.locator('.important-assumptions')
  await assumptions.locator('summary').first().click()
  await expect(assumptions).toContainText('Some minimum-rate CGT exemptions are not modelled')
  await page.getByRole('button', { name: /Income & super/ }).click()
  await page.getByLabel('Current super balance').first().fill('3200000')
  await waitForRecalculation(page)

  await expect(assumptions.locator('summary').first()).toContainText('Important assumptions')
  await expect(assumptions).toContainText('Tax on large super balances is not included')
  await assumptions.locator('.rule-provenance > summary').click()
  await expect(assumptions).toContainText('Government values used')
  await expect(assumptions).toContainText(/Projected|Explicit rule/)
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
  await expect(page.getByLabel('Income share of investment return')).toHaveValue('35')
  await expect(page.getByText('Capital growth', { exact: true }).locator('..')).toContainText('65%')
  await expect(page.getByLabel('Franking credits relative to distributions')).not.toBeVisible()
  await page.getByText('Advanced', { exact: true }).click()
  await expect(page.getByLabel('Franking credits relative to distributions')).toBeVisible()
  await expect(page.getByText(/Super return before retirement|Super return after retirement/)).toHaveCount(0)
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
    current.draft.assumptions = { ...other, nonSuperNominalReturnAfterTaxFees: nonSuperNominalReturnAfterFeesBeforeTax, superAccumulationNominalReturnAfterTaxFees: superNominalReturnAfterFeesBeforeTax, superRetirementNominalReturnAfterTaxFees: superNominalReturnAfterFeesBeforeTax }
    delete current.uiMeta
    localStorage.setItem(key, JSON.stringify(current))
  })
  await page.reload()
  await page.getByRole('button', { name: 'Open FIRE Planner' }).click()
  const notice = page.getByLabel('Investment return assumptions updated')
  await expect(notice).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Open FIRE Planner' }).click()
  await expect(notice).toBeVisible()
  await notice.getByRole('button', { name: 'Dismiss' }).click()
  await page.reload()
  await page.getByRole('button', { name: 'Open FIRE Planner' }).click()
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
  await page.locator('summary', { hasText: 'Division 293 tax' }).click()
  await expect(page.getByLabel('Pay Division 293 tax from')).toHaveCount(1)
  await expect(page.getByLabel('Pay Division 293 tax from').locator('option')).toHaveText(['Household cash', "Each affected person's super"])
  await expect(page.getByText("This choice applies to both people. If super is selected, each affected person's Division 293 tax is deducted from their own super balance.")).toBeVisible()
})

test('uses the bonus super choice for current-year contribution headroom', async ({ page }) => {
  await openFirePlanner(page)
  await page.getByRole('button', { name: /Income & super/ }).click()
  const bonus = page.getByLabel('Expected annual bonus before tax').first()
  const bonusSuper = page.getByLabel('Super is paid on bonus').first()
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
  await expect(page.getByText('Based on your current salary, bonus, employer super and the general concessional cap. This amount can change over time.').first()).toBeVisible()
  await page.getByLabel('Extra pre-tax super contribution').first().fill('12700')
  await waitForRecalculation(page)

  await expect(page.getByText('Current-year concessional contributions exceed the cap')).toHaveCount(0)
  await expect(page.locator('body')).not.toContainText('CONCESSIONAL_CAP_EXCEEDED')
})

test('has no responsive overflow and keeps key results printable', async ({ page }) => {
  for (const [width, height] of [[1440, 900], [1280, 800], [1024, 800], [768, 900]] as const) {
    await page.setViewportSize({ width, height })
    await openFirePlanner(page)
    await expect(page.getByText('Results up to date', { exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  }

  await page.emulateMedia({ media: 'print' })
  await expect(page.getByRole('heading', { name: 'Financial independence' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Investments needed when you retire' })).toBeVisible()
  await expect(page.getByText('Total investments needed at retirement', { exact: true })).toBeVisible()
  await expect(page.getByText('Important assumptions')).toBeVisible()
  await expect(page.locator('.results-panel')).not.toBeEmpty()
})
