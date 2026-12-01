import {
  calculateFirePlan as calculateFirePlanInternal,
  FireInputValidationError,
} from './model/calculateFirePlan'
import { validateInputs } from './model/validateInputs'
import type { FireInputs } from './types/inputs'
import type { FireResult } from './types/result'
export { getMaximumModelledExtraContribution, getMaxSuperContributionThisYear } from './super/maximumModelledExtraContribution'
export { calculateExactAge } from './model/dates'
export { assessRuleCurrency } from './model/assessRuleCurrency'
export { RULE_REFRESH, type RuleRefreshMetadata } from './rules/refresh'
export { MODEL_VERSION } from './model/modelVersion'
export { buildProjectionExport, buildProjectionYears } from './model/projectionYears'
export type { LedgerAccountYear, ProjectionExportRow, ProjectionYear } from './model/projectionYears'
export type { MaximumModelledExtraContributionInput } from './super/maximumModelledExtraContribution'

/** Primary UI-facing calculation boundary. */
export function calculateFirePlan(inputs: FireInputs): FireResult {
  return calculateFirePlanInternal(inputs)
}

export { FireInputValidationError, validateInputs }

export type {
  DebtInput,
  ExpenseItem,
  FireInputs,
  FutureRulePolicy,
  HouseholdInputs,
  ISODate,
  ModelAssumptions,
  MortgageInput,
  NonSuperInputs,
  PersonInputs,
} from './types/inputs'
export type {
  AssumptionsSummary,
  FireCapitalRequirement,
  FireResult,
  RuleCurrency,
  RuleCurrencyReason,
  RuleFamily,
  RuleResolutionSummary,
  RuleSetSummary,
  RuleValueSummary,
  RuleVersionUsed,
  SequenceOfReturnsResult,
  SequenceOfReturnsScenarioId,
  SequenceOfReturnsScenarioResult,
  StoredRuleValue,
} from './types/result'
export type {
  LedgerAccountMonth,
  LedgerFlow,
  PersonProjection,
  ProjectionLedgerMonth,
  ProjectionMonth,
} from './types/projection'
export type { ModelWarning, ModelWarningCode } from './types/warnings'
export type {
  InputValidationError,
  InputValidationErrorCode,
  InputValidationResult,
} from './model/validateInputs'
