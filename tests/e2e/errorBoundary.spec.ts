import { expect, test } from '@playwright/test'

// UI_DESIGN §23 Security posture (D22): a render error shows a fixed message, with no details and no logging.
test('replaces a crashed page with a fixed message and logs nothing', async ({ page }) => {
  const consoleMessages: string[] = []
  const pageErrors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') consoleMessages.push(message.text())
  })
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.route('**/src/features/debt-recycling/DebtRecyclingPage.tsx', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `export function DebtRecyclingPage() { throw new Error('Mortgage mortgage-1 balance 987654 cannot be repaid') }`,
  }))

  await page.goto('/debt-recycling')

  await expect(page.getByRole('alert')).toHaveText('Something went wrong. Reload the page to try again.')
  await expect(page.getByText(/987654/)).toHaveCount(0)
  expect(consoleMessages).toEqual([])
  expect(await page.evaluate(() => localStorage.length)).toBe(0)
  expect(pageErrors).toEqual([])
})
