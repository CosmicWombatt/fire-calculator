import { expect, test, type Page } from '@playwright/test'
import { CALCULATOR_STORAGE_KEY, serializeCalculatorDraft } from '../../src/features/calculator/calculatorPersistence'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { householdDraftFromInputs } from '../../src/features/calculator/householdDraft'
import { defaultDebtRecyclingDraft } from '../../src/features/debt-recycling/debtRecyclingDraft'
import { DEBT_RECYCLING_STORAGE_KEY, serializeDebtRecyclingDraft } from '../../src/features/debt-recycling/debtRecyclingPersistence'

declare global {
  interface Window {
    recordRemovalAttempt: (key: string) => Promise<void>
  }
}

const debtRecyclingModule = '**/src/features/debt-recycling/DebtRecyclingPage.tsx'
const confirmation = 'Clear saved data? This deletes the FIRE Planner and Debt Recycling scenarios saved on this device. Your usage counts choice is kept.'
const savedData = {
  [CALCULATOR_STORAGE_KEY]: serializeCalculatorDraft(householdDraftFromInputs(exampleInputs)),
  [DEBT_RECYCLING_STORAGE_KEY]: serializeDebtRecyclingDraft(defaultDebtRecyclingDraft),
  'fire-calculator:analytics': 'off',
}

async function stubRenderError(page: Page, module = debtRecyclingModule, componentExport = 'function DebtRecyclingPage') {
  const heldErrors: unknown[][] = []
  await page.exposeFunction('recordHeldError', (...args: unknown[]) => { heldErrors.push(args) })
  await page.route(module, (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `
      import { analytics } from '/src/analytics/index.ts'
      const holdError = analytics.holdError
      analytics.holdError = (...args) => {
        window.recordHeldError(...args)
        holdError(...args)
      }
      export ${componentExport}() {
        throw new Error('Mortgage mortgage-1 balance 987654 cannot be repaid')
      }
    `,
  }))
  return heldErrors
}

async function seedSavedData(page: Page) {
  await page.addInitScript((entries) => {
    if (sessionStorage.getItem('crash-test-seeded')) return
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value)
    sessionStorage.setItem('crash-test-seeded', 'yes')
  }, savedData)
}

function readSavedData(page: Page) {
  return page.evaluate((keys) => Object.fromEntries(keys.map((key) => [key, localStorage.getItem(key)])), Object.keys(savedData))
}

async function confirmClear(page: Page, accept: boolean) {
  const dialogMessage = page.waitForEvent('dialog').then(async (dialog) => {
    const message = dialog.message()
    await (accept ? dialog.accept() : dialog.dismiss())
    return message
  })
  await page.getByRole('button', { name: 'Clear saved data' }).click()
  expect(await dialogMessage).toBe(confirmation)
}

for (const { path, module, componentExport, analyticsPage, width } of [
  { path: '/debt-recycling', module: debtRecyclingModule, componentExport: 'function DebtRecyclingPage', analyticsPage: 'debt_recycling', width: 1440 },
  { path: '/fire', module: '**/src/App.tsx', componentExport: 'default function App', analyticsPage: 'fire', width: 768 },
]) {
  test(`replaces a render error at ${path} with the crash screen`, async ({ page }) => {
    const consoleMessages: string[] = []
    const pageErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') consoleMessages.push(message.text())
    })
    page.on('pageerror', (error) => pageErrors.push(error.message))
    const heldErrors = await stubRenderError(page, module, componentExport)
    await page.setViewportSize({ width, height: 900 })

    await page.goto(path)

    const alert = page.getByRole('alert')
    const heading = alert.getByRole('heading', { name: 'Something went wrong' })
    await expect(heading).toBeVisible()
    await expect(heading).toBeFocused()
    await expect(alert.locator('p')).toHaveText([
      'Ocker Calcs',
      "This page couldn't be shown. Reload the page to try again.",
      'If it happens again, saved figures on this device may be causing it. Clearing saved data deletes the scenarios saved by both calculators, and they open with the example figures.',
      'Error code: render-failed',
    ])
    await expect(page.getByText(/987654/)).toHaveCount(0)
    const report = alert.getByRole('link', { name: 'Report a problem' })
    await expect(report).toHaveAttribute('href', 'mailto:ockercalcs@gmail.com?subject=Ocker%20Calcs%20problem%20report')
    for (const action of [
      alert.getByRole('button', { name: 'Reload page' }),
      alert.getByRole('button', { name: 'Clear saved data' }),
      report,
    ]) {
      await page.keyboard.press('Tab')
      await expect(action).toBeFocused()
      await expect(action).toBeInViewport()
    }
    await expect.poll(() => heldErrors).toEqual([['render_failed', analyticsPage]])
    expect(consoleMessages).toEqual([])
    expect(await page.evaluate(() => localStorage.length)).toBe(0)
    expect(pageErrors).toEqual([])
  })
}

test('clears both saved drafts on confirmation and keeps the usage counts choice', async ({ page }) => {
  await seedSavedData(page)
  await stubRenderError(page)
  await page.goto('/debt-recycling')

  await confirmClear(page, false)
  expect(await readSavedData(page)).toEqual(savedData)

  await page.unroute(debtRecyclingModule)
  const reloaded = page.waitForEvent('load')
  await confirmClear(page, true)
  await reloaded

  expect(await readSavedData(page)).toEqual({
    [CALCULATOR_STORAGE_KEY]: null,
    [DEBT_RECYCLING_STORAGE_KEY]: null,
    'fire-calculator:analytics': 'off',
  })
  await expect(page.getByRole('heading', { name: 'Debt Recycling', exact: true })).toBeVisible()
  await expect(page.locator('.dr-example-label')).toHaveText('Example figures')
})

test("stays on the crash screen when saved data couldn't be deleted", async ({ page }) => {
  await seedSavedData(page)
  const removalAttempts: string[] = []
  await page.exposeFunction('recordRemovalAttempt', (key: string) => { removalAttempts.push(key) })
  await page.addInitScript(() => {
    Storage.prototype.removeItem = function (key) {
      void window.recordRemovalAttempt(key)
      throw new Error('Storage unavailable')
    }
  })
  const heldErrors = await stubRenderError(page)
  await page.goto('/debt-recycling')
  let loads = 0
  page.on('load', () => { loads += 1 })

  await confirmClear(page, true)

  await expect(page.getByRole('alert').getByText(
    "Saved data couldn't be deleted from this device. You can clear this site's data in your browser's settings.",
    { exact: true },
  )).toBeVisible()
  await expect(page).toHaveURL('/debt-recycling')
  await expect(page.getByRole('heading', { name: 'Something went wrong' })).toBeVisible()
  expect(await readSavedData(page)).toEqual(savedData)
  await expect.poll(() => removalAttempts).toEqual([CALCULATOR_STORAGE_KEY, DEBT_RECYCLING_STORAGE_KEY])
  expect(heldErrors).toEqual([['render_failed', 'debt_recycling']])
  expect(loads).toBe(0)
})

test('stays on the crash screen when only the second removal fails', async ({ page }) => {
  await seedSavedData(page)
  await page.addInitScript((failingKey) => {
    const removeItem = Storage.prototype.removeItem
    Storage.prototype.removeItem = function (key) {
      if (key === failingKey) throw new Error('Storage unavailable')
      return removeItem.call(this, key)
    }
  }, DEBT_RECYCLING_STORAGE_KEY)
  await stubRenderError(page)
  await page.goto('/debt-recycling')
  let loads = 0
  page.on('load', () => { loads += 1 })

  await confirmClear(page, true)

  await expect(page.getByRole('alert').getByText(
    "Saved data couldn't be deleted from this device. You can clear this site's data in your browser's settings.",
    { exact: true },
  )).toBeVisible()
  expect(await readSavedData(page)).toEqual({ ...savedData, [CALCULATOR_STORAGE_KEY]: null })
  expect(loads).toBe(0)
})

test('reloads the current page from the crash screen', async ({ page }) => {
  const heldErrors = await stubRenderError(page)
  await page.goto('/debt-recycling')

  const reloaded = page.waitForEvent('load')
  await page.getByRole('button', { name: 'Reload page' }).click()
  await reloaded

  await expect(page).toHaveURL('/debt-recycling')
  await expect(page.getByRole('heading', { name: 'Something went wrong' })).toBeVisible()
  await expect.poll(() => heldErrors).toEqual([
    ['render_failed', 'debt_recycling'],
    ['render_failed', 'debt_recycling'],
  ])
})
