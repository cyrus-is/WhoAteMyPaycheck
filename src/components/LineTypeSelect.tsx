import type { BudgetLineType } from '../lib/budget-types'

/** The types an expense line can be, in plain words, in the order they're offered */
const EXPENSE_TYPES: [BudgetLineType, string][] = [
  ['fixed', 'Monthly bill'],
  ['variable-predictable', 'Varies month to month'],
  ['variable-discretionary', 'Flexible'],
  ['one-time', 'One-time'],
]

interface LineTypeSelectProps {
  /** The line's name, as the table shows it: the select is named for it */
  name: string
  type: BudgetLineType
  onChange: (type: BudgetLineType) => void
}

/** An expense line's type, to change: a One-time line is left out of the monthly budget */
export function LineTypeSelect({ name, type, onChange }: LineTypeSelectProps) {
  return (
    <select
      className="budget-type-select"
      aria-label={`Type of ${name}`}
      value={type}
      onChange={(e) => {
        const picked = EXPENSE_TYPES.find(([value]) => value === e.target.value)
        if (picked) onChange(picked[0])
      }}
    >
      {EXPENSE_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>
  )
}
