import type { ISODate } from '../types/inputs'

export interface RuleRefreshMetadata {
  // The date every rule file was last confirmed against its official sources.
  lastConfirmedRefresh: ISODate
  // Rule changes already dated at that refresh that the rule files do not yet
  // hold, beyond the yearly cycle. Usually empty.
  datedKnownChanges: ISODate[]
}

export const RULE_REFRESH: RuleRefreshMetadata = {
  lastConfirmedRefresh: '2026-11-25',
  datedKnownChanges: [],
}
