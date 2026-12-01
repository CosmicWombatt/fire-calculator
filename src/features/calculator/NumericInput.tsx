import { useEffect, useState } from 'react'

import {
  cleanNumericEditDraft,
  formatNumericDraft,
} from './numericDraft'

export interface NumericInputProps {
  id: string
  value: string
  onChange: (value: string) => void
  unit?: '$' | '%'
  invalid?: boolean
  describedBy?: string
  minimumFractionDigits?: number
  maximumFractionDigits?: number
  min?: number
  step?: number
  syncExternalValue?: boolean
}

function NumericInput({
  id,
  value,
  onChange,
  unit,
  invalid,
  describedBy,
  minimumFractionDigits,
  maximumFractionDigits = 2,
  min,
  step,
  syncExternalValue = false,
}: NumericInputProps) {
  const kind = unit === '$' ? 'money' : unit === '%' ? 'percent' : 'plain'
  const unitId = unit === undefined ? undefined : `${id}-unit`
  const description = [unitId, describedBy].filter(Boolean).join(' ') || undefined
  const [focused, setFocused] = useState(false)
  const [editValue, setEditValue] = useState(() =>
    cleanNumericEditDraft(value, kind),
  )
  useEffect(() => {
    if (!syncExternalValue) return
    setEditValue((current) =>
      current === value ? current : cleanNumericEditDraft(value, kind),
    )
  }, [kind, syncExternalValue, value])
  return (
    <span className="numeric-control" data-unit={unit} data-focused={focused || undefined}>
      {unit === '$' && <span className="numeric-control__prefix" aria-hidden="true">$</span>}
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={editValue}
        aria-invalid={invalid || undefined}
        aria-describedby={description}
        min={min}
        step={step}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(event) => {
          setEditValue(event.target.value)
          onChange(event.target.value)
        }}
      />
      {!focused && (
        <span className="numeric-control__display" aria-hidden="true">
          {formatNumericDraft(editValue, maximumFractionDigits, kind, minimumFractionDigits)}
        </span>
      )}
      {unit === '%' && <span className="numeric-control__suffix" aria-hidden="true">%</span>}
      {unitId !== undefined && <span className="sr-only" id={unitId}>{unit === '$' ? 'dollars' : 'percent'}</span>}
    </span>
  )
}

export function MoneyInput(props: Omit<NumericInputProps, 'unit'>) {
  return <NumericInput {...props} unit="$" maximumFractionDigits={0} />
}

export function PercentInput(props: Omit<NumericInputProps, 'unit'>) {
  return <NumericInput {...props} unit="%" maximumFractionDigits={2} />
}

export function RateInput(props: Omit<NumericInputProps, 'unit'>) {
  return <PercentInput {...props} minimumFractionDigits={2} />
}

export function NumberInput(props: Omit<NumericInputProps, 'unit'>) {
  return <NumericInput {...props} />
}
