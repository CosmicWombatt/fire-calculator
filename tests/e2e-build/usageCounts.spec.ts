import { expect, type Page } from '@playwright/test'
import { editFireInputs, waitForCurrent } from './calculatorActions'
import { origin, test, type RecordedRequest } from './network'

const storageKey = 'fire-calculator:analytics'
const homeNote = 'Your calculator figures are processed and saved in this browser. No account is required.'
const privacyNote = "This site counts page visits, the website that linked to it (if any), which result sections are opened, exports, resets and errors, to see how the calculators are used. The figures you enter, your results and your household details are never sent. No cookies are used, and nothing that identifies you is stored on this device. The counts go to GoatCounter, which stores them in Finland and Germany. GoatCounter records the visitor's country, but doesn't store IP addresses, and it forgets which browser sent a count after 8 hours."
const browserNotice = 'Usage counts are off because your browser asks sites not to track you.'

function crossOrigin(requests: RecordedRequest[]) {
  return requests.map(({ url }) => new URL(url)).filter((url) => url.origin !== origin)
}

function queries(requests: RecordedRequest[]) {
  return crossOrigin(requests).map(({ search }) => search)
}

async function expectNoCrossOriginAfterNavigation(page: Page, requests: RecordedRequest[], start = 0) {
  const recorded = () => crossOrigin(requests.slice(start))
  await expect.poll(recorded).toEqual([])
  await page.waitForTimeout(300)
  expect(recorded()).toEqual([])
}

function navigate(page: Page, name: 'Home' | 'About') {
  return page.getByRole('button', { name, exact: true }).click()
}

function usageCheckbox(page: Page) {
  return page.getByRole('checkbox', { name: 'Send usage counts', exact: true })
}

function privacyLink(page: Page) {
  return page.getByRole('link', { name: 'Privacy and usage counts', exact: true })
}

async function openFire(page: Page) {
  await page.getByRole('button', { name: 'Open FIRE Planner', exact: true }).click()
  await waitForCurrent(page)
}

async function reset(page: Page, name = 'Reset calculator to example figures') {
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name, exact: true }).click()
  await waitForCurrent(page)
}

function storedChoice(page: Page) {
  return page.evaluate((key) => localStorage.getItem(key), storageKey)
}

test('Global Privacy Control prevents any cross-origin request', async ({ page, requests }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true }))
  await page.goto('/')
  await openFire(page)
  await editFireInputs(page)
  await page.locator(':focus').blur()
  await waitForCurrent(page)
  await page.getByText('Important assumptions', { exact: true }).click()
  await page.getByText('Government values used', { exact: true }).click()
  await reset(page)

  await page.goto('/debt-recycling')
  await waitForCurrent(page)
  await page.getByText('Details', { exact: true }).click()
  await reset(page, 'Reset Debt Recycling calculator')
  await page.goto('/privacy')
  await expect(usageCheckbox(page)).not.toBeChecked()
  await expect(usageCheckbox(page)).toBeDisabled()
  const notice = page.getByText(browserNotice, { exact: true })
  await expect(notice).toBeVisible()
  await expect(notice).toHaveAttribute('id', /\S+/)
  await expect(usageCheckbox(page)).toHaveAttribute('aria-describedby', (await notice.getAttribute('id'))!)
  await expect(usageCheckbox(page)).toHaveAccessibleDescription(browserNotice)

  await page.goto('about:blank')
  await expectNoCrossOriginAfterNavigation(page, requests)
})

test('Do Not Track prevents any cross-origin request', async ({ page, requests }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'doNotTrack', { get: () => '1' }))
  await page.goto('/')
  await openFire(page)
  await page.getByText('Important assumptions', { exact: true }).click()
  await navigate(page, 'About')
  await privacyLink(page).click()
  await expect(usageCheckbox(page)).not.toBeChecked()
  await expect(usageCheckbox(page)).toBeDisabled()
  await expect(page.getByText(browserNotice, { exact: true })).toBeVisible()

  await page.goto('about:blank')
  await expectNoCrossOriginAfterNavigation(page, requests)
})

test('switching usage counts off blocks cross-origin requests through reset and reload', async ({ page, requests }) => {
  await page.goto('/privacy')
  await expect.poll(() => queries(requests)).toEqual(['?p=/privacy'])
  const offStart = requests.length
  await usageCheckbox(page).uncheck()
  expect(await storedChoice(page)).toBe('off')

  await navigate(page, 'Home')
  await openFire(page)
  await page.getByText('Important assumptions', { exact: true }).click()
  await reset(page)
  expect(await storedChoice(page)).toBe('off')

  await page.reload()
  await expectNoCrossOriginAfterNavigation(page, requests, offStart)
  expect(await storedChoice(page)).toBe('off')
  await navigate(page, 'Home')
  await openFire(page)
  await page.goto('/privacy', { referer: 'https://www.example.com/' })
  await expect(usageCheckbox(page)).not.toBeChecked()
  expect(await page.evaluate(() => document.referrer)).toBe('https://www.example.com/')
  await expectNoCrossOriginAfterNavigation(page, requests, offStart)

  await usageCheckbox(page).check()
  expect(await storedChoice(page)).toBeNull()
  await navigate(page, 'Home')
  await expect.poll(() => queries(requests)).toEqual(['?p=/privacy', '?p=/'])
})

test('a failed save turns usage counts off until reload', async ({ page, requests }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Storage is full', 'QuotaExceededError') }
  })
  await page.goto('/privacy')
  await expect.poll(() => queries(requests)).toEqual(['?p=/privacy'])
  const offStart = requests.length
  await usageCheckbox(page).uncheck()
  await expect(page.getByRole('status').getByText("This choice couldn't be saved on this device.", { exact: true })).toBeVisible()

  await navigate(page, 'Home')
  await openFire(page)
  await navigate(page, 'Home')
  await privacyLink(page).click()
  await expect(usageCheckbox(page)).not.toBeChecked()

  // Keep reload traffic separate so the closing document can be checked for late requests.
  await page.goto('about:blank')
  await expectNoCrossOriginAfterNavigation(page, requests, offStart)
  await page.goBack()
  await expect(usageCheckbox(page)).toBeChecked()
  await expect.poll(() => queries(requests)).toEqual(['?p=/privacy', '?p=/privacy'])
})

test('an unreadable choice starts off and accepts an explicit opt-in', async ({ page, requests }) => {
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => { throw new DOMException('Storage is blocked', 'SecurityError') }
  })
  await page.goto('/privacy')
  await expect(usageCheckbox(page)).not.toBeChecked()
  await page.reload()
  await expect(usageCheckbox(page)).not.toBeChecked()
  await expectNoCrossOriginAfterNavigation(page, requests)

  await usageCheckbox(page).check()
  await navigate(page, 'Home')
  await expect.poll(() => queries(requests)).toEqual(['?p=/'])
})

for (const [name, path] of [['Home', '/'], ['About', '/about']]) {
  test(`the ${name} privacy link focuses Privacy without a fragment and sends only its page view`, async ({ page, requests }) => {
    await page.goto(path)
    await expect.poll(() => queries(requests)).toEqual([`?p=${path}`])
    await expect(privacyLink(page)).toHaveAttribute('href', '/privacy')
    await privacyLink(page).click()
    await expect(page).toHaveURL(`${origin}/privacy`)
    await expect(page.locator('#main-content')).toBeFocused()
    const expected = [`?p=${path}`, '?p=/privacy']
    await expect.poll(() => queries(requests)).toEqual(expected)
    await page.goto('about:blank')
    expect(queries(requests)).toEqual(expected)
  })
}

test('Home, About and Privacy show the specified usage counts notes', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.local-data-note')).toHaveJSProperty('textContent', homeNote)
  await navigate(page, 'About')
  await expect(page.getByRole('main').getByText(homeNote, { exact: true })).toHaveJSProperty('textContent', homeNote)
  await privacyLink(page).click()
  await expect(page.locator('#privacy-usage-counts p').first()).toHaveJSProperty('textContent', privacyNote)
})

for (const calculator of ['FIRE Planner', 'Debt Recycling']) {
  test(`the ${calculator} checks link sends only the About page view`, async ({ page, requests }) => {
    await page.goto('/')
    await page.getByRole('button', { name: `Open ${calculator}`, exact: true }).click()
    await waitForCurrent(page)

    const beforeChecks = ['?p=/', calculator === 'FIRE Planner' ? '?p=/fire' : '?p=/debt-recycling']
    if (calculator === 'Debt Recycling') {
      await page.getByText('Details', { exact: true }).click()
      beforeChecks.push('?p=dr-section-details&e=true')
    }
    await expect.poll(() => queries(requests)).toEqual(beforeChecks)

    const name = 'How the calculators have been checked'
    await page.getByRole('button', { name, exact: true }).click()
    await expect(page).toHaveURL(`${origin}/about`)
    await expect(page.getByRole('region', { name, exact: true })).toBeFocused()
    const expected = [...beforeChecks, '?p=/about']
    await expect.poll(() => queries(requests)).toEqual(expected)
    await page.goto('about:blank')
    expect(queries(requests)).toEqual(expected)
  })
}
