import { useState } from 'react'
import { formatMoney } from '../lib/money'

interface EditableAmountProps {
  value: number
  onChange: (value: number) => void
  disabled?: boolean
}

/** A budget line's monthly amount: a button that turns into a field to change it. A dash when the line has none (One-time) */
export function EditableAmount({ value, onChange, disabled }: EditableAmountProps) {
  const [editing, setEditing] = useState(false)
  const [raw, setRaw] = useState('')

  if (disabled) {
    return <span className="budget-amount budget-amount--disabled">—</span>
  }

  if (editing) {
    return (
      <input
        className="budget-amount-input"
        type="number"
        min="0"
        step="0.01"
        value={raw}
        autoFocus
        onChange={(e) => setRaw(e.target.value)}
        onBlur={() => {
          const parsed = parseFloat(raw)
          if (!isNaN(parsed) && parsed >= 0) {
            onChange(Math.round(parsed * 100) / 100)
          }
          setEditing(false)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          if (e.key === 'Escape') setEditing(false)
        }}
      />
    )
  }

  return (
    <button
      className="budget-amount"
      onClick={() => {
        setRaw(value.toFixed(2))
        setEditing(true)
      }}
      title="Click to edit"
    >
      {formatMoney(value, { cents: true })}
    </button>
  )
}
