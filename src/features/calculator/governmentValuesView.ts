import { formatCents } from '../displayMoney'

const familyLabels = {
  tax: 'Income tax',
  medicare: 'Medicare levy',
  super: 'Super rules',
  pension: 'Age Pension',
} as const

const valueLabels: Readonly<Record<string, string>> = {
  residentRates: 'Resident income tax rates',
  minimumCapitalGainsTaxRate: 'Minimum tax rate on capital gains',
  lowIncomeTaxOffset: 'Low Income Tax Offset (LITO)',
  workingAustraliansTaxOffset: 'Working Australians Tax Offset (WATO)',
  standardWorkExpenseDeduction: 'Standard work-expense deduction',
  levyRate: 'Medicare levy rate',
  phaseInRate: 'Medicare phase-in rate',
  individualThreshold: 'Medicare individual threshold',
  individualPhaseInLimit: 'Medicare individual phase-in limit',
  familyThreshold: 'Medicare family threshold',
  sgRate: 'Super guarantee rate',
  generalConcessionalCap: 'General concessional contributions cap',
  maximumContributionBase: 'Maximum contribution base',
  contributionsTaxRate: 'Contributions tax rate',
  division293Threshold: 'Division 293 threshold',
  division293TaxRate: 'Division 293 tax rate',
  generalTransferBalanceCap: 'General transfer balance cap',
  division296LargeBalanceThreshold: 'Division 296 large-balance threshold',
  accumulationEarningsTaxRate: 'Accumulation-phase earnings tax rate',
  accumulationCapitalGainsDragRate: 'Accumulation capital-gains drag rate',
  preservationAgeCohorts: 'Preservation age',
  unrestrictedAccessAge: 'Unrestricted-access age',
  agePensionAge: 'Age Pension age',
  deemingThresholds: 'Deeming thresholds',
  lowerDeemingRate: 'Lower deeming rate',
  upperDeemingRate: 'Upper deeming rate',
  incomeFreeAreasPerFortnight: 'Income free areas',
  incomeTaperPerDollarByEligiblePerson: 'Income taper for each age-eligible partner in a couple',
  assetThresholds: 'Full-pension assets thresholds',
  assetTaperPerFortnightPerThousandByEligiblePerson: 'Assets taper for each age-eligible partner in a couple',
  maximumPensionPerFortnight: 'Maximum Age Pension rate',
}

type ValueTable = Readonly<{
  columns?: readonly string[]
  rows: readonly Readonly<{ label?: string; cells: readonly string[] }>[]
}>

type ValueContent = { text: string } | { table: ValueTable }

export type GovernmentValue = Readonly<{ label: string } & ValueContent>

type GovernmentRuleVersion = Readonly<{
  effectiveFrom: string
  sourceName: string
  sourceUrl: string
  effectiveDates: string
  sourceChecked: string
  usedMonths: string
  isAsOf: boolean
  values: readonly GovernmentValue[]
}>

type GovernmentValuesView = Readonly<{
  families: readonly Readonly<{
    label: string
    asOfAvailable: boolean
    versions: readonly GovernmentRuleVersion[]
    projectedValues: readonly string[]
  }>[]
  methodology: string | null
}>

const dayFormat = new Intl.DateTimeFormat('en-AU', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
})
const monthFormat = new Intl.DateTimeFormat('en-AU', {
  month: 'short', year: 'numeric', timeZone: 'UTC',
})
const percentFormat = new Intl.NumberFormat('en-AU', { maximumSignificantDigits: 12 })

function formatDate(value: string, formatter = dayFormat): string {
  return formatter.formatToParts(new Date(`${value}T00:00:00Z`))
    .map((part) => part.type === 'month' ? part.value.slice(0, 3) : part.value)
    .join('')
}

function asRecord(value: unknown): Readonly<Record<string, unknown>> | undefined {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as Readonly<Record<string, unknown>>
  }
}

function isISODate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(`${value}T`)
}

function dayAfter(value: unknown): string | null {
  if (!isISODate(value)) return null
  const date = new Date(`${value}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + 1)
  const nextDay = date.toISOString().split('T')[0]
  return isISODate(nextDay) ? nextDay : null
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function money(value: unknown, period = ''): string {
  return isNumber(value) ? `${formatCents(value)}${period}` : 'Not available'
}

function yearlyMoney(value: unknown): string {
  return money(value, ' a year')
}

function percent(value: unknown): string {
  if (!isNumber(value)) return 'Not available'
  return `${percentFormat.format(Number((value * 100).toPrecision(12)))}%`
}

function age(value: unknown): string {
  if (!isNumber(value)) return 'Not available'
  const months = Math.round(value * 12)
  const years = Math.floor(months / 12)
  const remainingMonths = months % 12
  const yearsText = `${years} ${years === 1 ? 'year' : 'years'}`
  return remainingMonths === 0
    ? yearsText
    : `${yearsText} and ${remainingMonths} ${remainingMonths === 1 ? 'month' : 'months'}`
}

function taxSchedule(value: unknown): ValueTable {
  const brackets = Array.isArray(value) ? value : []
  return {
    columns: ['Taxable income over', 'Tax on income up to that amount', 'Rate above that amount'],
    rows: brackets.map((bracket: unknown) => {
      const entry = asRecord(bracket)
      return { cells: [money(entry?.threshold), money(entry?.baseTax), percent(entry?.marginalRate)] }
    }),
  }
}

function lowIncomeTaxOffset(value: unknown): ValueTable {
  const entry = asRecord(value)
  return { rows: [
    { label: 'Maximum', cells: [yearlyMoney(entry?.maximum)] },
    { label: 'Full offset up to', cells: [yearlyMoney(entry?.fullOffsetThreshold)] },
    { label: 'First taper ends', cells: [yearlyMoney(entry?.firstTaperEnd)] },
    { label: 'First taper rate', cells: [percent(entry?.firstTaperRate)] },
    { label: 'Second taper ends', cells: [yearlyMoney(entry?.secondTaperEnd)] },
    { label: 'Second taper rate', cells: [percent(entry?.secondTaperRate)] },
  ] }
}

function maximumAmount(value: unknown): string {
  const entry = asRecord(value)
  if (!isNumber(entry?.maximum)) return 'Not available'
  return `Up to ${yearlyMoney(entry.maximum)}${entry.enabled === false ? ' (not in effect)' : ''}`
}

function preservationAges(value: unknown): ValueTable {
  const cohorts = Array.isArray(value) ? value.map(asRecord) : []
  return { rows: cohorts.map((entry, index) => {
    const earliest = index === cohorts.length - 1 && index > 0
    const date = earliest ? cohorts[index - 1]?.bornFrom : entry?.bornFrom
    const label = isISODate(date)
      ? `${earliest ? 'Born before' : 'Born on or after'} ${formatDate(date)}`
      : 'Not available'
    return { label, cells: [age(entry?.preservationAge)] }
  }) }
}

function relationshipAmounts(value: unknown, period = '', coupleEach = false): ValueTable {
  const entry = asRecord(value)
  return { rows: [
    { label: 'Single', cells: [money(entry?.single, period)] },
    coupleEach
      ? { label: 'Couple, each', cells: [money(entry?.coupleEach, period)] }
      : { label: 'Couple combined', cells: [money(entry?.coupleCombined, period)] },
  ] }
}

function assetThresholds(value: unknown): ValueTable {
  const entry = asRecord(value)
  const homeowner = asRecord(entry?.homeowner)
  const nonHomeowner = asRecord(entry?.nonHomeowner)
  return {
    columns: ['', 'Single', 'Couple combined'],
    rows: [
      { label: 'Homeowner', cells: [money(homeowner?.single), money(homeowner?.coupleCombined)] },
      { label: 'Not a homeowner', cells: [money(nonHomeowner?.single), money(nonHomeowner?.coupleCombined)] },
    ],
  }
}

const valueFormats: Readonly<Record<string, (value: unknown) => string | ValueTable>> = {
  residentRates: taxSchedule,
  minimumCapitalGainsTaxRate: percent,
  lowIncomeTaxOffset,
  workingAustraliansTaxOffset: maximumAmount,
  standardWorkExpenseDeduction: maximumAmount,
  levyRate: percent,
  phaseInRate: percent,
  individualThreshold: yearlyMoney,
  individualPhaseInLimit: yearlyMoney,
  familyThreshold: yearlyMoney,
  sgRate: percent,
  generalConcessionalCap: yearlyMoney,
  maximumContributionBase: yearlyMoney,
  contributionsTaxRate: percent,
  division293Threshold: yearlyMoney,
  division293TaxRate: percent,
  generalTransferBalanceCap: money,
  division296LargeBalanceThreshold: money,
  accumulationEarningsTaxRate: percent,
  accumulationCapitalGainsDragRate: percent,
  preservationAgeCohorts: preservationAges,
  unrestrictedAccessAge: age,
  agePensionAge: age,
  deemingThresholds: relationshipAmounts,
  lowerDeemingRate: percent,
  upperDeemingRate: percent,
  incomeFreeAreasPerFortnight: (value) => relationshipAmounts(value, ' a fortnight'),
  incomeTaperPerDollarByEligiblePerson: (value) => `${money(value)} for each $1 over the income free area`,
  assetThresholds,
  assetTaperPerFortnightPerThousandByEligiblePerson: (value) => `${money(value, ' a fortnight')} for each $1,000 over the threshold`,
  maximumPensionPerFortnight: (value) => relationshipAmounts(value, ' a fortnight', true),
}

const otherValueLabel = 'Other government value'

function valueLabel(name: string): string {
  return Object.hasOwn(valueLabels, name) ? valueLabels[name]! : otherValueLabel
}

function formatValue(name: string, value: unknown): GovernmentValue {
  const label = valueLabel(name)
  const format = Object.hasOwn(valueFormats, name) ? valueFormats[name] : undefined
  if (!format || label === otherValueLabel) {
    return { label: otherValueLabel, text: JSON.stringify(value) ?? 'Not available' }
  }
  const content = format(value)
  return typeof content === 'string' ? { label, text: content } : { label, table: content }
}

function readVersions(
  rawVersions: unknown,
  asOfEffectiveFrom: string | null,
  asOfValues: Readonly<Record<string, unknown>> | undefined,
): readonly GovernmentRuleVersion[] {
  if (!Array.isArray(rawVersions)) return []
  const versions: GovernmentRuleVersion[] = []
  for (const rawVersion of rawVersions as unknown[]) {
    const version = asRecord(rawVersion)
    if (!version) continue
    const { effectiveFrom, effectiveTo, sourceName, sourceUrl, retrievedAt, firstMonth, lastMonth } = version
    if (!isISODate(effectiveFrom) || (effectiveTo != null && !isISODate(effectiveTo)) ||
        !isISODate(retrievedAt) || !isISODate(firstMonth) || !isISODate(lastMonth) ||
        typeof sourceName !== 'string' || typeof sourceUrl !== 'string') continue

    const isAsOf = effectiveFrom === asOfEffectiveFrom
    const first = formatDate(firstMonth, monthFormat)
    const last = formatDate(lastMonth, monthFormat)
    const valueEntries = isAsOf ? asOfValues : asRecord(version.values)
    versions.push({
      effectiveFrom,
      sourceName,
      sourceUrl,
      effectiveDates: effectiveTo
        ? `${formatDate(effectiveFrom)} to ${formatDate(effectiveTo)}`
        : `From ${formatDate(effectiveFrom)}`,
      sourceChecked: `Source checked ${formatDate(retrievedAt)}`,
      usedMonths: first === last ? `Used in ${first}` : `Used from ${first} to ${last}`,
      isAsOf,
      values: Object.entries(valueEntries ?? {}).map(([name, value]) =>
        formatValue(name, isAsOf ? asRecord(value)?.value : value),
      ),
    })
  }
  return versions
}

function readProjectedValues(entry: Readonly<Record<string, unknown>> | undefined): readonly string[] {
  const values = entry?.status === 'resolved' ? asRecord(entry.values) : undefined
  const projectedValues: string[] = []
  for (const [name, rawValue] of Object.entries(values ?? {})) {
    const value = asRecord(rawValue)
    if (!value) continue
    let method: string
    switch (value.status) {
      case 'approximated': method = 'Estimated using an approximation'; break
      case 'indexed': method = 'Projected using the applicable indexation method'; break
      case 'held': method = 'Held at the current dollar value'; break
      default: continue
    }
    const from = dayAfter(value.explicitHorizonEnd)
    const proxy = value.proxy === 'cpi' ? ', using your Inflation assumption'
      : value.proxy === 'national_wage' ? ', using the national wage-growth assumption' : ''
    const rounding = typeof value.roundingMethod === 'string' && value.roundingMethod
      ? ` Rounding: ${value.roundingMethod}.` : ''
    projectedValues.push(`${valueLabel(name)}: ${method}${from ? ` from ${formatDate(from)}` : ''}${proxy}.${rounding}`)
  }
  return projectedValues
}

function methodologyPercent(value: unknown): string {
  return `${(isNumber(value) ? value * 100 : 0).toFixed(1)}%`
}

export function buildGovernmentValuesView(summary: unknown): GovernmentValuesView {
  const record = asRecord(summary)
  const asOf = asRecord(record?.asOf)
  const projectionEnd = asRecord(record?.projectionEnd)
  const versionsUsed = asRecord(record?.versionsUsed)
  const methodology = asRecord(record?.methodology)
  return {
    families: Object.entries(familyLabels).filter(([family]) => asOf && Object.hasOwn(asOf, family)).map(([family, label]) => {
      const entry = asRecord(asOf?.[family])
      const metadata = asRecord(entry?.metadata)
      const effectiveFrom = entry?.status === 'resolved' && isISODate(metadata?.effectiveFrom)
        ? metadata.effectiveFrom : null
      return {
        label,
        asOfAvailable: effectiveFrom !== null,
        versions: readVersions(versionsUsed?.[family], effectiveFrom, asRecord(entry?.values)),
        projectedValues: readProjectedValues(asRecord(projectionEnd?.[family])),
      }
    }),
    methodology: methodology
      ? `Inflation proxy ${methodologyPercent(methodology.cpiProxy)}; national wage-growth proxy ${methodologyPercent(methodology.nationalNominalWageGrowthProxy)}.`
      : null,
  }
}
