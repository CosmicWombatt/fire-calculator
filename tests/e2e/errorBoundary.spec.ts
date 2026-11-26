import { expect, test } from '@playwright/test'

// UI_DESIGN §23 Security posture (D22): a render error shows a fixed message, with no details and no logging.
test('replaces a crashed page with a fixed message and logs nothing', async ({ page }) => {
  const consoleMessages: string[] = []
  const pageErrors: string[] = []
  const heldErrors: unknown[][] = []
  await page.exposeFunction('recordHeldError', (...args: unknown[]) => { heldErrors.push(args) })
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') consoleMessages.push(message.text())
  })
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.route('**/src/features/debt-recycling/DebtRecyclingPage.tsx', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `
      import { analytics } from '/src/analytics/index.ts'
      const holdError = analytics.holdError
      analytics.holdError = (...args) => {
        window.recordHeldError(...args)
        holdError(...args)
      }
      export function DebtRecyclingPage() {
        throw new Error('Mortgage mortgage-1 balance 987654 cannot be repaid')
      }
    `,
  }))

  await page.goto('/debt-recycling')

  await expect(page.getByRole('alert')).toHaveText('Something went wrong. Reload the page to try again.')
  await expect(page.getByText(/987654/)).toHaveCount(0)
  await expect.poll(() => heldErrors).toEqual([['render_failed', 'debt_recycling']])
  expect(consoleMessages).toEqual([])
  expect(await page.evaluate(() => localStorage.length)).toBe(0)
  expect(pageErrors).toEqual([])
})
