export type ParsedNumericDraft =
  | { valid: true; value: number }
  | { valid: false }

export function parseNumericDraft(draft: string): ParsedNumericDraft {
  const value = draft.trim()
  if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(value)) return { valid: false }
  const number = Number(value)
  return Number.isFinite(number) ? { valid: true, value: number } : { valid: false }
}

export type NumericDraftKind = 'plain' | 'money' | 'percent'

function parseDecoratedNumericDraft(
  draft: string,
  kind: NumericDraftKind,
  maximumFractionDigits?: number,
): ParsedNumericDraft {
  let value = draft.trim()
  if (kind === 'money') value = value.replace(/^\$\s*/, '')
  if (kind === 'percent') value = value.replace(/\s*%$/, '')
  value = value.trim()

  const match = value.match(/^(-?)([^.]*)(?:\.(\d*))?$/)
  if (match === null) return { valid: false }

  const [, sign, integerDraft, fraction] = match
  if (integerDraft === '' && (fraction === undefined || fraction === '')) {
    return { valid: false }
  }
  const hasCommas = integerDraft!.includes(',')
  const hasSpaces = /\s/.test(integerDraft!)
  if (hasCommas && hasSpaces) return { valid: false }

  const validInteger = hasCommas
    ? /^\d{1,3}(?:,\d{3})+$/.test(integerDraft!)
    : hasSpaces
      ? /^\d{1,3}(?:\s+\d{3})+$/.test(integerDraft!)
      : integerDraft === '' || /^\d+$/.test(integerDraft!)
  if (!validInteger) return { valid: false }
  if (maximumFractionDigits !== undefined && (fraction?.length ?? 0) > maximumFractionDigits) {
    return { valid: false }
  }

  const normalizedInteger = integerDraft === ''
    ? '0'
    : integerDraft!.replace(/[\s,]/g, '')
  const normalized = `${sign}${normalizedInteger}${fraction === undefined ? '' : `.${fraction}`}`
  const number = Number(normalized)
  return Number.isFinite(number) ? { valid: true, value: number } : { valid: false }
}

export function parseMoneyDraft(
  draft: string,
  maximumFractionDigits: number | null = 2,
): ParsedNumericDraft {
  return parseDecoratedNumericDraft(
    draft,
    'money',
    maximumFractionDigits ?? undefined,
  )
}

export function parsePercentDraft(draft: string): ParsedNumericDraft {
  return parseDecoratedNumericDraft(draft, 'percent')
}

export function editableNumber(value: number): string {
  return cleanFiniteNumber(value)
}

export function editablePercent(decimalValue: number): string {
  return cleanFiniteNumber(decimalValue * 100, true)
}

export function editableMoney(value: number): string {
  if (!Number.isFinite(value)) return String(value)
  const cents = Math.round(value * 100) / 100
  return Number.isInteger(cents) ? cents.toFixed(0) : cents.toFixed(2)
}

function cleanFiniteNumber(value: number, suppressPercentageNoise = false): string {
  if (!Number.isFinite(value)) return String(value)
  if (suppressPercentageNoise) {
    const displayedPrecision = Math.round(value * 100) / 100
    if (Math.abs(value - displayedPrecision) < 1e-8) return String(displayedPrecision)
  }
  return String(Number(value.toPrecision(15)))
}

export function cleanNumericEditDraft(
  draft: string,
  kind: NumericDraftKind,
): string {
  if (kind === 'money') {
    const looselyParsed = parseDecoratedNumericDraft(draft, 'money')
    if (!looselyParsed.valid) return draft
    const cents = Math.round(looselyParsed.value * 100) / 100
    if (Math.abs(looselyParsed.value - cents) >= 1e-8) return draft
    return editableMoney(cents)
  }
  const parsed = kind === 'percent'
    ? parsePercentDraft(draft)
    : parseNumericDraft(draft)
  if (!parsed.valid) return draft

  return cleanFiniteNumber(parsed.value, kind === 'percent')
}

export function formatNumericDraft(
  draft: string,
  maximumFractionDigits = 2,
  kind: NumericDraftKind = 'plain',
  minimumFractionDigits = 0,
): string {
  const parsed = kind === 'money'
    ? parseMoneyDraft(draft, null)
    : kind === 'percent'
      ? parsePercentDraft(draft)
      : parseNumericDraft(draft)
  if (!parsed.valid) return draft
  return new Intl.NumberFormat('en-AU', {
    minimumFractionDigits,
    maximumFractionDigits,
    useGrouping: true,
  }).format(parsed.value)
}
