import { expect, it } from 'vitest'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { calculateFirePlan } from '../../src/model/calculateFirePlan'

it('opening embedded-CGT never improves an otherwise identical FIRE candidate path', () => {
  const zeroInputs = structuredClone(exampleInputs)
  zeroInputs.people[0]!.dateOfBirth = '1950-01-01'
  if (zeroInputs.people[1] !== undefined) zeroInputs.people[1].dateOfBirth = '1952-01-01'
  zeroInputs.assumptions.targetAge = 80
  zeroInputs.nonSuper.currentUnrealisedCapitalGain = 0
  const gainInputs = structuredClone(zeroInputs)
  gainInputs.nonSuper.currentUnrealisedCapitalGain =
    gainInputs.nonSuper.balance * 0.8

  const zero = calculateFirePlan(zeroInputs)
  const gain = calculateFirePlan(gainInputs)

  if (zero.fireDate === null) {
    expect(gain.fireDate).toBeNull()
  } else if (gain.fireDate !== null) {
    expect(gain.fireDate >= zero.fireDate).toBe(true)
  }
}, 15_000)
