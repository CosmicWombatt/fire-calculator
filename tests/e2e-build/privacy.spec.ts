import { expect, test as base, type Page } from '@playwright/test'

const origin = 'http://127.0.0.1:4173'
const beaconUrl = 'https://static.cloudflareinsights.com/beacon.min.js'
const salary = '123457'
const investments = '234568'
const loanBalance = '765432'
const monthlyExcessCash = '3457'
const monthlyRepayment = '5123'
const sentinels = [
  salary, investments, loanBalance, monthlyExcessCash, monthlyRepayment,
  '123,457', '234,568', '765,432', '3,457', '5,123',
]

interface RecordedRequest {
  method: string
  url: string
  postData: string | null
}

const test = base.extend<{ requests: RecordedRequest[] }>({
  requests: [async ({ context }, use) => {
    const requests: RecordedRequest[] = []
    const unexpected: string[] = []

    // The context also sees requests made by dedicated workers.
    context.on('request', (request) => requests.push({
      method: request.method(),
      url: request.url(),
      postData: request.postData(),
    }))
    await context.route('**/*', (route) => {
      const url = route.request().url()
      if (new URL(url).origin === origin) return route.continue()
      if (url === beaconUrl) {
        return route.fulfill({
          status: 200,
          body: '',
          contentType: 'application/javascript',
          headers: { 'access-control-allow-origin': '*' },
        })
      }

      unexpected.push(url)
      return route.abort()
    })

    await use(requests)
    expect(unexpected, 'Unexpected cross-origin request URLs').toEqual([])
  }, { auto: true }],
})

function expectLoadRequests(requests: RecordedRequest[]) {
  const crossOrigin = requests.filter(({ url }) => new URL(url).origin !== origin)
  for (const { url } of crossOrigin) expect(url).toBe(beaconUrl)
  expect(crossOrigin.length, 'Cross-origin request count on load').toBeLessThanOrEqual(1)
  for (const { method, url } of requests) expect(method, url).toBe('GET')
}

function waitForCurrent(page: Page) {
  return expect(page.getByText('Results up to date', { exact: true })).toBeVisible({ timeout: 15_000 })
}

async function openFirePlanner(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open FIRE Planner' }).click()
}

async function editInvestments(page: Page) {
  await page.getByRole('button', { name: /Investments/ }).click()
  await page.getByRole('textbox', { name: 'Investments outside super', exact: true }).fill(investments)
}

function editLoanBalance(page: Page) {
  return page.getByLabel('Current home loan balance').fill(loanBalance)
}

test('Home loads with only the analytics beacon allowed across origins', async ({ page, requests }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Available calculators' })).toBeVisible()
  expectLoadRequests(requests)
})

const calculators = [
  {
    name: 'FIRE Planner',
    worker: /^\/assets\/fireCalculation\.worker-[\w.-]+\.js$/,
    open: openFirePlanner,
    edit: async (page: Page) => {
      await page.getByRole('button', { name: /Income & super/ }).click()
      await page.getByRole('region', { name: 'You', exact: true })
        .getByLabel('Salary before tax, excluding super').fill(salary)
      await editInvestments(page)
    },
  },
  {
    name: 'Debt Recycling',
    worker: /^\/assets\/debtRecyclingCalculation\.worker-[\w.-]+\.js$/,
    open: (page: Page) => page.goto('/debt-recycling'),
    edit: async (page: Page) => {
      // The example repayment is too low to amortise the edited loan balance.
      await page.getByLabel('Required monthly mortgage repayment').fill(monthlyRepayment)
      await editLoanBalance(page)
      await page.getByLabel('Monthly excess cash').fill(monthlyExcessCash)
    },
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
  await page.getByRole('button', { name: 'Open FIRE Planner' }).click()
  await expect(footerLabel).toHaveText('Example figures')

  await page.goto('/debt-recycling')
  await page.reload()
  await expect(footerLabel).toHaveText('Example figures')
  expect(await storageLength()).toBe(0)
})
