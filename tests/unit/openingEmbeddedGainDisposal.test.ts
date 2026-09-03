import { describe, expect, it } from 'vitest'

import {
  disposeFirePoolGross,
  type FireNonSuperState,
} from '../../src/model/fireInfrastructureState'

const state = (
  market: number,
  openingCohort: number,
  openingGain: number,
): FireNonSuperState => ({
  ordinary: {
    balanceByPersonNominal: { you: market },
    openingGainLinkedMarketValueByPersonNominal: { you: openingCohort },
    openingEmbeddedGainRemainingByPersonNominal: { you: openingGain },
  },
  debtRecycled: {
    balanceByPersonNominal: { you: 0 },
    openingGainLinkedMarketValueByPersonNominal: { you: 0 },
    openingEmbeddedGainRemainingByPersonNominal: { you: 0 },
  },
  linkedDebtRecycledMarketValueNominal: 0,
  linkedDeductiblePrincipalNominal: 0,
  linkedDeductiblePrincipalByPersonNominal: { you: 0 },
})

describe('opening embedded-gain gross disposal', () => {
  it('realises opening gain pro rata without assigning it to later additions', () => {
    const opening = state(1_000_000, 800_000, 400_000)
    const result = disposeFirePoolGross(opening, 'ordinary', 'you', 100_000)

    expect(result.openingCohortSoldNominal).toBe(80_000)
    expect(result.realisedOpeningEmbeddedGainNominal).toBe(40_000)
    expect(result.state.ordinary.openingGainLinkedMarketValueByPersonNominal.you).toBe(720_000)
    expect(result.state.ordinary.openingEmbeddedGainRemainingByPersonNominal.you).toBe(360_000)
    expect(opening.ordinary.balanceByPersonNominal.you).toBe(1_000_000)
  })

  it('keeps the entered gain fixed through market gains and losses before sale', () => {
    const gain = disposeFirePoolGross(
      state(1_200_000, 1_200_000, 400_000),
      'ordinary',
      'you',
      300_000,
    )
    const loss = disposeFirePoolGross(
      state(800_000, 800_000, 400_000),
      'ordinary',
      'you',
      200_000,
    )
    expect(gain.realisedOpeningEmbeddedGainNominal).toBe(100_000)
    expect(loss.realisedOpeningEmbeddedGainNominal).toBe(100_000)
  })

  it('clears the cohort and gain on full disposal', () => {
    const result = disposeFirePoolGross(
      state(1_000_000, 1_000_000, 400_000),
      'ordinary',
      'you',
      1_000_000,
    )
    expect(result.state.ordinary.openingGainLinkedMarketValueByPersonNominal.you).toBe(0)
    expect(result.state.ordinary.openingEmbeddedGainRemainingByPersonNominal.you).toBe(0)
  })
})
