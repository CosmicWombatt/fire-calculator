import { expect, test, type Page } from '@playwright/test'
import {
  openAllDisclosures,
  openDebtRecycling,
  openFirePlanner,
  waitForCurrent,
} from './a11yHelpers'

async function assertHitTargets(page: Page, narrow: boolean): Promise<void> {
  await openAllDisclosures(page)
  const menu = page.locator('.product-menu > summary')
  if (narrow) await menu.click()

  const failures = await page.evaluate((narrow) => {
    const targets = [...document.querySelectorAll('button, summary, select, input, a[href]')]
      .filter((element) => element.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true }))
      .map((element) => {
        const label = element instanceof HTMLInputElement && element.matches('[type="radio"], [type="checkbox"]')
          ? element.labels?.[0]
          : undefined
        const area = label ?? element
        const text = area.textContent?.trim() || element.getAttribute('aria-label') ||
          (element instanceof HTMLInputElement ? element.labels?.[0]?.textContent?.trim() : '') || element.id
        return {
          element,
          label,
          rect: area.getBoundingClientRect(),
          description: `<${element.localName} class="${element.className}"> "${text.replace(/\s+/g, ' ')}"`,
        }
      })

    return targets.flatMap((target) => {
      const { element, label, rect, description } = target
      const size = `${rect.width}px × ${rect.height}px`
      if (element.matches('input[type="radio"], input[type="checkbox"]')) {
        const expenseRadio = element.matches('.expense-behaviour input[type="radio"]')
        const minHeight = expenseRadio ? (narrow ? 44 : 40) : 24
        if (!label || rect.width < 24 || rect.height < minHeight) {
          return [`${description} has hit area ${size} (expected a label at least 24px × ${minHeight}px)`]
        }
        if (expenseRadio) {
          const { width, height } = element.getBoundingClientRect()
          if (width < 24 || height < 24) {
            return [`${description} is ${width}px × ${height}px (expected a radio at least 24px × 24px)`]
          }
        }
        return []
      }

      if (element.matches('.rule-provenance__version a') && rect.height < 24) {
        return [`${description} is ${size} (expected a source link at least 24px high)`]
      }
      if (element.matches('a[href]') && element.closest('p, li')) {
        if (rect.height >= 24) return []
        // Measure from the centre to the closest point on each other target's rectangle.
        // For a second undersized inline link, also require its 24px circle to be clear.
        const x = rect.left + rect.width / 2
        const y = rect.top + rect.height / 2
        const neighbour = targets.find((other) => {
          if (other === target) return false
          const { left, right, top, bottom, width, height } = other.rect
          const distance = Math.hypot(Math.max(left - x, x - right, 0), Math.max(top - y, y - bottom, 0))
          if (distance < 12) return true
          return height < 24 && other.element.matches('a[href]') && other.element.closest('p, li') &&
            Math.hypot(left + width / 2 - x, top + height / 2 - y) < 24
        })
        return neighbour ? [`${description} (${size}) is too close to ${neighbour.description} for the spacing exception`] : []
      }

      const touchAction = element.matches('summary, .text-action, .expense-remove, .calculator-entry__actions a')
      const minHeight = element.matches('input[type="range"]') ? 24 : narrow && touchAction ? 44 : 40
      return rect.height >= minHeight ? [] : [`${description} is ${size} (expected height ≥ ${minHeight}px)`]
    })
  }, narrow)

  if (narrow) await menu.click()
  expect.soft(failures, 'Undersized interactive targets').toEqual([])
}

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test(`interactive targets at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const narrow = width <= 800

    for (const [path, heading] of [
      ['/', 'Financial planning calculators'],
      ['/about', 'About these calculators'],
    ]) {
      await test.step(heading, async () => {
        await page.goto(path)
        await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible()
        await assertHitTargets(page, narrow)
      })
    }

    await test.step('FIRE Planner', async () => {
      await openFirePlanner(page)
      await waitForCurrent(page)
      const navigation = page.getByRole('navigation', { name: 'Calculator sections' })
      await navigation.getByRole('button', { name: 'Your plan', exact: true }).click()
      await page.getByRole('group', { name: 'Extra super contributions', exact: true })
        .getByRole('radio', { name: 'On', exact: true }).check()
      await page.getByRole('group', { name: 'Work longer after reaching financial independence', exact: true })
        .getByRole('radio', { name: 'On', exact: true }).check()
      await page.getByRole('radiogroup', { name: 'Debt recycling', exact: true })
        .getByRole('radio', { name: 'On', exact: true }).check()
      await waitForCurrent(page)

      const sections = navigation.getByRole('button')
      await expect(sections).toHaveCount(7)
      for (const section of await sections.all()) {
        await test.step(await section.innerText(), async () => {
          await section.click()
          await expect(section).toHaveAttribute('aria-current', 'step')
          await assertHitTargets(page, narrow)
        })
      }
    })

    await test.step('Debt Recycling', async () => {
      await openDebtRecycling(page)
      await waitForCurrent(page)
      await assertHitTargets(page, narrow)
    })
  })
}

test('disclosure chevrons respect reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openDebtRecycling(page)
  await waitForCurrent(page)
  await expect(page.locator('.dr-disclosure-chevron').first()).toHaveCSS('transition-duration', '0s')
})

test('FIRE uses the control and state contrast colours', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openFirePlanner(page)
  const controlBorder = 'rgb(124, 138, 158)'
  const stateStroke = 'rgb(232, 94, 0)'
  const segmented = page.locator('.input-panel .segmented-control').first()
  const activeStep = page.locator('.section-nav__item[aria-current="step"]')

  expect.soft(await segmented.evaluate((element) => getComputedStyle(element).borderTopColor)).toBe(controlBorder)
  expect.soft(await segmented.locator('input:checked + span').evaluate((element) =>
    getComputedStyle(element).boxShadow,
  )).toContain(`${stateStroke} 0px -2px 0px 0px inset`)
  expect.soft(await activeStep.evaluate((element) => getComputedStyle(element).borderLeftColor)).toBe(stateStroke)
  await page.getByRole('navigation', { name: 'Calculator sections' })
    .getByRole('button', { name: 'Income & super', exact: true }).click()
  const numeric = page.locator('.input-panel .numeric-control').first()
  expect.soft(await numeric.evaluate((element) => getComputedStyle(element).borderTopColor)).toBe(controlBorder)
})
