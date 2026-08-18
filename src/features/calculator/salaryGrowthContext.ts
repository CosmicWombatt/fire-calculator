import { parsePercentDraft } from './numericDraft'

export function salaryGrowthContext(
  inflationDraft: string,
  growthDraft: string,
): string | null {
  const inflation = parsePercentDraft(inflationDraft)
  const growth = growthDraft.trim() === ''
    ? { valid: true as const, value: 0 }
    : parsePercentDraft(growthDraft)
  if (!inflation.valid || !growth.valid) return null
  const format = (value: number) => value.toLocaleString('en-AU', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 6,
  })
  return `Inflation ${format(inflation.value)}% + salary growth ${format(growth.value)}% → nominal salary growth ${format(inflation.value + growth.value)}%`
}
