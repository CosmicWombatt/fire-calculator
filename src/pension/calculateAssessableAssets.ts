import type { PensionRuleSet } from '../rules/repository'

export interface PersonPensionAssetState {
  personId: string
  exactAge: number
  accumulationSuperBalanceNominal: number
  retirementPhaseSuperBalanceNominal: number
}

export interface HouseholdPensionAssetState {
  nonSuperInvestmentsNominal: number
  ringfencedOffsetEmergencyCashNominal: number
  mortgageExcessOffsetNominal?: number
  retirementCashReserveNominal?: number
  principalHomeValueNominal: number
  people: readonly PersonPensionAssetState[]
}

export interface PersonAssessableSuper {
  personId: string
  accumulationSuperAssessable: boolean
  assessableAccumulationSuperNominal: number
  exemptAccumulationSuperNominal: number
  assessableRetirementPhaseSuperNominal: number
  totalAssessableSuperNominal: number
}

export interface AssessableAssetsResult {
  nonSuperInvestmentsNominal: number
  ringfencedOffsetEmergencyCashNominal: number
  mortgageExcessOffsetNominal: number
  principalHomeExcludedNominal: number
  superByPerson: readonly PersonAssessableSuper[]
  totalAssessableSuperNominal: number
  totalAssessableAssetsNominal: number
}

export function calculateAssessableAssets(
  state: HouseholdPensionAssetState,
  pensionRules: PensionRuleSet,
): AssessableAssetsResult {
  assertNonNegativeFinite(
    state.nonSuperInvestmentsNominal,
    'nonSuperInvestmentsNominal',
  )
  const mortgageExcessOffsetNominal = state.mortgageExcessOffsetNominal ?? 0
  const retirementCashReserveNominal = state.retirementCashReserveNominal ?? 0
  assertNonNegativeFinite(mortgageExcessOffsetNominal, 'mortgageExcessOffsetNominal')
  assertNonNegativeFinite(retirementCashReserveNominal, 'retirementCashReserveNominal')
  assertNonNegativeFinite(
    state.ringfencedOffsetEmergencyCashNominal,
    'ringfencedOffsetEmergencyCashNominal',
  )
  assertNonNegativeFinite(
    state.principalHomeValueNominal,
    'principalHomeValueNominal',
  )
  assertNonNegativeFinite(
    pensionRules.agePensionAge.value,
    'agePensionAge',
  )

  const personIds = new Set<string>()
  const superByPerson = state.people.map((person): PersonAssessableSuper => {
    if (personIds.has(person.personId)) {
      throw new RangeError(`duplicate personId: ${person.personId}`)
    }
    personIds.add(person.personId)
    assertNonNegativeFinite(person.exactAge, 'exactAge')
    assertNonNegativeFinite(
      person.accumulationSuperBalanceNominal,
      'accumulationSuperBalanceNominal',
    )
    assertNonNegativeFinite(
      person.retirementPhaseSuperBalanceNominal,
      'retirementPhaseSuperBalanceNominal',
    )

    const accumulationSuperAssessable =
      person.exactAge >= pensionRules.agePensionAge.value
    const assessableAccumulationSuperNominal = accumulationSuperAssessable
      ? person.accumulationSuperBalanceNominal
      : 0
    const exemptAccumulationSuperNominal = accumulationSuperAssessable
      ? 0
      : person.accumulationSuperBalanceNominal
    const totalAssessableSuperNominal =
      assessableAccumulationSuperNominal +
      person.retirementPhaseSuperBalanceNominal

    return {
      personId: person.personId,
      accumulationSuperAssessable,
      assessableAccumulationSuperNominal,
      exemptAccumulationSuperNominal,
      assessableRetirementPhaseSuperNominal:
        person.retirementPhaseSuperBalanceNominal,
      totalAssessableSuperNominal,
    }
  })
  const totalAssessableSuperNominal = superByPerson.reduce(
    (total, person) => total + person.totalAssessableSuperNominal,
    0,
  )
  const totalAssessableAssetsNominal =
    state.nonSuperInvestmentsNominal +
    state.ringfencedOffsetEmergencyCashNominal +
    mortgageExcessOffsetNominal +
    retirementCashReserveNominal +
    totalAssessableSuperNominal

  assertNonNegativeFinite(
    totalAssessableAssetsNominal,
    'totalAssessableAssetsNominal',
  )

  return {
    nonSuperInvestmentsNominal: state.nonSuperInvestmentsNominal,
    ringfencedOffsetEmergencyCashNominal:
      state.ringfencedOffsetEmergencyCashNominal,
    mortgageExcessOffsetNominal,
    principalHomeExcludedNominal: state.principalHomeValueNominal,
    superByPerson,
    totalAssessableSuperNominal,
    totalAssessableAssetsNominal,
  }
}

function assertNonNegativeFinite(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be a finite non-negative number`)
  }
}
