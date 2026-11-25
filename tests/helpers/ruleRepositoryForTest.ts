import { medicareRules2026_27 } from '../../src/rules/medicare/2026-27'
import { pensionRules2026_07 } from '../../src/rules/pension/2026-07'
import {
  createRuleRepository,
  type PensionRuleSet,
  type ResidentIncomeTaxRuleSet,
  type RuleRepositoryVersions,
  type SuperRuleSet,
} from '../../src/rules/repository'
import { superRules2026_27 } from '../../src/rules/super/2026-27'
import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'

export function ruleRepositoryForTest(
  overrides: Partial<RuleRepositoryVersions<ResidentIncomeTaxRuleSet, SuperRuleSet, PensionRuleSet>>,
) {
  return createRuleRepository({
    tax: [{
      value: residentIncomeTaxRules2026_27,
      metadata: residentIncomeTaxRules2026_27.residentRates.metadata,
      futurePolicy: 'hold_nominal',
    }],
    medicare: [{
      value: medicareRules2026_27,
      metadata: medicareRules2026_27.levyRate.metadata,
      futurePolicy: 'hold_nominal',
    }],
    super: [{
      value: superRules2026_27,
      metadata: superRules2026_27.sgRate.metadata,
      futurePolicy: 'hold_nominal',
    }],
    pension: [{
      value: pensionRules2026_07,
      metadata: pensionRules2026_07.deemingThresholds.metadata,
      futurePolicy: 'hold_nominal',
    }],
    ...overrides,
  })
}
