import { RULE_REFRESH, type RuleRefreshMetadata } from '../rules/refresh'
import type { ISODate } from '../types/inputs'
import type { RuleCurrency, RuleCurrencyReason } from '../types/result'
import { addCalendarMonths } from './dates'

const yearlyChangeMonthDays = ['03-20', '07-01', '09-20']

export function assessRuleCurrency(asOfDate: ISODate, refresh: RuleRefreshMetadata = RULE_REFRESH): RuleCurrency {
  const { lastConfirmedRefresh, datedKnownChanges } = refresh
  const staleAfter = addCalendarMonths(lastConfirmedRefresh, 6)
  const refreshYear = lastConfirmedRefresh.slice(0, 4)
  const yearlyChangeDates = yearlyChangeMonthDays.map((monthDay) => {
    const date = `${refreshYear}-${monthDay}`
    return date > lastConfirmedRefresh ? date : addCalendarMonths(date, 12)
  })
  const futureDatedChanges = datedKnownChanges.filter((date) => date > lastConfirmedRefresh)
  const knownChangeDates = [...new Set([...yearlyChangeDates, ...futureDatedChanges])].sort()

  const overdueReasons: RuleCurrencyReason[] = []
  if (asOfDate > staleAfter) overdueReasons.push('refresh_older_than_six_months')
  if (knownChangeDates.some((date) => asOfDate >= date)) overdueReasons.push('known_change_date_passed')

  return { lastConfirmedRefresh, staleAfter, knownChangeDates, overdue: overdueReasons.length > 0, overdueReasons }
}
