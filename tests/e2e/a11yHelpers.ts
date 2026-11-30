import { expect, type Page, type TestInfo } from '@playwright/test'

export const CHECKED_VIEWPORTS = [
  [1440, 900], [1100, 900], [1024, 800], [768, 1024], [390, 844],
] as const

export async function openFirePlanner(page: Page): Promise<void> {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open FIRE Planner' }).click()
  await expect(page.getByRole('heading', { name: 'FIRE Planner', exact: true })).toBeVisible()
}

export async function openDebtRecycling(page: Page): Promise<void> {
  await page.goto('/debt-recycling')
  await expect(page.getByRole('heading', { name: 'Debt Recycling', exact: true })).toBeVisible()
}

export async function waitForCurrent(page: Page): Promise<void> {
  await expect(page.getByText('Results up to date', { exact: true })).toBeVisible({ timeout: 15_000 })
}

export async function waitForRecalculation(page: Page): Promise<void> {
  await expect(page.locator('.calculation-status')).toHaveAttribute('data-phase', /debouncing|calculating/)
  await waitForCurrent(page)
}

export async function openAllDisclosures(page: Page): Promise<void> {
  await page.evaluate(async () => {
    // UI_DESIGN §17 keeps the product Menu closed for the width check.
    const closedDisclosures = () => document.querySelectorAll<HTMLDetailsElement>(
      'details:not(.product-menu):not([open])',
    )
    const nextLayout = () => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    })

    do {
      for (const details of closedDisclosures()) details.open = true
      await nextLayout()
    } while (closedDisclosures().length > 0)
  })
}

export async function assertNoOverflow(page: Page, label: string): Promise<void> {
  const { scrollWidth, clientWidth, offenders } = await page.evaluate(() => {
    const root = document.documentElement
    const scrollRegions = ['.projection-by-year__region', '.dr-yearly-breakdown__region', '.dr-split-table-wrap']
    if (window.innerWidth <= 800) scrollRegions.push('.section-nav')
    const regionSelector = scrollRegions.join(', ')
    const offenders = []

    for (const element of document.querySelectorAll('*')) {
      // Start with the parent so the scroll regions' own edges are checked.
      if (!element.matches(regionSelector) && element.parentElement?.closest(regionSelector)) continue
      const { width, height, right } = element.getBoundingClientRect()
      if (width === 0 || height === 0 || right <= window.innerWidth + 1) continue
      if (getComputedStyle(element).visibility === 'hidden') continue
      offenders.push({ tag: element.tagName, class: element.getAttribute('class') ?? '', right })
    }

    return { scrollWidth: root.scrollWidth, clientWidth: root.clientWidth, offenders }
  })

  expect(scrollWidth <= clientWidth && offenders.length === 0, [
    label,
    `Document scrollWidth ${scrollWidth}px, clientWidth ${clientWidth}px`,
    ...offenders.map(({ tag, class: className, right }) => `<${tag} class="${className}"> right edge ${right}px`),
  ].join('\n')).toBe(true)
}

export async function saveScreenshot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const path = testInfo.outputPath('screenshots', name + '.png')
  await page.screenshot({ path, fullPage: true })
  await testInfo.attach(name, { path, contentType: 'image/png' })
}

export async function unlinkedDescriptions(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const rows = '.field-row, .field, .expense-field, .bonus-super-choice, fieldset'
    const helpers = [
      '.field-help', '.field-error', '.plan-state-note', '.detail-value-help', '.returns-note',
      '.shared-input-guidance', '.expense-equivalent', '.field-control-with-unit > span:not(.numeric-control)',
      '.numeric-control__prefix', '.numeric-control__suffix', '.inline-detail:not(.returns-note) > p',
    ].join(', ')
    const controls = 'input, select, textarea, button, summary, fieldset, [role="radiogroup"]'
    const ids = (element: Element, attribute: string) =>
      (element.getAttribute(attribute) ?? '').trim().split(/\s+/).filter(Boolean)
    const selector = (element: Element) => element.id
      ? `#${CSS.escape(element.id)}`
      : element.localName + [...element.classList].map((name) => `.${CSS.escape(name)}`).join('')
    const describe = (element: Element) =>
      `${selector(element)} "${(element.textContent ?? '').trim().replace(/\s+/g, ' ')}"`
    const offenders: string[] = []

    for (const helper of document.querySelectorAll(helpers)) {
      const row = helper.closest(rows)
      if (row === null || !helper.getClientRects().length ||
        !helper.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true })) continue
      // Expanded detail is read through its disclosure, outside routine field descriptions.
      // A disclosure around the row still leaves that row's helpers subject to the audit.
      let disclosureContent = false
      for (let ancestor: Element | null = helper; ancestor !== null && ancestor !== row; ancestor = ancestor.parentElement) {
        if (ancestor.matches('details') &&
          !ancestor.querySelector(':scope > summary')?.contains(helper)) {
          disclosureContent = true
          break
        }
      }
      if (disclosureContent) continue
      const candidates = [...row.querySelectorAll(controls)]
      if (row.matches(controls)) candidates.push(row)

      if (helper.matches('.numeric-control__prefix, .numeric-control__suffix') &&
        helper.getAttribute('aria-hidden') === 'true') {
        // The visible symbol is represented by its spoken unit on the same input.
        const input = helper.closest('.numeric-control')?.querySelector('input')
        const unitId = input && ids(input, 'aria-describedby')[0]
        const unit = unitId ? document.getElementById(unitId) : null
        const spokenUnit = helper.textContent === '$' ? 'dollars' : 'percent'
        if (unit?.matches('.sr-only') && unit.textContent === spokenUnit &&
          unit.closest('.numeric-control') === input?.closest('.numeric-control')) continue
      }

      if (!helper.id || !candidates.some((control) => ids(control, 'aria-describedby').includes(helper.id))) {
        offenders.push(describe(helper))
      }
    }

    for (const element of document.querySelectorAll('[aria-describedby], [aria-labelledby]')) {
      for (const attribute of ['aria-describedby', 'aria-labelledby']) {
        for (const id of ids(element, attribute)) {
          if (document.getElementById(id) === null) {
            offenders.push(`${describe(element)} [${attribute}] references missing #${id}`)
          }
        }
      }
    }
    return offenders
  })
}

export async function assertTabOrder(
  page: Page,
  { firstStops = [], resetLabel }: { firstStops?: readonly string[]; resetLabel?: string } = {},
): Promise<void> {
  expect(await page.locator('[tabindex]').evaluateAll((elements) =>
    elements.filter((element) => Number(element.getAttribute('tabindex')) > 0).length,
  )).toBe(0)

  await page.evaluate(() => {
    // Reset Chromium's sequential starting point after in-app navigation.
    document.body.tabIndex = -1
    document.body.focus()
  })

  let reachedReset = false
  let previous = await page.evaluateHandle(() => document.body as Element)
  try {
    await expect(page.locator('body')).toBeFocused()
    for (let index = 0; index < 250; index++) {
      await page.keyboard.press('Tab')
      const stop = await page.evaluate((last: Element) => {
        const element = document.activeElement!
        if (element === document.body) return null

        const label = element.getAttribute('aria-label') ?? element.textContent?.trim()
        const description = element.id || element.getAttribute('name') || label || element.localName
        const { width, height } = element.getBoundingClientRect()
        const closedDetails = [...document.querySelectorAll('details:not([open])')].some((details) =>
          details.contains(element) && !details.querySelector(':scope > summary')?.contains(element),
        )
        const numericControl = element.matches('input') && element.closest('.numeric-control')
        const option = element.matches('input[type="radio"]') && getComputedStyle(element).opacity === '0'
          ? element.nextElementSibling
          : null
        const indicator = numericControl || option || element
        const style = getComputedStyle(indicator)
        return {
          label,
          description,
          following: Boolean(last.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING),
          visible: width > 0 && height > 0 && !closedDetails,
          outline: { style: style.outlineStyle, width: parseFloat(style.outlineWidth), color: style.outlineColor },
        }
      }, previous)

      if (stop === null) {
        expect(index).toBeGreaterThanOrEqual(firstStops.length)
        throw new Error('Reached the end of the document before Report a problem')
      }

      const context = `Tab stop ${index + 1} (${stop.description})`
      expect(stop.following, context).toBe(true)
      expect(stop.visible, context).toBe(true)
      expect.soft(stop.outline, context).toMatchObject({ style: 'solid', color: 'rgb(0, 33, 73)' })
      expect.soft(stop.outline.width, context).toBeGreaterThanOrEqual(2)
      if (index < firstStops.length) {
        await expect(page.locator(':focus'), context).toHaveAccessibleName(firstStops[index])
      }
      if (resetLabel !== undefined && stop.label === resetLabel) {
        await expect(page.getByRole('button', { name: resetLabel, exact: true })).toBeFocused()
        reachedReset = true
      }
      if (stop.label === 'Report a problem') {
        expect(reachedReset, 'Reached the site footer before Reset').toBe(resetLabel !== undefined)
        await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Report a problem' })).toBeFocused()
        return
      }

      await previous.dispose()
      previous = await page.evaluateHandle(() => document.activeElement!)
    }
    throw new Error('Tab walk exceeded 250 stops')
  } finally {
    await previous.dispose()
    await page.locator('body').evaluate((body) => body.removeAttribute('tabindex'))
  }
}
