import { expect, test, type Locator } from '@playwright/test'
import { assertNoOverflow, openDebtRecycling, openFirePlanner, waitForCurrent } from './a11yHelpers'
import { debtRecyclingLimits, fireLimits, relianceStatement } from '../helpers/estimateCopy'

async function checkMoneysmartLink(view: Locator) {
  const link = view.getByRole('link', { name: 'Choosing a financial adviser (Moneysmart) (opens in a new tab)', exact: true })
  await expect(link).toBeVisible()
  await expect(link).toHaveAttribute('href', 'https://moneysmart.gov.au/financial-advice/choosing-a-financial-adviser')
  await expect(link).toHaveAttribute('target', '_blank')
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
}

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test.describe(`About these estimates at ${width}px`, () => {
    test.use({ viewport: { width, height } })

    for (const calculator of ['FIRE Planner', 'Debt Recycling'] as const) {
      test(`${calculator} shows the rule currency and opens assumptions from Results`, async ({ page }) => {
        const fire = calculator === 'FIRE Planner'
        const openCalculator = fire ? openFirePlanner : openDebtRecycling

        await page.clock.setFixedTime(new Date('2027-03-19T12:00:00'))
        await openCalculator(page)
        await waitForCurrent(page)

        const block = page.getByRole('region', { name: 'About these estimates', exact: true })
        const statement = block.getByText(relianceStatement('25 November 2026'), { exact: true })
        const notice = block.getByText('Government rules may be out of date', { exact: true })
        await expect(statement).toBeVisible()
        await expect(notice).toHaveCount(0)

        await page.clock.setFixedTime(new Date('2027-03-20T12:00:00'))
        await page.reload()
        await waitForCurrent(page)
        await expect(statement).toBeVisible()
        await expect(notice).toBeVisible()
        await expect(block.locator('[aria-live], [role="status"], [role="alert"]')).toHaveCount(0)
        await expect(block.getByText(fire ? fireLimits : debtRecyclingLimits)).toBeVisible()
        await checkMoneysmartLink(block)
        await assertNoOverflow(page, calculator)

        const previous = block.locator('xpath=preceding-sibling::*[1]')
        await expect(previous).toContainText(fire ? 'Estimated retirement date' : 'Compared at')
        if (fire) {
          await expect(block.locator('xpath=following-sibling::*[1]')).toContainText('Investments needed when you retire')
        }

        const summary = page.locator('summary').filter({ hasText: fire ? /^Important assumptions$/ : /^Details/ })
        const details = summary.locator('..')
        await expect(details).toHaveJSProperty('open', false)
        const link = block.getByRole('link', { name: 'All assumptions and limits', exact: true })
        await link.focus()
        await page.keyboard.press('Enter')
        await expect(details).toHaveJSProperty('open', true)
        const target = fire ? summary : details.getByRole('heading', { name: 'Assumptions and limitations', exact: true })
        await expect(target).toBeFocused()
        await assertNoOverflow(page, calculator)
      })
    }

    test('About repeats the reliance statement and Moneysmart link', async ({ page }) => {
      await page.goto('/about')
      const main = page.getByRole('main')
      await expect(main.getByText(relianceStatement('25 November 2026'), { exact: true })).toBeVisible()
      await expect(main.getByText('Your calculator figures are processed and saved in this browser. No account is required.', { exact: true })).toBeVisible()
      await checkMoneysmartLink(main)
      await assertNoOverflow(page, 'About')
    })
  })
}
