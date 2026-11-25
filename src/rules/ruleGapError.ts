import type { ISODate } from '../types/inputs'
import type { RuleKind } from './repository'

export class ProjectionRuleGapError extends Error {
  readonly ruleKind: RuleKind
  readonly transactionDate: ISODate

  constructor(ruleKind: RuleKind, transactionDate: ISODate) {
    super(`No ${ruleKind} rule coverage for ${transactionDate}`)
    this.name = 'ProjectionRuleGapError'
    this.ruleKind = ruleKind
    this.transactionDate = transactionDate
  }
}
