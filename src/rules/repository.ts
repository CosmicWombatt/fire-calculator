import type { FutureRulePolicy, ISODate } from '../types/inputs'

export interface RuleMetadata {
  sourceName: string
  sourceUrl: string
  effectiveFrom: ISODate
  effectiveTo?: ISODate
  retrievedAt: ISODate
}

export interface RuleIndexation {
  basis: 'cpi' | 'wage' | 'other'
  statutoryMethod: string
}

export interface VersionedRuleValue<T> {
  value: T
  metadata: RuleMetadata
  futurePolicy: FutureRulePolicy
  indexation?: RuleIndexation
}

export interface ResidentIncomeTaxBracket {
  threshold: number
  baseTax: number
  marginalRate: number
}

export interface ResidentIncomeTaxRuleSet {
  residentRates: VersionedRuleValue<readonly ResidentIncomeTaxBracket[]>
  // MODEL.md does not yet specify the values needed to calculate LITO.
  lowIncomeTaxOffset: null
}

export interface SuperRuleSet {
  sgRate: VersionedRuleValue<number>
  generalConcessionalCap: VersionedRuleValue<number>
  maximumContributionBase: VersionedRuleValue<number>
  contributionsTaxRate: VersionedRuleValue<number>
  division293Threshold: VersionedRuleValue<number>
  division293TaxRate: VersionedRuleValue<number>
  generalTransferBalanceCap: VersionedRuleValue<number>
}
