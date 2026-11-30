import { routes, type ProductView } from '../routes'

export type AnalyticsPage = typeof routes[ProductView]['page']
export type AnalyticsCalculator = 'fire' | 'debt_recycling'
export type AnalyticsSection =
  | 'important_assumptions'
  | 'government_values'
  | 'projection_by_year'
  | 'methodology'
  | 'details'
  | 'loan_split_comparison'
  | 'yearly_breakdown'
export type AnalyticsErrorCode =
  | 'render_failed'
  | 'calculation_failed'
  | 'worker_failed'
  | 'saved_draft_unreadable'
  | 'storage_unavailable'
  | 'reset_not_deleted'

export type AnalyticsEvent =
  | { type: 'page_view'; page: AnalyticsPage }
  | { type: 'section_opened'; section: AnalyticsSection }
  | { type: 'export'; calculator: AnalyticsCalculator; format: 'csv' | 'summary' }
  | { type: 'reset'; calculator: AnalyticsCalculator }
  | { type: 'error'; code: AnalyticsErrorCode; page: AnalyticsPage }

export const ANALYTICS_ENDPOINT = 'https://ockercalcs.goatcounter.com/count'

export function pageFromPath(pathname: string): AnalyticsPage {
  return Object.values(routes).find((route) => route.path === pathname)?.page ?? routes.home.page
}

const pagePaths = {
  home: routes.home.path,
  fire: routes.fire.path,
  debt_recycling: routes['debt-recycling'].path,
  about: routes.about.path,
  terms: routes.terms.path,
  privacy: routes.privacy.path,
  changes: routes.changes.path,
} satisfies Record<AnalyticsPage, string>

const sectionNames = {
  important_assumptions: 'fire-section-important-assumptions',
  government_values: 'fire-section-government-values',
  projection_by_year: 'fire-section-projection-by-year',
  methodology: 'fire-section-methodology',
  details: 'dr-section-details',
  loan_split_comparison: 'dr-section-loan-split-comparison',
  yearly_breakdown: 'dr-section-yearly-breakdown',
} satisfies Record<AnalyticsSection, string>

const resetNames = {
  fire: 'fire-reset',
  debt_recycling: 'dr-reset',
} satisfies Record<AnalyticsCalculator, string>

const exportNames = {
  fire: { csv: 'fire-export-csv', summary: 'fire-export-summary' },
  debt_recycling: { csv: 'dr-export-csv', summary: 'dr-export-summary' },
} satisfies Record<AnalyticsCalculator, Record<'csv' | 'summary', string>>

const errorCodes = {
  render_failed: 'render-failed',
  calculation_failed: 'calculation-failed',
  worker_failed: 'worker-failed',
  saved_draft_unreadable: 'saved-draft-unreadable',
  storage_unavailable: 'storage-unavailable',
  reset_not_deleted: 'reset-not-deleted',
} satisfies Record<AnalyticsErrorCode, string>

const errorPages = {
  home: 'home',
  fire: 'fire',
  debt_recycling: 'dr',
  about: 'about',
  terms: 'terms',
  privacy: 'privacy',
  changes: 'changes',
} satisfies Record<AnalyticsPage, string>

export function eventName(event: AnalyticsEvent): string {
  switch (event.type) {
    case 'page_view': return pagePaths[event.page]
    case 'section_opened': return sectionNames[event.section]
    case 'export': return exportNames[event.calculator][event.format]
    case 'reset': return resetNames[event.calculator]
    case 'error': return `error-${errorCodes[event.code]}-${errorPages[event.page]}`
  }
}

export function eventUrl(event: AnalyticsEvent, referrerOrigin?: string): string {
  const url = `${ANALYTICS_ENDPOINT}?p=${eventName(event)}`
  if (event.type !== 'page_view') return `${url}&e=true`
  return referrerOrigin ? `${url}&r=${encodeURIComponent(referrerOrigin)}` : url
}
