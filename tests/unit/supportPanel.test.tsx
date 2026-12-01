import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'

import { SupportPanel } from '../../src/features/SupportPanel'

const supportCopy = "Ocker Calcs is free for every Australian, with no ads, and your figures never leave your device. If it's been useful, consider supporting it: a gift of $10, $20 or $50 helps keep the tax, super and Age Pension rules up to date and the calculators free for everyone. Donations are optional gifts made through Ko-fi. They aren't tax deductible and don't buy advice, support or features. Thanks for using Ocker Calcs, whether you donate or not."

it.each(['h2', 'h3'] as const)('renders the specified support copy and link with an %s heading', (heading) => {
  const html = renderToStaticMarkup(<SupportPanel heading={heading} />)
  const headingId = html.match(/^<section class="support-panel" aria-labelledby="([^"]+)">/)?.[1]
  expect(headingId).toBeDefined()
  expect(html).toContain(`<${heading} id="${headingId}">Help keep Ocker Calcs free</${heading}>`)

  const paragraphs = [...html.matchAll(/<p>(.*?)<\/p>/g)]
  expect(paragraphs.map(([, copy]) => copy.replaceAll('&#x27;', "'"))).toEqual([supportCopy])

  const links = [...html.matchAll(/<a\b([^>]*)>(.*?)<\/a>/g)]
  expect(links).toHaveLength(1)
  const [, attributes, label] = links[0]
  expect(attributes).toMatch(/\shref="https:\/\/ko-fi\.com\/ockercalcs"(?=\s|$)/)
  expect(attributes).toMatch(/\starget="_blank"(?=\s|$)/)
  expect(attributes).toMatch(/\srel="noopener noreferrer"(?=\s|$)/)
  expect(label).toBe('Donate on Ko-fi<span class="sr-only"> (opens in a new tab)</span>')
  expect(label.replace(/<[^>]+>/g, '')).toBe('Donate on Ko-fi (opens in a new tab)')
})
