import { expect } from '@playwright/test'
import { editDebtRecyclingInputs, editFireInputs, waitForCurrent } from './calculatorActions'
import { isAnalyticsRequest, test, type RecordedRequest } from './network'

function expectSequence(requests: RecordedRequest[], expected: string[]) {
  return expect.poll(() => requests
    .map(({ url }) => new URL(url))
    .filter(isAnalyticsRequest)
    .map(({ search }) => search)).toEqual(expected)
}

test('FIRE sends page views, result section opens and confirmed resets in order', async ({ page, requests }) => {
  const openFire = page.getByRole('button', { name: 'Open FIRE Planner' })
  const importantAssumptions = page.locator('summary').filter({ hasText: /^Important assumptions$/ })
  const reset = page.getByRole('button', { name: 'Reset calculator to example figures', exact: true })
  const expected = ['?p=/']

  await page.goto('/')
  await expectSequence(requests, expected)

  await openFire.click()
  await waitForCurrent(page)
  expected.push('?p=/fire')
  await expectSequence(requests, expected)

  await editFireInputs(page)
  await page.locator(':focus').blur()
  await waitForCurrent(page)
  await expectSequence(requests, expected)

  await importantAssumptions.click()
  expected.push('?p=fire-section-important-assumptions&e=true')
  await expectSequence(requests, expected)

  await importantAssumptions.click()
  await expect(importantAssumptions.locator('..')).toHaveJSProperty('open', false)
  await importantAssumptions.click()
  await expect(importantAssumptions.locator('..')).toHaveJSProperty('open', true)
  await expectSequence(requests, expected)

  await page.getByText('Government values used', { exact: true }).click()
  expected.push('?p=fire-section-government-values&e=true')
  await expectSequence(requests, expected)

  await page.getByRole('button', { name: 'Methodology and assumptions' }).click()
  expected.push('?p=fire-section-methodology&e=true', '?p=/')
  await expectSequence(requests, expected)

  await openFire.click()
  expected.push('?p=/fire')
  await expectSequence(requests, expected)

  page.once('dialog', (dialog) => dialog.dismiss())
  await reset.click()
  await expectSequence(requests, expected)

  page.once('dialog', (dialog) => dialog.accept())
  await reset.click()
  await waitForCurrent(page)
  expected.push('?p=fire-reset&e=true')
  await expectSequence(requests, expected)
})

test('Debt Recycling sends only the two result section opens and the confirmed reset', async ({ page, requests }) => {
  const expected = ['?p=/debt-recycling']

  await page.goto('/debt-recycling')
  await waitForCurrent(page)
  await expectSequence(requests, expected)

  await editDebtRecyclingInputs(page)
  await page.locator(':focus').blur()
  await waitForCurrent(page)
  await expectSequence(requests, expected)

  await page.getByText('Investment assumptions', { exact: true }).click()
  await expectSequence(requests, expected)

  await page.getByText('Details', { exact: true }).click()
  expected.push('?p=dr-section-details&e=true')
  await expectSequence(requests, expected)

  await page.getByText('Compare loan split strategies', { exact: true }).click()
  expected.push('?p=dr-section-loan-split-comparison&e=true')
  await expectSequence(requests, expected)

  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Reset Debt Recycling calculator', exact: true }).click()
  await waitForCurrent(page)
  expected.push('?p=dr-reset&e=true')
  await expectSequence(requests, expected)
})

test('Back sends a page view for the restored view', async ({ page, requests }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open Debt Recycling' }).click()
  await waitForCurrent(page)
  await page.goBack()
  await expectSequence(requests, ['?p=/', '?p=/debt-recycling', '?p=/'])
})

test('Home methodology link sends a section open without another page view', async ({ page, requests }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Methodology and assumptions' }).click()
  await expectSequence(requests, ['?p=/', '?p=fire-section-methodology&e=true'])
})

test('only the load page view includes an external referrer origin', async ({ page, requests }) => {
  await page.goto('/', { referer: 'https://www.example.com/some/path?q=secret' })
  expect(await page.evaluate(() => document.referrer)).toMatch(/^https:\/\/www\.example\.com\//)
  const firstView = '?p=/&r=https%3A%2F%2Fwww.example.com'
  await expectSequence(requests, [firstView])

  await page.getByRole('button', { name: 'Open FIRE Planner' }).click()
  await expectSequence(requests, [firstView, '?p=/fire'])
})
