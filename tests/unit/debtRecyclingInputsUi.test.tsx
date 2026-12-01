import { globSync, readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { DebtRecyclingPage } from '../../src/features/debt-recycling/DebtRecyclingPage'

it('shows the shared guidance, labelled fields with helpers, and example figures in order', () => {
  const html = renderToStaticMarkup(<DebtRecyclingPage onOpenChecks={() => undefined} />)
  const assumptions = html.match(/<summary>Investment assumptions<\/summary>(.*?)<summary[^>]*>About the example figures<\/summary>/)?.[1]
  expect.assert(assumptions)
  expect(assumptions).toMatch(/^<p[^>]*>Returns are entered after investment fees and before investment tax\.<\/p>/)
  expect(Array.from(assumptions.matchAll(/<label[^>]*>(.*?)<\/label>.*?<p class="field-help"[^>]*>(.*?)<\/p>/g), ([, label, help]) => [label, help])).toEqual([
    ['Inflation', 'Expected average annual increase in prices and living costs.'],
    ['Investment return', 'Expected annual return before personal investment tax and inflation.'],
    ['Income share of investment return', 'Share of the return paid as income; the remainder is capital growth.'],
    ['Franking credits relative to distributions', 'Estimated franking credits as a percentage of cash investment income.'],
  ])
})

it('removes the superseded investment assumption labels from src', () => {
  const src = new URL('../../src/', import.meta.url)
  const oldLabels = /Expected annual investment return|Return paid as income|Franking credits as a percentage of distributions/
  const matches = globSync('**/*.{ts,tsx,css,svg}', { cwd: src }).filter((path) =>
    oldLabels.test(readFileSync(new URL(path, src), 'utf8')),
  )
  expect(matches).toEqual([])
})
