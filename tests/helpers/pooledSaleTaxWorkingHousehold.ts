import { inputs, person } from './fireScenarioRegistry'

export function pooledSaleTaxWorkingHousehold() {
  const model = inputs({
    people: [
      { ...person('a', '1969-02-01'), annualSalaryExcludingSuper: 15_000 },
      { ...person('b', '1969-05-01'), annualSalaryExcludingSuper: 33_000 },
    ],
    nonSuper: {
      balance: 300_000,
      currentUnrealisedCapitalGain: 200_000,
      ownershipShareByPerson: { a: 1, b: 0 },
      futureAdditionsOwnershipShareByPerson: { a: 1, b: 0 },
    },
    expenses: [{ id: 'living', name: 'Living', annualAmount: 300_000 }],
  })
  model.household.relationshipStatus = 'couple'
  model.assumptions.targetAge = 61
  return model
}
