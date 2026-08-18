import {
  validateInputs,
  type FireInputs,
  type HouseholdInputs,
  type InputValidationError,
} from '../../engine'

export interface HouseholdDraft {
  asOfDate: string
  relationshipStatus: HouseholdInputs['relationshipStatus']
  homeownership: HouseholdInputs['homeownership']
  assumeAgePensionResidenceEligible: boolean
}

export type PreparedFireInputs =
  | { valid: true; inputs: FireInputs }
  | { valid: false; errors: InputValidationError[] }

export function householdDraftFromInputs(inputs: FireInputs): HouseholdDraft {
  return {
    asOfDate: inputs.asOfDate,
    relationshipStatus: inputs.household.relationshipStatus,
    homeownership: inputs.household.homeownership,
    assumeAgePensionResidenceEligible:
      inputs.household.assumeAgePensionResidenceEligible,
  }
}

export function prepareFireInputs(
  baseInputs: FireInputs,
  draft: HouseholdDraft,
): PreparedFireInputs {
  if (draft.asOfDate.trim() === '') {
    return {
      valid: false,
      errors: [
        {
          code: 'INVALID_DATE',
          path: 'asOfDate',
          message: 'Enter an as-of date.',
        },
      ],
    }
  }

  const inputs: FireInputs = {
    ...baseInputs,
    asOfDate: draft.asOfDate,
    household: {
      relationshipStatus: draft.relationshipStatus,
      homeownership: draft.homeownership,
      assumeAgePensionResidenceEligible:
        draft.assumeAgePensionResidenceEligible,
    },
    people: baseInputs.people
      .slice(0, draft.relationshipStatus === 'single' ? 1 : 2)
      .map((person) => ({ ...person })),
    assumptions: { ...baseInputs.assumptions },
    nonSuper: { ...baseInputs.nonSuper },
    expenses: baseInputs.expenses.map((expense) => ({ ...expense })),
    debts: baseInputs.debts.map((debt) => ({ ...debt })),
  }

  const validation = validateInputs(inputs)
  return validation.valid
    ? { valid: true, inputs }
    : { valid: false, errors: validation.errors }
}
