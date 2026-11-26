import { firePlanInputs } from './firePlanInputs'

export function projectionLedgerFormulaInputs() {
  const inputs = firePlanInputs()
  inputs.assumptions.targetAge = 61
  inputs.people[0] = {
    ...inputs.people[0]!,
    id: 'p1',
    dateOfBirth: '1970-01-01',
    annualSalaryExcludingSuper: 90_000,
    superBalance: 100_000,
  }
  inputs.nonSuper = {
    balance: 50_000,
    ownershipShareByPerson: { p1: 1 },
    futureAdditionsOwnershipShareByPerson: { p1: 1 },
  }
  inputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 40_000 }]
  return inputs
}
