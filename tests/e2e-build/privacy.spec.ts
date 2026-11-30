import { expect, type Page } from '@playwright/test'
import { isAnalyticsRequest, origin, sentinels, test, type RecordedRequest } from './network'
import { editDebtRecyclingInputs, editFireInputs, editInvestments, editLoanBalance, openFirePlanner, waitForCurrent } from './calculatorActions'

function expectLoadRequests(requests: RecordedRequest[]) {
  for (const { method, url } of requests) {
    const parsed = new URL(url)
    if (parsed.origin === origin) {
      expect(method, url).toBe('GET')
    } else {
      expect(isAnalyticsRequest(parsed), url).toBe(true)
    }
  }
}

test('Home loads with only approved analytics requests cross-origin', async ({ page, requests }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Available calculators' })).toBeVisible()
  expectLoadRequests(requests)
})

const calculators = [
  {
    name: 'FIRE Planner',
    worker: /^\/assets\/fireCalculation\.worker-[\w.-]+\.js$/,
    open: openFirePlanner,
    edit: editFireInputs,
  },
  {
    name: 'Debt Recycling',
    worker: /^\/assets\/debtRecyclingCalculation\.worker-[\w.-]+\.js$/,
    open: (page: Page) => page.goto('/debt-recycling'),
    edit: editDebtRecyclingInputs,
  },
]

async function checkCalculator(page: Page, requests: RecordedRequest[], { worker, open, edit }: typeof calculators[number]) {
  {
    const pageErrors: string[] = []
    const consoleMessages: string[] = []
    page.on('pageerror', (error) => pageErrors.push(error.message))
    page.on('console', (message) => consoleMessages.push(message.text()))

    await open(page)
    await waitForCurrent(page)
    const originalTitle = await page.title()
    expectLoadRequests(requests)
    const loadRequests = requests.splice(0)

    await edit(page)
    await page.locator(':focus').blur()
    await waitForCurrent(page)
    const pageUrl = page.url()
    const title = await page.title()

    const paths = requests.map(({ method, url, postData }) => {
      const parsed = new URL(url)
      expect(parsed.origin, url).toBe(origin)
      expect(method, url).toBe('GET')
      expect(parsed.pathname, url).toMatch(/^\/assets\/[\w.-]+\.js$/)
      expect(parsed.search, url).toBe('')
      expect(parsed.hash, url).toBe('')
      expect(postData, url).toBeNull()
      return parsed.pathname
    })
    expect(paths, 'Calculation worker requests after editing').toEqual(expect.arrayContaining([expect.stringMatching(worker)]))

    for (const sentinel of sentinels) {
      for (const { url, postData } of [...loadRequests, ...requests]) {
        expect(url, 'Request URL').not.toContain(sentinel)
        expect(postData ?? '', `Request body for ${url}`).not.toContain(sentinel)
      }
      expect(pageUrl, 'Page URL').not.toContain(sentinel)
      expect(title, 'Document title').not.toContain(sentinel)
    }
    expect(new URL(pageUrl).search).toBe('')
    expect(new URL(pageUrl).hash).toBe('')
    expect(title).toBe(originalTitle)
    expect(consoleMessages, 'Console messages').toEqual([])
    expect(pageErrors, 'Page errors').toEqual([])
  }
}

// Literal titles so tests/golden/TRACEABILITY.md can cite them.
test('FIRE Planner loads and recalculates without leaking financial inputs', ({ page, requests }) =>
  checkCalculator(page, requests, calculators[0]))

test('Debt Recycling loads and recalculates without leaking financial inputs', ({ page, requests }) =>
  checkCalculator(page, requests, calculators[1]))

async function resetCalculator(page: Page, name: string) {
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name, exact: true }).click()
}

test('resetting both calculators clears all saved data and restores examples after reload', async ({ page }) => {
  const footerLabel = page.locator('.app-footer > span')
  const storageLength = () => page.evaluate(() => localStorage.length)

  await openFirePlanner(page)
  await editInvestments(page)
  await expect(footerLabel).toHaveText('Saved on this device')

  await page.goto('/debt-recycling')
  await editLoanBalance(page)
  await expect(footerLabel).toHaveText('Saved on this device')
  await expect.poll(storageLength).toBe(2)

  await resetCalculator(page, 'Reset Debt Recycling calculator')
  await expect(footerLabel).toHaveText('Example figures')

  await openFirePlanner(page)
  await expect(footerLabel).toHaveText('Saved on this device')
  await resetCalculator(page, 'Reset calculator to example figures')
  await expect(footerLabel).toHaveText('Example figures')
  expect(await storageLength()).toBe(0)

  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'FIRE Planner' })).toBeVisible()
  await expect(footerLabel).toHaveText('Example figures')

  await page.goto('/debt-recycling')
  await page.reload()
  await expect(footerLabel).toHaveText('Example figures')
  expect(await storageLength()).toBe(0)
})
