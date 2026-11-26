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
  incomeTaperPerDollarByEligiblePerson: 'Income taper',
  assetThresholds: 'Full-pension assets thresholds',
  assetTaperPerFortnightPerThousandByEligiblePerson: 'Assets taper',
  maximumPensionPerFortnight: 'Maximum Age Pension rate',
}

export type GovernmentValueSource = Readonly<
  | { available: true; sourceName: string; effectiveFrom: string; effectiveTo: string | null }
  | { available: false }
>

type ProjectedValue = Readonly<{
  label: string
  method: string
  from: string | null
  proxy: string | null
  roundingMethod: string | null
}>

type GovernmentValuesView = Readonly<{
  asOfDate: string
  projectionEndDate: string
  families: readonly Readonly<{
    label: string
    asOf: GovernmentValueSource
    projectionEnd: GovernmentValueSource
    projectedValues: readonly ProjectedValue[]
  }>[]
  methodology: Readonly<{ cpiProxy: number; nationalNominalWageGrowthProxy: number }> | null
}>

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

function readSource(entry: Readonly<Record<string, unknown>> | undefined): GovernmentValueSource {
  const metadata = asRecord(entry?.metadata)
  if (entry?.status !== 'resolved' || !metadata) return { available: false }
  const { sourceName, effectiveFrom, effectiveTo } = metadata
  if (typeof sourceName !== 'string' || !sourceName.trim() || !isISODate(effectiveFrom)) return { available: false }
  if (effectiveTo != null && !isISODate(effectiveTo)) return { available: false }
  return { available: true, sourceName, effectiveFrom, effectiveTo: effectiveTo ?? null }
}

function readProjectedValues(entry: Readonly<Record<string, unknown>> | undefined): readonly ProjectedValue[] {
  const values = entry?.status === 'resolved' ? asRecord(entry.values) : undefined
  const projectedValues: ProjectedValue[] = []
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
    projectedValues.push({
      label: Object.hasOwn(valueLabels, name) ? valueLabels[name]! : 'Other government value',
      method,
      from: dayAfter(value.explicitHorizonEnd),
      proxy: value.proxy === 'cpi' ? 'your Inflation assumption'
        : value.proxy === 'national_wage' ? 'the national wage-growth assumption' : null,
      roundingMethod: typeof value.roundingMethod === 'string' ? value.roundingMethod : null,
    })
  }
  return projectedValues
}

export function buildGovernmentValuesView(summary: unknown, asOfDate: string, projectionEndDate: string): GovernmentValuesView {
  const record = asRecord(summary)
  const asOf = asRecord(record?.asOf)
  const projectionEnd = asRecord(record?.projectionEnd)
  const methodology = asRecord(record?.methodology)
  return {
    asOfDate,
    projectionEndDate,
    families: Object.entries(familyLabels).map(([family, label]) => {
      const endEntry = asRecord(projectionEnd?.[family])
      return {
        label,
        asOf: readSource(asRecord(asOf?.[family])),
        projectionEnd: readSource(endEntry),
        projectedValues: readProjectedValues(endEntry),
      }
    }),
    methodology: methodology ? {
      cpiProxy: typeof methodology.cpiProxy === 'number' && Number.isFinite(methodology.cpiProxy) ? methodology.cpiProxy : 0,
      nationalNominalWageGrowthProxy: typeof methodology.nationalNominalWageGrowthProxy === 'number' && Number.isFinite(methodology.nationalNominalWageGrowthProxy)
        ? methodology.nationalNominalWageGrowthProxy : 0,
    } : null,
  }
}
