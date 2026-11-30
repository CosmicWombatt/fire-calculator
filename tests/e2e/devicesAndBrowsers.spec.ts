import { expect, test, type Page } from '@playwright/test'

const noWorkersMessage = "This browser can't run the calculation. The calculators need Web Workers, which this browser doesn't support or has turned off. They work in current versions of Chrome, Edge, Firefox and Safari."
const footerLabel = (page: Page) => page.locator('.app-footer > span')

async function fireInvestments(page: Page) {
  await page.getByRole('button', { name: /Investments/ }).click()
  return page.getByRole('textbox', { name: 'Investments outside super', exact: true })
}

async function expectNoWorkers(page: Page) {
  await expect(page.getByRole('heading', { name: 'Results unavailable', exact: true })).toBeVisible()
  await expect(page.getByRole('status').getByText('Calculation error', { exact: true })).toBeVisible()
  await expect(page.getByText(noWorkersMessage, { exact: true })).toBeVisible()
}

for (const path of ['/fire', '/debt-recycling']) {
  test(`explains missing Web Workers on ${path} and still saves edits`, async ({ page }) => {
    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    await page.addInitScript(() => {
      Object.defineProperty(window, 'Worker', { value: undefined })
    })

    await page.goto(path)
    await expectNoWorkers(page)
    if (path === '/fire') {
      await (await fireInvestments(page)).fill('123456')
    } else {
      await page.getByLabel('Current home loan balance').fill('500000')
    }
    await expect(footerLabel(page)).toHaveText('Saved on this device')
    await expectNoWorkers(page)
    expect(consoleErrors).toEqual([])
  })
}

test('explains unavailable Web Workers when construction throws', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'Worker', {
      value: class {
        constructor() {
          throw new DOMException('Workers are disabled', 'SecurityError')
        }
      },
    })
  })

  await page.goto('/fire')
  await expectNoWorkers(page)
})

test('saves drafts within a private context and starts fresh in another', async ({ browser, baseURL }) => {
  const firstContext = await browser.newContext({ baseURL })
  try {
    const page = await firstContext.newPage()
    await page.goto('/fire')
    await (await fireInvestments(page)).fill('123456')
    await expect(footerLabel(page)).toHaveText('Saved on this device')

    await page.reload()
    await expect(footerLabel(page)).toHaveText('Saved on this device')
    await expect(await fireInvestments(page)).toHaveValue('123456')
  } finally {
    await firstContext.close()
  }

  const secondContext = await browser.newContext({ baseURL })
  try {
    const page = await secondContext.newPage()
    await page.goto('/fire')
    await expect(footerLabel(page)).toHaveText('Example figures')
  } finally {
    await secondContext.close()
  }
})
