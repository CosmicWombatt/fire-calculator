import { describe, expect, it } from 'vitest'

import { routes, viewFromPath } from '../../src/routes'

describe('product routes', () => {
  it('contains exactly the seven specified paths with fixed titles and descriptions', () => {
    expect(Object.values(routes).map(({ path, title, description }) => [path, title, description])).toEqual([
      ['/', 'Ocker Calcs | Australian FIRE and debt recycling calculators', 'Free Australian calculators for exploring retirement and debt recycling with your own figures. Everything runs in your browser.'],
      ['/fire', 'FIRE Planner | Ocker Calcs', 'Estimate when your household could retire, using Australian tax, super, Age Pension and mortgage rules. Free, and your figures stay on your device.'],
      ['/debt-recycling', 'Debt Recycling | Ocker Calcs', 'Compare prioritising your offset, investing directly and debt recycling under the same mortgage and investment assumptions. Free, and your figures stay on your device.'],
      ['/about', 'About | Ocker Calcs', 'What Ocker Calcs is, how its calculators work and how they have been checked.'],
      ['/terms', 'Terms of use | Ocker Calcs', 'The terms for using Ocker Calcs, a free website of Australian financial calculators.'],
      ['/privacy', 'Privacy | Ocker Calcs', 'What Ocker Calcs saves on your device, what its usage counts send, and how to turn them off.'],
      ['/changes', 'Changes | Ocker Calcs', 'Each release of Ocker Calcs, its calculator version, and whether it changed any results.'],
    ])
  })

  it('keeps dates and placeholders out of titles and descriptions', () => {
    for (const { title, description } of Object.values(routes)) {
      for (const value of [title, description]) {
        expect(value).not.toMatch(/\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}|\{/)
      }
    }
  })

  it.each([
    ['/fire/', 'fire'],
    ['/about/', 'about'],
    ['/unknown', 'home'],
    ['/fire//', 'home'],
    ['/FIRE', 'home'],
    ['', 'home'],
    ['/', 'home'],
  ])('maps %j to %s', (pathname, view) => {
    expect(viewFromPath(pathname)).toBe(view)
  })
})
