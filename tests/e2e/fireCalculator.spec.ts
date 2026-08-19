import { expect, test } from '@playwright/test'

test('renders the primary and secondary result hierarchy with inspectable charts', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Model current', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Financial independence' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Required at FIRE' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Retirement assets' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Retirement funding' })).toBeVisible()
  await expect(page.getByText('Important assumptions and limitations')).toBeVisible()

  const slider = page.getByLabel('Inspect month').first()
  await slider.fill('0')
  await expect(page.locator('.result-chart').first().locator('.chart-tooltip')).toContainText('Accessible retirement assets')
})

test('never presents a restored invalid draft as current', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Mortgage/ }).click()
  await page.locator('summary', { hasText: 'Advanced mortgage assumptions' }).click()
  await page.getByLabel('Current principal').fill('500000')
  await page.getByLabel('Current offset balance').fill('1')
  await page.getByLabel('Emergency fund').fill('75000')
  await page.waitForTimeout(500)
  await page.reload()
  await expect(page.getByText('Check inputs', { exact: true })).toBeVisible()
  await expect(page.getByText('Model current', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Financial independence' })).toHaveCount(0)
})

test('handles rapid edits, mortgage strategies, responsive widths, and print media', async ({ page }) => {
  for (const width of [1440, 1024, 768]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    await page.getByRole('button', { name: /Investments/ }).click()
    const investments = page.getByLabel('Non-super investment balance')
    await investments.fill('100000')
    await investments.fill('110000')
    await investments.fill('120000')
    await expect(page.getByText('Model current', { exact: true })).toBeVisible({ timeout: 15_000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  }

  await page.getByRole('button', { name: /Mortgage/ }).click()
  await page.getByLabel('Pay off at retirement', { exact: true }).check()
  await expect(page.getByLabel('Pay off at retirement', { exact: true })).toBeChecked()
  await page.getByLabel('Continue repayments', { exact: true }).check()
  await expect(page.getByLabel('Continue repayments', { exact: true })).toBeChecked()

  await page.emulateMedia({ media: 'print' })
  await expect(page.getByRole('heading', { name: 'Financial independence' })).toBeVisible()
})
