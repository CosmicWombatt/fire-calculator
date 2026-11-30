import { expect, test } from '@playwright/test'

import { previewOrigin } from './network'

const budgetMs = 2_500

test('example calculations finish within the slow-phone budget', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'CPU throttling uses Chromium CDP.')
  test.setTimeout(30_000)

  const context = await browser.newContext()
  try {
    for (const path of ['/fire', '/debt-recycling']) {
      const page = await context.newPage()
      const session = await context.newCDPSession(page)
      await session.send('Emulation.setCPUThrottlingRate', { rate: 4 })
      await page.addInitScript(() => {
        // Mark the status as it reaches the DOM, using the navigation time origin.
        const observer = new MutationObserver(() => {
          const label = document.querySelector('.calculation-status[data-phase="current"] span:nth-child(2)')
          if (label?.textContent !== 'Results up to date') return
          performance.mark('example-results-ready')
          observer.disconnect()
        })
        observer.observe(document, { childList: true, subtree: true, characterData: true, attributes: true })
      })

      await page.goto(previewOrigin + path)
      await expect(page.getByText('Results up to date', { exact: true })).toBeVisible({ timeout: 15_000 })
      const readyAt = await page.evaluate(() => performance.getEntriesByName('example-results-ready')[0]?.startTime)
      expect.soft(readyAt, path).toBeLessThanOrEqual(budgetMs)
      await page.close()
    }
  } finally {
    await context.close()
  }
})
