import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, expect, it } from 'vitest'

import { FireOutcome } from '../../src/App'
import { calculateFirePlan } from '../../src/engine'
import { ProjectionByYear } from '../../src/features/calculator/ProjectionByYear'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'

let result: ReturnType<typeof calculateFirePlan>

beforeAll(() => {
  result = calculateFirePlan(exampleInputs)
})

it('renders a collapsed disclosure with a labelled basis control and accessible tables', () => {
  const html = renderToStaticMarkup(<ProjectionByYear result={result} />).replaceAll('&#x27;', "'")
  expect(html).toMatch(/^<details(?![^>]*\bopen\b)[^>]*><summary>Projection by year<\/summary>/)
  expect(html).toContain('role="radiogroup" aria-label="Dollar basis"')
  expect(html).toMatch(/<input(?=[^>]*type="radio")(?=[^>]*checked="")[^>]*\/><span>Today's dollars<\/span>/)
  expect(html).toContain('<span>Future dollars</span>')
  expect(html).toContain("<p>Each row is a financial year, July to June, and balances are at its end. In each balance table, the opening balance plus the changes equals the closing balance. Investment return is after any tax taken from returns; in retirement, tax on investments outside super is shown separately. In today's dollars, Inflation adjustment shows the effect of valuing each month in today's dollars. Future dollars are the amounts in the year they happen, which is how tax thresholds are set.</p>")
  expect(html).toContain('<p>Opening balances are after any offset cash above the useful amount is moved to investments, as the projection starts, so they can differ from what you entered.</p>')
  expect(html).toMatch(/<th scope="colgroup" colSpan="5"><span>You<\/span><\/th>/i)
  expect(html).toContain('<th scope="col">Gross employment income</th>')
  expect(html).toContain('<th scope="row">2026–27 (from Aug 2026)')
  const captions = [...html.matchAll(/<caption>([^<]+)<\/caption>/g)].map((match) => match[1])
  expect(captions.length).toBeGreaterThan(2)
  for (const caption of captions) {
    expect(html).toMatch(new RegExp(`<div(?=[^>]*role="region")(?=[^>]*tabindex="0")(?=[^>]*aria-label="${caption!.replace(/[()]/g, '\\$&')}")[^>]*><table><caption>${caption!.replace(/[()]/g, '\\$&')}</caption>`, 'i'))
  }
})

it.each([false, true])('places the disclosure between Planning context and assumptions (no FIRE date: %s)', (noFireDate) => {
  const html = renderToStaticMarkup(<FireOutcome
    result={noFireDate ? { ...result, fireDate: null } : result}
    resultInputs={exampleInputs} assumptionLines={[]} phase="current" exampleScenario statusLabel="" announcement="" onOpenMethodology={() => {}} onOpenChecks={() => undefined}
  />)
  const index = html.indexOf('<summary>Projection by year</summary>')
  expect(html.indexOf('Planning context</h3>')).toBeGreaterThan(-1)
  expect(index).toBeGreaterThan(html.indexOf('Planning context</h3>'))
  expect(html.indexOf('Important assumptions</span>')).toBeGreaterThan(index)
})

it.each([false, true])('renders export controls for all result phases (no FIRE date: %s)', (noFireDate) => {
  for (const phase of ['current', 'debouncing', 'calculating', 'invalid', 'error'] as const) {
    const html = renderToStaticMarkup(<FireOutcome
      result={noFireDate ? { ...result, fireDate: null } : result}
      resultInputs={exampleInputs}
      assumptionLines={[]} phase={phase} exampleScenario statusLabel="" announcement="" onOpenMethodology={() => {}} onOpenChecks={() => undefined}
    />).replaceAll('&#x27;', "'")
    const exportHeading = html.indexOf('>Export</h3>')
    expect(exportHeading).toBeGreaterThan(html.indexOf('Important assumptions</span>'))
    expect(html.indexOf('How this is calculated</button>')).toBeGreaterThan(exportHeading)
    expect(html).toContain("These files contain the figures you entered, including dates of birth. They're created on this device and aren't sent anywhere.")
    for (const label of ['Download monthly projection (CSV)', 'Download scenario summary']) {
      const button = [...html.matchAll(/<button([^>]*)>([^<]*)<\/button>/g)].find((match) => match[2] === label)?.[1]
      expect(button).toBeDefined()
      if (phase === 'current') {
        expect(button).not.toMatch(/disabled|aria-describedby/)
        expect(html).not.toContain('Available when results are up to date.')
      } else {
        expect(button).toContain('disabled=""')
        const descriptionId = button?.match(/aria-describedby="([^"]+)"/)?.[1]
        expect(descriptionId).toBeTruthy()
        expect(html).toContain(`id="${descriptionId}">Available when results are up to date.</p>`)
      }
    }
  }
})
