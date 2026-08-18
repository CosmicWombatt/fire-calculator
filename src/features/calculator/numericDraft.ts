export type ParsedNumericDraft =
  | { valid: true; value: number }
  | { valid: false }

export function parseNumericDraft(draft: string): ParsedNumericDraft {
  const value = draft.trim()
  if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(value)) return { valid: false }
  const number = Number(value)
  return Number.isFinite(number) ? { valid: true, value: number } : { valid: false }
}

type NumericDraftKind = 'plain' | 'money' | 'percent'

function parseDecoratedNumericDraft(
  draft: string,
  kind: NumericDraftKind,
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

  const normalizedInteger = integerDraft === ''
    ? '0'
    : integerDraft!.replace(/[\s,]/g, '')
  const normalized = `${sign}${normalizedInteger}${fraction === undefined ? '' : `.${fraction}`}`
  const number = Number(normalized)
  return Number.isFinite(number) ? { valid: true, value: number } : { valid: false }
}

export function parseMoneyDraft(draft: string): ParsedNumericDraft {
  return parseDecoratedNumericDraft(draft, 'money')
}

export function parsePercentDraft(draft: string): ParsedNumericDraft {
  return parseDecoratedNumericDraft(draft, 'percent')
}

export function editableNumber(value: number): string {
  return String(value)
}

export function editablePercent(decimalValue: number): string {
  return String(decimalValue * 100)
}

export function formatNumericDraft(
  draft: string,
  maximumFractionDigits = 2,
  kind: NumericDraftKind = 'plain',
): string {
  const parsed = kind === 'money'
    ? parseMoneyDraft(draft)
    : kind === 'percent'
      ? parsePercentDraft(draft)
      : parseNumericDraft(draft)
  if (!parsed.valid) return draft
  return new Intl.NumberFormat('en-AU', {
    maximumFractionDigits,
    useGrouping: true,
  }).format(parsed.value)
}
