import type { ISODate, RuleFamily, RuleSetSummary } from '../../src/engine'

export function emptyRuleSetSummary(asOfDate: ISODate, projectionEndDate: ISODate): RuleSetSummary {
  const missing = (ruleKind: RuleFamily, requestedDate: ISODate) => ({
    status: 'missing' as const,
    ruleKind,
    requestedDate,
    reason: 'gap_in_coverage' as const,
  })
  const resolutions = (date: ISODate) => ({
    tax: missing('tax', date),
    medicare: missing('medicare', date),
    super: missing('super', date),
    pension: missing('pension', date),
  })
  return {
    asOf: resolutions(asOfDate),
    projectionEnd: resolutions(projectionEndDate),
    versionsUsed: { tax: [], medicare: [], super: [], pension: [] },
  }
}
