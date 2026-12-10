import { CATEGORIES } from '../lib/types'
import type { TableRow } from '../lib/tableRows'

interface CategoryPickProps {
  row: TableRow
  /** A category the user picked for the row: a correction */
  onOverride: (id: string, category: string) => void
}

/**
 * A row's category, to change. A row no one has sorted yet asks for one: "Choose a category". On a
 * phone it lies unseen over the whole row, so a tap anywhere on the row opens it (global.css)
 */
export function CategoryPick({ row, onOverride }: CategoryPickProps) {
  return (
    <select
      className={`tx-category-select${row.unsorted ? ' tx-category-select--unsorted' : ''}`}
      aria-label={`Category for ${row.store} on ${row.date}`}
      value={row.unsorted ? '' : row.category}
      onChange={(e) => onOverride(row.tx.id, e.target.value)}
    >
      {row.unsorted && <option value="" disabled>Choose a category</option>}
      {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
    </select>
  )
}
