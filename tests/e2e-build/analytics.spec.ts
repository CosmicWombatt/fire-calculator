import { expect, type Page } from '@playwright/test'
import { editDebtRecyclingInputs, editFireInputs, waitForCurrent } from './calculatorActions'
import { isAnalyticsRequest, previewOrigin, sentinels, test, type RecordedRequest } from './network'

function expectSequence(requests: RecordedRequest[], expected: string[]) {
  return expect.poll(() => requests
    .map(({ url }) => new URL(url))
    .filter(isAnalyticsRequest)
    .map(({ search }) => search)).toEqual(expected)
}

function goHome(page: Page) {
  return page.getByRole('button', { name: 'Home', exact: true }).click()
}

test('the Vite preview origin sends no usage counts', async ({ page, requests }) => {
  await page.goto(previewOrigin + '/')
  await page.getByRole('button', { name: 'Open FIRE Planner', exact: true }).click()
  await waitForCurrent(page)
  await editFireInputs(page)
  await page.locator(':focus').blur()
  await waitForCurrent(page)

  const importantAssumptions = page.locator('summary').filter({ hasText: /^Important assumptions$/ })
  await importantAssumptions.click()
  await expect(importantAssumptions.locator('..')).toHaveJSProperty('open', true)

  await page.getByRole('button', { name: 'Debt Recycling', exact: true }).click()
  await expect(page).toHaveURL(previewOrigin + '/debt-recycling')
  await page.getByRole('button', { name: 'About', exact: true }).click()
  await expect(page).toHaveURL(previewOrigin + '/about')

  await page.waitForTimeout(300)
  expect(requests.map(({ url }) => new URL(url)).filter(isAnalyticsRequest)).toEqual([])
})

async function seedDraft(page: Page, requests: RecordedRequest[], key: string, value: string) {
  await page.goto('/')
  await expectSequence(requests, ['?p=/'])
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), { key, value })
  requests.splice(0)
}

for (const path of ['/fire', '/debt-recycling']) {
  test(`opening About the example figures on ${path} sends no usage count`, async ({ page, requests }) => {
    await page.goto(path)
    const expected = [`?p=${path}`]
    await expectSequence(requests, expected)

    await page.getByRole('link', { name: 'About the example figures', exact: true }).click()
    const summary = page.locator('summary', { hasText: /^About the example figures$/ })
    await expect(summary).toBeFocused()
    await expect(summary.locator('..')).toHaveJSProperty('open', true)
    await page.keyboard.press('Enter')
    await expect(summary.locator('..')).toHaveJSProperty('open', false)
    await page.keyboard.press('Enter')
    await expect(summary.locator('..')).toHaveJSProperty('open', true)

    await goHome(page)
    await expectSequence(requests, [...expected, '?p=/'])
  })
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

  await page.locator('summary').filter({ hasText: /^Projection by year$/ }).click()
  expected.push('?p=fire-section-projection-by-year&e=true')
  await expectSequence(requests, expected)

  await page.getByRole('button', { name: 'Methodology and assumptions' }).click()
  expected.push('?p=fire-section-methodology&e=true', '?p=/')
  await expectSequence(requests, expected)

  await openFire.click()
  expected.push('?p=/fire')
  await expectSequence(requests, expected)

  await waitForCurrent(page)
  const reconciliation = page.locator('summary').filter({ hasText: /^How this total adds up$/ })
  await expect(reconciliation.locator('..')).toHaveJSProperty('open', false)
  await reconciliation.focus()
  await page.keyboard.press('Enter')
  await expect(reconciliation.locator('..')).toHaveJSProperty('open', true)
  await page.getByRole('button', { name: 'How this is calculated', exact: true }).click()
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
  await goHome(page)
  expected.push('?p=fire-reset&e=true', '?p=/')
  await expectSequence(requests, expected)
})

test('Debt Recycling sends only the result section opens, exports and confirmed reset', async ({ page, requests }) => {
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

  await page.locator('.dr-split-comparison > summary').click()
  expected.push('?p=dr-section-loan-split-comparison&e=true')
  await expectSequence(requests, expected)

  const beforeYearly = requests.length
  const yearly = page.getByText('Year by year', { exact: true })
  await yearly.click()
  const yearlyEvents = ['?p=dr-section-yearly-breakdown&e=true']
  expected.push(...yearlyEvents)
  await expectSequence(requests, expected)
  await yearly.click()
  await yearly.click()

  for (const [label, format] of [
    ['Download yearly breakdown (CSV)', 'csv'],
    ['Download scenario summary', 'summary'],
  ]) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: label, exact: true }).click(),
    ])
    expect(await download.failure()).toBeNull()
    const query = `?p=dr-export-${format}&e=true`
    yearlyEvents.push(query)
    expected.push(query)
    await expectSequence(requests, expected)
  }
  expect(requests.slice(beforeYearly).map(({ url }) => new URL(url).search)).toEqual(yearlyEvents)

  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Reset Debt Recycling calculator', exact: true }).click()
  await waitForCurrent(page)
  await goHome(page)
  expected.push('?p=dr-reset&e=true', '?p=/')
  await expectSequence(requests, expected)
})

test('Back sends a page view for the restored view', async ({ page, requests }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open Debt Recycling' }).click()
  await waitForCurrent(page)
  await page.goBack()
  await expectSequence(requests, ['?p=/', '?p=/debt-recycling', '?p=/'])
  await page.getByRole('button', { name: 'Open FIRE Planner' }).click()
  await expectSequence(requests, ['?p=/', '?p=/debt-recycling', '?p=/', '?p=/fire'])
})

test('Home methodology link sends a section open without another page view', async ({ page, requests }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Methodology and assumptions' }).click()
  await expectSequence(requests, ['?p=/', '?p=fire-section-methodology&e=true'])
  await page.getByRole('button', { name: 'Open FIRE Planner' }).click()
  await expectSequence(requests, ['?p=/', '?p=fire-section-methodology&e=true', '?p=/fire'])
})

test('only the load page view includes an external referrer origin', async ({ page, requests }) => {
  await page.goto('/', { referer: 'https://www.example.com/some/path?q=secret' })
  expect(await page.evaluate(() => document.referrer)).toMatch(/^https:\/\/www\.example\.com\//)
  const firstView = '?p=/&r=https%3A%2F%2Fwww.example.com'
  await expectSequence(requests, [firstView])

  await page.getByRole('button', { name: 'Open FIRE Planner' }).click()
  await expectSequence(requests, [firstView, '?p=/fire'])
  await goHome(page)
  await expectSequence(requests, [firstView, '?p=/fire', '?p=/'])
})

test('counts a corrupt FIRE draft once when the planner opens', async ({ page, requests }) => {
  await seedDraft(page, requests, 'fire-calculator:scenario', '{not json')
  await page.reload()
  await expectSequence(requests, ['?p=/'])

  const openFire = page.getByRole('button', { name: 'Open FIRE Planner' })
  const expected = ['?p=/', '?p=/fire', '?p=error-saved-draft-unreadable-fire&e=true']
  await openFire.click()
  await expectSequence(requests, expected)

  await editFireInputs(page)
  await page.locator(':focus').blur()
  await waitForCurrent(page)
  await expectSequence(requests, expected)

  await goHome(page)
  await openFire.click()
  await goHome(page)
  await expectSequence(requests, [...expected, '?p=/', '?p=/fire', '?p=/'])
})

test('counts a pre-v6 FIRE draft using the same code as a corrupt draft', async ({ page, requests }) => {
  await seedDraft(page, requests, 'fire-calculator:scenario', '{"version":5,"draft":{}}')
  await page.reload()
  await expectSequence(requests, ['?p=/'])

  const expected = ['?p=/', '?p=/fire', '?p=error-saved-draft-unreadable-fire&e=true']
  await page.getByRole('button', { name: 'Open FIRE Planner' }).click()
  await expectSequence(requests, expected)
  await goHome(page)
  await expectSequence(requests, [...expected, '?p=/'])
})

test('counts a corrupt Debt Recycling draft after the page view', async ({ page, requests }) => {
  await seedDraft(page, requests, 'fire-calculator:debt-recycling-scenario', '{not json')
  await page.goto('/debt-recycling')
  const expected = ['?p=/debt-recycling', '?p=error-saved-draft-unreadable-dr&e=true']
  await expectSequence(requests, expected)
  await goHome(page)
  await expectSequence(requests, [...expected, '?p=/'])
})

test('holds a failed Debt Recycling save until the next page view', async ({ page, requests }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Storage is full', 'QuotaExceededError') }
  })
  await page.goto('/debt-recycling')
  await expectSequence(requests, ['?p=/debt-recycling'])
  await page.getByLabel('Current home loan balance').fill('500000')
  await expect(page.locator('.app-footer > span')).toHaveText('Not saved on this device')
  await waitForCurrent(page)
  await expectSequence(requests, ['?p=/debt-recycling'])

  await goHome(page)
  await expectSequence(requests, ['?p=/debt-recycling', '?p=error-storage-unavailable-dr&e=true', '?p=/'])
})

test('counts a failed Debt Recycling deletion immediately after reset', async ({ page, requests }) => {
  await page.addInitScript(() => {
    Storage.prototype.removeItem = () => { throw new DOMException('Cannot remove saved draft', 'SecurityError') }
  })
  await page.goto('/debt-recycling')
  await page.getByLabel('Current home loan balance').fill('500000')
  await expect(page.locator('.app-footer > span')).toHaveText('Saved on this device')
  await expectSequence(requests, ['?p=/debt-recycling'])

  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Reset Debt Recycling calculator', exact: true }).click()
  const expected = ['?p=/debt-recycling', '?p=dr-reset&e=true', '?p=error-reset-not-deleted-dr&e=true']
  await expectSequence(requests, expected)
  await goHome(page)
  await expectSequence(requests, [...expected, '?p=/'])
})


test('holds a failed FIRE save until the next page view', async ({ page, requests }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Storage is full', 'QuotaExceededError') }
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Open FIRE Planner' }).click()
  const expected = ['?p=/', '?p=/fire']
  await expectSequence(requests, expected)
  await editFireInputs(page)
  await page.locator(':focus').blur()
  await expect(page.locator('.app-footer > span')).toHaveText('Not saved on this device')
  await waitForCurrent(page)
  await expectSequence(requests, expected)

  await goHome(page)
  await expectSequence(requests, [...expected, '?p=error-storage-unavailable-fire&e=true', '?p=/'])
})

test('counts a failed FIRE deletion immediately after reset', async ({ page, requests }) => {
  await page.addInitScript(() => {
    Storage.prototype.removeItem = () => { throw new DOMException('Cannot remove saved draft', 'SecurityError') }
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Open FIRE Planner' }).click()
  await editFireInputs(page)
  await page.locator(':focus').blur()
  await waitForCurrent(page)
  await expect(page.locator('.app-footer > span')).toHaveText('Saved on this device')
  const expected = ['?p=/', '?p=/fire']
  await expectSequence(requests, expected)

  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Reset calculator to example figures', exact: true }).click()
  expected.push('?p=fire-reset&e=true', '?p=error-reset-not-deleted-fire&e=true')
  await expectSequence(requests, expected)
  await goHome(page)
  await expectSequence(requests, [...expected, '?p=/'])
})

test('FIRE downloads send exactly one event per click without transmitting entered values', async ({ page, requests }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open FIRE Planner' }).click()
  await waitForCurrent(page)
  await expectSequence(requests, ['?p=/', '?p=/fire'])

  await editFireInputs(page)
  await page.locator(':focus').blur()
  await waitForCurrent(page)
  const beforeExport = requests.length
  const expected: string[] = []

  for (const [label, format] of [
    ['Download monthly projection (CSV)', 'csv'],
    ['Download scenario summary', 'summary'],
    ['Download monthly projection (CSV)', 'csv'],
  ] as const) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: label, exact: true }).click(),
    ])
    expect(await download.failure()).toBeNull()
    expected.push(`?p=fire-export-${format}&e=true`)
    await expect.poll(() => requests.slice(beforeExport).map(({ url }) => new URL(url).search)).toEqual(expected)
  }

  const exports = requests.slice(beforeExport)
  expect(exports).toHaveLength(expected.length)
  expect(exports.map(({ url }) => new URL(url).search)).toEqual(expected)
  for (const { url, method, postData } of exports) {
    expect(isAnalyticsRequest(new URL(url))).toBe(true)
    expect(method).toBe('POST')
    expect(postData).toBeNull()
    for (const sentinel of sentinels) expect(decodeURIComponent(url)).not.toContain(sentinel)
  }
})

test('footer navigation sends only the destination page views', async ({ page, requests }) => {
  await page.goto('/')
  const expected = ['?p=/']
  await expectSequence(requests, expected)
  const footer = page.getByRole('contentinfo')

  for (const [label, path] of [['Terms', '/terms'], ['Privacy', '/privacy'], ['Changes', '/changes']]) {
    await footer.getByRole('link', { name: label, exact: true }).click()
    expected.push(`?p=${path}`)
    await expectSequence(requests, expected)
  }

  // Cancel the mail app launch while letting the page's click handlers run.
  await page.evaluate(() => document.addEventListener('click', (event) => event.preventDefault(), { once: true }))
  await footer.getByRole('link', { name: 'Report a problem', exact: true }).click()
  await goHome(page)
  expected.push('?p=/')
  await expectSequence(requests, expected)
})
