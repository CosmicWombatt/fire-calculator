import { expect, test } from '@playwright/test'
import { about, directRoutes, expectRoute } from '../helpers/routeChecks'
import { assertNoOverflow, saveScreenshot } from './a11yHelpers'

const [, , , , terms, privacy, changes] = directRoutes
const footerLinks = ['Terms', 'Privacy', 'Changes', 'Report a problem']

for (const [path] of directRoutes) {
  test(`one site footer follows main on ${path}`, async ({ page }) => {
    await page.goto(path)
    const footer = page.getByRole('contentinfo')
    await expect(footer).toHaveCount(1)
    await expect(footer.getByRole('link')).toHaveText(footerLinks)
    await expect(footer.getByRole('link', { name: 'Report a problem' })).toHaveAttribute(
      'href', 'mailto:ockercalcs@gmail.com?subject=Ocker%20Calcs%20problem%20report',
    )
    await expect(page.locator('main ~ footer')).toHaveCount(1)
    if (path === '/fire' || path === '/debt-recycling') {
      await expect(page.getByRole('main').locator('footer.app-footer')).toHaveCount(1)
    }
  })
}

const termsText = `Terms of use

Last updated 30 November 2026.

Ocker Calcs is a free website with two calculators, the FIRE Planner and Debt Recycling. By using it, you agree to these terms.

Free to use

Ocker Calcs is free. There are no accounts, ads or paid features. It is provided as is, and it can change or stop at any time.

Estimates, not advice

The calculators give estimates based only on the figures and assumptions you enter. Actual results will differ. They're estimates, not personal financial, tax or credit advice. They don't recommend any strategy or financial product, and they don't consider your wider objectives, financial situation or needs.

These calculators aren't intended to be relied on when making a decision about a financial product. Before making a financial decision, consider getting advice from a licensed financial adviser (an Australian financial services licensee), and for tax, a registered tax agent.

The calculators are for Australian residents for tax purposes.

Government rules

The tax, super and Age Pension rules are current to 25 November 2026. Rules change, and a change may not be included straight away. The results show this date, and say so when the rules may be out of date.

Your figures and decisions

You're responsible for the figures you enter and for the decisions you make.

Mistakes and liability

The calculators are tested, as described in How the calculators have been checked, but they can still contain mistakes. Corrections that change results are listed on the Changes page.

To the extent permitted by law, the person who runs Ocker Calcs isn't liable for any loss or damage arising from your use of the site or its results.

Nothing in these terms excludes, restricts or changes any right you have under the Australian Consumer Law or the ASIC Act that can't lawfully be excluded, restricted or changed.

Donations

Donations through Ko-fi are optional gifts. They don't buy advice, support or features, and they aren't tax deductible. Ko-fi's own terms apply on its website.

Who runs Ocker Calcs

Ocker Calcs is run by an individual, not a company. Contact: ockercalcs@gmail.com. Replies cover how the calculators work and problems with them. They never cover what to do with your money, super, loan or tax.

Changes to these terms

These terms can change. The date at the top shows when they last changed.`

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test(`footer navigation, Terms and Changes at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    const footer = page.getByRole('contentinfo')
    const main = page.getByRole('main')
    for (const [route, label] of [[terms, 'Terms'], [privacy, 'Privacy'], [changes, 'Changes']] as const) {
      const link = footer.getByRole('link', { name: label, exact: true })
      await expect(link).toHaveAttribute('href', route[0])
      await link.click()
      await expectRoute(page, route)
      await expect(main).toBeFocused()
      await assertNoOverflow(page, route[0])
      if (route !== privacy) await saveScreenshot(page, testInfo, `${label}-${width}`)
    }

    await expect(main).toHaveText([
      'Changes',
      'Each release of Ocker Calcs, newest first. A release that changes results has a new calculator version.',
      '1 December 2026',
      'Release release-2026-12-01-5 · Calculator version 2026.12.1',
      'Results changed: Yes',
      'The example investment return is now 8.0% a year, based on 30 years of share index returns, and plans run to age 92 by default. Example results in both calculators change.',
      'Added a Max super choice for extra super contributions.',
      "Sequence risk now shows when a stress test first runs short and how much spending isn't covered, counting only money that can be reached at the time.",
      '1 December 2026',
      'Release release-2026-12-01-4 · Calculator version 2026.12.0',
      'Results changed: No',
      'Shorter wording in the FIRE Planner capital summary.',
      '1 December 2026',
      'Release release-2026-12-01-3 · Calculator version 2026.12.0',
      'Results changed: No',
      'Clearer layout and wording in both calculators: FIRE Planner results come first, and each Sequence risk scenario shows its returns.',
      'Interest rates show two decimal places, and the Privacy page is shorter.',
      '1 December 2026',
      'Release release-2026-12-01 · Calculator version 2026.12.0',
      'Results changed: No',
      'First public release.',
    ].join(' '), { useInnerText: true })

    await footer.getByRole('link', { name: 'Terms', exact: true }).click()
    await expect(main).toHaveText(termsText, { useInnerText: true })
    await expect(main.getByRole('heading', { level: 2 })).toHaveText([
      'Free to use', 'Estimates, not advice', 'Government rules', 'Your figures and decisions',
      'Mistakes and liability', 'Donations', 'Who runs Ocker Calcs', 'Changes to these terms',
    ])
    await expect(main.getByRole('link', { name: 'ockercalcs@gmail.com' })).toHaveAttribute('href', 'mailto:ockercalcs@gmail.com')
    const checks = main.getByRole('link', { name: 'How the calculators have been checked' })
    await expect(checks).toHaveAttribute('href', '/about')
    await checks.click()
    await expectRoute(page, about)
    await expect(page.locator('#calculator-checks')).toBeFocused()

    await page.goBack()
    const changesLink = main.getByRole('link', { name: 'Changes', exact: true })
    await expect(changesLink).toHaveAttribute('href', '/changes')
    await changesLink.click()
    await expectRoute(page, changes)
    await expect(main).toBeFocused()
  })
}

for (const width of [1440, 1000]) {
  for (const path of ['/fire', '/debt-recycling']) {
    test(`the calculator footer spans main at ${width}px on ${path}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(path)
      const main = await page.getByRole('main').boundingBox()
      const footer = await page.locator('main footer.app-footer').boundingBox()
      expect(main).not.toBeNull()
      expect(footer).not.toBeNull()
      expect(Math.abs(footer!.width - main!.width)).toBeLessThanOrEqual(1)
      expect(Math.abs(footer!.x - main!.x)).toBeLessThanOrEqual(1)
    })
  }
}
