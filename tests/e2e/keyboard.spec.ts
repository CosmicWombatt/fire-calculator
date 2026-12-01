import { expect, test, type Page } from '@playwright/test'
import { CALCULATOR_STORAGE_KEY } from '../../src/features/calculator/calculatorPersistence'
import { DEBT_RECYCLING_STORAGE_KEY } from '../../src/features/debt-recycling/debtRecyclingPersistence'
import { assertTabOrder, openDebtRecycling, openFirePlanner, waitForCurrent } from './a11yHelpers'

const fireReset = 'Reset calculator to example figures'
const debtReset = 'Reset Debt Recycling calculator'

const views: Array<{ name: string; open: (page: Page) => Promise<void>; resetLabel?: string }> = [
  { name: 'Home', open: async (page) => { await page.goto('/') } },
  { name: 'About', open: async (page) => { await page.goto('/about') } },
  { name: 'Terms of use', open: async (page) => { await page.goto('/terms') } },
  { name: 'Privacy', open: async (page) => { await page.goto('/privacy') } },
  { name: 'Changes', open: async (page) => { await page.goto('/changes') } },
  { name: 'FIRE Planner', open: openFirePlanner, resetLabel: fireReset },
  { name: 'Debt Recycling', open: openDebtRecycling, resetLabel: debtReset },
]

const fireSectionStops = [
  'Household', 'Income & super', 'Investments', 'Mortgage', 'Spending', 'Returns & horizon', 'Your plan',
]
const desktopFireStops = [
  'Ocker Calcs home', 'Home', 'FIRE Planner', 'Debt Recycling', 'About', 'How the calculation works',
  'About the example figures', ...fireSectionStops,
]

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  for (const { name, open, resetLabel } of views) {
    test(`${name} tabs forward with a visible navy focus ring at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await open(page)
      if (resetLabel !== undefined) await waitForCurrent(page)
      await assertTabOrder(page, {
        firstStops: width === 1440 && resetLabel === fireReset ? desktopFireStops : [],
        resetLabel,
      })
    })
  }
}

for (const { name, open, resetLabel } of views) {
  test(`${name} has one banner and one main landmark`, async ({ page }) => {
    await open(page)
    await expect(page.getByRole('banner')).toHaveCount(1)
    await expect(page.getByRole('main')).toHaveCount(1)
  })

  if (resetLabel === undefined) continue
  test(`${name} keeps focus on Reset after confirmation and cancellation`, async ({ page }) => {
    await open(page)
    const reset = page.getByRole('button', { name: resetLabel, exact: true })
    for (const action of ['accept', 'dismiss'] as const) {
      const dialogType = new Promise<string>((resolve) => {
        page.once('dialog', async (dialog) => {
          await dialog[action]()
          resolve(dialog.type())
        })
      })
      await reset.click()
      expect(await dialogType).toBe('confirm')
      await expect(reset).toBeFocused()
    }
  })
}

test('section navigation keeps focus and updates the current step', async ({ page }) => {
  await openFirePlanner(page)
  const sections = page.getByRole('navigation', { name: 'Calculator sections' })
  const spending = sections.getByRole('button', { name: 'Spending' })
  await spending.click()
  await expect(spending).toBeFocused()
  await expect(sections.locator('[aria-current="step"]')).toHaveCount(1)
  await expect(spending).toHaveAttribute('aria-current', 'step')
})

test('the narrow section navigation scrolls each focused button fully into view', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openFirePlanner(page)
  await waitForCurrent(page)
  await page.getByRole('link', { name: 'About the example figures', exact: true }).focus()
  const sections = page.getByRole('navigation', { name: 'Calculator sections' })
  for (const name of fireSectionStops) {
    await page.keyboard.press('Tab')
    const button = sections.getByRole('button', { name, exact: true })
    await expect(button).toBeFocused()
    await expect(button).toBeInViewport({ ratio: 0.99 })
  }
})

test('the narrow loan split table uses the same navy ring when tabbed to', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openDebtRecycling(page)
  await waitForCurrent(page)
  await page.locator('.dr-details > summary').press('Enter')
  const comparison = page.locator('.dr-split-comparison > summary')
  await comparison.press('Enter')
  await page.keyboard.press('Tab')
  const table = page.locator('.dr-split-table-wrap')
  await expect(table).toBeFocused()
  await expect(table).toHaveCSS('outline-style', 'solid')
  await expect(table).toHaveCSS('outline-width', '2px')
  await expect(table).toHaveCSS('outline-color', 'rgb(0, 33, 73)')
})

async function dismissNotice(page: Page, name: string): Promise<void> {
  const notice = page.getByRole('complementary', { name, exact: true })
  await notice.getByRole('button', { name: 'Dismiss', exact: true }).click()
  await expect(notice).toHaveCount(0)
  await expect(page.locator('#main-content')).toBeFocused()
}

test('dismissing the FIRE investment migration notice focuses the main content', async ({ page }) => {
  await openFirePlanner(page)
  await page.getByRole('button', { name: 'Investments', exact: true }).click()
  await page.getByRole('textbox', { name: 'Investments outside super', exact: true }).fill('123456')
  await page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key)!)
    const {
      nonSuperNominalReturnAfterFeesBeforeTax,
      superNominalReturnAfterFeesBeforeTax,
      incomeReturnShare: _incomeReturnShare,
      frankingCreditRate: _frankingCreditRate,
      ...other
    } = saved.draft.assumptions
    saved.version = 6
    saved.draft.homeownership = saved.draft.yourHome === 'renting' ? 'nonHomeowner' : 'homeowner'
    delete saved.draft.yourHome
    delete saved.draft.nonSuperFutureAdditionsOwner
    saved.draft.assumptions = {
      ...other,
      nonSuperNominalReturnAfterTaxFees: nonSuperNominalReturnAfterFeesBeforeTax,
      superAccumulationNominalReturnAfterTaxFees: superNominalReturnAfterFeesBeforeTax,
      superRetirementNominalReturnAfterTaxFees: superNominalReturnAfterFeesBeforeTax,
    }
    delete saved.uiMeta
    localStorage.setItem(key, JSON.stringify(saved))
  }, CALCULATOR_STORAGE_KEY)
  await openFirePlanner(page)
  await dismissNotice(page, 'Investment return assumptions updated')
})

test('dismissing the FIRE storage notice focuses the main content', async ({ page }) => {
  await page.addInitScript((key) => localStorage.setItem(key, '{"version":5,"draft":{}}'), CALCULATOR_STORAGE_KEY)
  await openFirePlanner(page)
  await dismissNotice(page, "Your saved scenario is from an earlier version of the calculator and can't be restored. The example scenario is shown instead.")
})

test('dismissing the Debt Recycling storage notice focuses the main content', async ({ page }) => {
  await page.addInitScript((key) => localStorage.setItem(key, '{bad'), DEBT_RECYCLING_STORAGE_KEY)
  await openDebtRecycling(page)
  await dismissNotice(page, "Your saved scenario couldn't be restored. The example scenario is shown instead.")
})

test('using the maximum focuses the extra contribution input', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-08-01T12:00:00'))
  await openFirePlanner(page)
  await page.getByRole('button', { name: 'Income & super', exact: true }).click()
  await page.getByLabel('Salary before tax, excluding super').first().fill('144804.53')
  await page.getByRole('button', { name: 'Your plan', exact: true }).click()
  const contribution = page.getByLabel('Extra pre-tax super contribution').first()
  await contribution.fill('20000')
  await page.getByRole('button', { name: 'Use maximum included amount' }).click()
  await expect(contribution).toHaveValue('15123.45')
  await expect(contribution).toBeFocused()
})

test('the narrow Menu closes on navigation and Escape', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const menu = page.locator('.product-menu')
  const summary = menu.locator('summary')
  const fire = menu.getByRole('button', { name: 'FIRE Planner', exact: true })
  await summary.click()
  await fire.click()
  await expect(menu).toHaveJSProperty('open', false)
  await expect(page.locator('#main-content')).toBeFocused()

  await summary.click()
  await expect(menu).toHaveJSProperty('open', true)
  await page.keyboard.press('Tab')
  await expect(menu.getByRole('button', { name: 'Home', exact: true })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveJSProperty('open', false)
  await expect(summary).toBeFocused()
})

test('adding and removing expenses focuses the neighboring name or Add expense', async ({ page }) => {
  await openFirePlanner(page)
  await page.getByRole('button', { name: 'Spending', exact: true }).click()
  const add = page.getByRole('button', { name: '+ Add expense', exact: true })
  const names = page.getByRole('textbox', { name: 'Expense name', exact: true })
  const remove = page.getByRole('button', { name: /^Remove .+ expense(s)?$|^Remove expense \d+$/ })
  await expect(names).toHaveCount(1)
  await add.click()
  await expect(names.nth(1)).toBeFocused()
  await names.nth(1).fill('Middle')
  await add.click()
  await expect(names.nth(2)).toBeFocused()
  await names.nth(2).fill('Bottom')

  await remove.nth(1).click()
  await expect(names.nth(1)).toHaveValue('Bottom')
  await expect(names.nth(1)).toBeFocused()

  await remove.nth(1).click()
  await expect(names).toHaveCount(1)
  await expect(names.first()).toBeFocused()

  await remove.first().click()
  await expect(names).toHaveCount(0)
  await expect(add).toBeFocused()
})

test('FIRE and Home methodology controls focus the explanation section', async ({ page }) => {
  await openFirePlanner(page)
  await page.getByRole('button', { name: 'How the calculation works', exact: true }).click()
  await expect(page.locator('#fire-methodology')).toBeFocused()

  const homeLink = page.getByRole('link', { name: 'How the FIRE calculation works', exact: true })
  await expect(homeLink).toHaveAttribute('href', '#fire-methodology')
  await homeLink.focus()
  await expect(homeLink).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#fire-methodology')).toBeFocused()
})
