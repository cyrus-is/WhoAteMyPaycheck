import type { TableRow } from '../lib/tableRows'

interface SubcategoryPickProps {
  row: TableRow
  /** A subcategory the user picked for the row, with its category: a correction. '' is none */
  onOverride: (id: string, category: string, subcategory: string) => void
}

/**
 * A row's subcategory, beside its category, to change: its category's parts, and None, which the
 * chart draws under the category's own name. Shown only for a category with parts (TableRow.parts)
 */
export function SubcategoryPick({ row, onOverride }: SubcategoryPickProps) {
  return (
    <select
      className="tx-category-select tx-category-select--part"
      aria-label={`Subcategory for ${row.store} on ${row.date}`}
      value={row.part}
      onChange={(e) => onOverride(row.tx.id, row.category, e.target.value)}
    >
      <option value="">None</option>
      {row.parts.map((part) => <option key={part} value={part}>{part}</option>)}
    </select>
  )
}
