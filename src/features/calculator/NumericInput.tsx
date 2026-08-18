import { useState } from 'react'

import {
  cleanNumericEditDraft,
  formatNumericDraft,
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
  const kind = unit === '$' ? 'money' : unit === '%' ? 'percent' : 'plain'
  const [editValue, setEditValue] = useState(() =>
    cleanNumericEditDraft(value, kind),
  )
  return (
    <span className="numeric-control" data-unit={unit}>
      {unit === '$' && <span className="numeric-control__prefix" aria-hidden="true">$</span>}
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={editValue}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onFocus={() => setEditValue(cleanNumericEditDraft(value, kind))}
        onChange={(event) => {
          setEditValue(event.target.value)
          onChange(event.target.value)
        }}
      />
      <span className="numeric-control__display" aria-hidden="true">
        {formatNumericDraft(editValue, maximumFractionDigits, kind)}
      </span>
      {unit === '%' && <span className="numeric-control__suffix" aria-hidden="true">%</span>}
    </span>
  )
}

export function MoneyInput(props: Omit<NumericInputProps, 'unit'>) {
  return <NumericInput {...props} unit="$" maximumFractionDigits={0} />
}

export function PercentInput(props: Omit<NumericInputProps, 'unit'>) {
  return <NumericInput {...props} unit="%" maximumFractionDigits={2} />
}

export function NumberInput(props: Omit<NumericInputProps, 'unit'>) {
  return <NumericInput {...props} />
}
