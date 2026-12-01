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

it('renders a collapsed disclosure with a labelled basis control and one accessible table', () => {
  const html = renderToStaticMarkup(<ProjectionByYear result={result} />).replaceAll('&#x27;', "'")
  expect(html).toMatch(/^<details(?![^>]*\bopen\b)[^>]*><summary>Projection by year<\/summary>/)
  expect(html).toContain('role="radiogroup" aria-label="Dollar basis"')
  expect(html).toMatch(/<input(?=[^>]*type="radio")(?=[^>]*checked="")[^>]*\/><span>Today's dollars<\/span>/)
  expect(html).toContain('<span>Future dollars</span>')
  expect(html).toContain('<p>Each row is a financial year, July to June, and balances are at its end. Future dollars are the amounts in the year they happen, which is how tax thresholds are set. Employment income after tax includes any tax benefit from deductible interest. The monthly projection export has every account and line.</p>')
  expect([...html.matchAll(/<p>/g)]).toHaveLength(1)
  expect([...html.matchAll(/role="region"/g)]).toHaveLength(1)
  expect(html).toMatch(/<div(?=[^>]*role="region")(?=[^>]*tabindex="0")(?=[^>]*aria-label="Projection by year")[^>]*><table><caption>Projection by year<\/caption>/)
  expect([...html.matchAll(/<table>/g)]).toHaveLength(1)
  expect(html).not.toContain('<colgroup')
  expect([...html.matchAll(/<th scope="col">([^<]+)<\/th>/g)].map((match) => match[1])).toEqual([
    'Year', 'Employment income after tax', 'Age Pension', 'Total household spending', 'Withdrawn from investments and super',
    'Investments outside super', 'Super', 'Cash', 'Mortgage debt',
  ])
  expect(html).toContain('<th scope="row">2026–27 (from Aug 2026)')
})

it.each([false, true])('places the disclosure between Planning context and assumptions (no FIRE date: %s)', (noFireDate) => {
  const html = renderToStaticMarkup(<FireOutcome
    result={noFireDate ? { ...result, fireDate: null } : result}
    resultInputs={exampleInputs} assumptionLines={[]} phase="current" exampleScenario statusLabel="" announcement="" onOpenChecks={() => undefined}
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
      assumptionLines={[]} phase={phase} exampleScenario statusLabel="" announcement="" onOpenChecks={() => undefined}
    />).replaceAll('&#x27;', "'")
    const exportHeading = html.indexOf('>Export</h3>')
    expect(exportHeading).toBeGreaterThan(html.indexOf('<summary>Projection by year</summary>'))
    expect(html.indexOf('Important assumptions</span>')).toBeGreaterThan(exportHeading)
    expect(html.indexOf('How the calculators have been checked</button>')).toBeGreaterThan(exportHeading)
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
