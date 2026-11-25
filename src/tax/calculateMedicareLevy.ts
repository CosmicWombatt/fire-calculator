import type { MedicareRuleSet } from '../rules/repository'

export interface MedicareHouseholdContext {
  relationshipStatus: 'single' | 'couple'
  householdTaxableIncome: number
}

export function calculateIndividualMedicareLevy(taxableIncome: number, rules: MedicareRuleSet): number {
  const income = Math.max(0, taxableIncome)
  const threshold = rules.individualThreshold.value
  if (income <= threshold) return 0
  // MODEL §7.6: the shade-in applies to every income above the threshold. Above the
  // statutory shade-out point the full levy is the smaller amount, so no upper limit test is needed.
  return Math.min(
    income * rules.levyRate.value,
    (income - threshold) * rules.phaseInRate.value,
  )
}

export function calculateMedicareLevy(taxableIncome: number, context: MedicareHouseholdContext, rules: MedicareRuleSet): number {
  const individual = calculateIndividualMedicareLevy(taxableIncome, rules)
  if (context.relationshipStatus === 'single') return individual
  const householdIncome = Math.max(0, context.householdTaxableIncome)
  if (householdIncome <= rules.familyThreshold.value) return 0
  const familyShadeIn = (householdIncome - rules.familyThreshold.value) * rules.phaseInRate.value
  const share = householdIncome === 0 ? 0 : Math.max(0, taxableIncome) / householdIncome
  return Math.min(individual, familyShadeIn * share)
}
