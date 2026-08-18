import { useState } from 'react'

import {
  formatNumericDraft,
  parseMoneyDraft,
  parsePercentDraft,
} from './numericDraft'

interface NumericInputProps {
  id: string
  value: string
  onChange: (value: string) => void
  unit?: '$' | '%'
  invalid?: boolean
  describedBy?: string
  maximumFractionDigits?: number
}

function NumericInput({
  id,
  value,
  onChange,
  unit,
  invalid,
  describedBy,
  maximumFractionDigits = 2,
}: NumericInputProps) {
  const [focused, setFocused] = useState(false)
  const draftContainsUnit = unit === '$'
    ? value.trimStart().startsWith('$')
    : unit === '%'
      ? value.trimEnd().endsWith('%')
      : false
  const handleBlur = () => {
    setFocused(false)
    const parsed = unit === '$'
      ? parseMoneyDraft(value)
      : unit === '%'
        ? parsePercentDraft(value)
        : { valid: false as const }
    if (parsed.valid) onChange(String(parsed.value))
  }
  return (
    <span className="numeric-control" data-unit={unit} data-focused={focused || undefined}>
      {unit === '$' && !(focused && draftContainsUnit) && <span className="numeric-control__prefix" aria-hidden="true">$</span>}
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={value}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onFocus={() => setFocused(true)}
        onBlur={handleBlur}
        onChange={(event) => onChange(event.target.value)}
      />
      {!focused && (
        <span className="numeric-control__display" aria-hidden="true">
          {formatNumericDraft(
            value,
            maximumFractionDigits,
            unit === '$' ? 'money' : unit === '%' ? 'percent' : 'plain',
          )}
        </span>
      )}
      {unit === '%' && !(focused && draftContainsUnit) && <span className="numeric-control__suffix" aria-hidden="true">%</span>}
    </span>
  )
}

export function MoneyInput(props: Omit<NumericInputProps, 'unit'>) {
  return <NumericInput {...props} unit="$" />
}

export function PercentInput(props: Omit<NumericInputProps, 'unit'>) {
  return <NumericInput {...props} unit="%" maximumFractionDigits={6} />
}

export function NumberInput(props: Omit<NumericInputProps, 'unit'>) {
  return <NumericInput {...props} />
}
