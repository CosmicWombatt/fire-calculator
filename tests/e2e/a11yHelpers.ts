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
