import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { AboutView } from '../../src/App'

test('About renders the checks summary with its headings in order and the household caveat', () => {
  const html = renderToStaticMarkup(
    <AboutView browserOptOut={false} checked={true} saved={true} onUsageCountsChange={() => undefined} />,
  ).replaceAll('&#x27;', "'")

  const headings = [...html.matchAll(/<h[23](?: [^>]*)?>([^<]+)<\/h[23]>/g)].map((match) => match[1])
  expect(headings).toEqual([
    'Privacy and usage counts',
    'How the calculators have been checked',
    'Checked against official examples and formulas',
    'Checked against separately written reference code',
    'Checked only for internal consistency',
    'Government values last checked',
  ])
  expect(html).toContain('25 November 2026')
  expect(html).toContain("These checks describe how the calculators are tested. They don't confirm the result for any household.")
  expect(html).not.toMatch(/\b(verified|accurate|guaranteed|approved|safe)\b/i)
})
