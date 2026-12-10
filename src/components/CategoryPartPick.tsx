import { CATEGORIES } from '../lib/types'
import type { TableRow } from '../lib/tableRows'
import { subcategoriesOf } from '../lib/taxonomy'

interface CategoryPartPickProps {
  row: TableRow
  /** A category and subcategory the user picked for the row: a correction. '' is no subcategory */
  onOverride: (id: string, category: string, subcategory: string) => void
}

/** A choice's value: its category and part, apart where no category's name has the mark */
const choice = (category: string, part: string) => `${category}|${part}`

/**
 * A row's category and subcategory in one choice, on a phone, where there's no room for two: each
 * category, under its name, as itself ("Education") and as each of its parts ("Education ›
 * Tuition"). Like CategoryPick, it lies unseen over the whole row (global.css), and a row no one
 * has sorted yet asks for one
 */
export function CategoryPartPick({ row, onOverride }: CategoryPartPickProps) {
  return (
    <select
      className={`tx-category-select${row.unsorted ? ' tx-category-select--unsorted' : ''}`}
      aria-label={`Category for ${row.store} on ${row.date}`}
      value={row.unsorted ? '' : choice(row.category, row.part)}
      onChange={(e) => {
        const at = e.target.value.indexOf('|')
        onOverride(row.tx.id, e.target.value.slice(0, at), e.target.value.slice(at + 1))
      }}
    >
      {row.unsorted && <option value="" disabled>Choose a category</option>}
      {CATEGORIES.map((category) => (
        <optgroup key={category} label={category}>
          <option value={choice(category, '')}>{category}</option>
          {(category === row.category ? row.parts : subcategoriesOf(category)).map((part) => (
            <option key={part} value={choice(category, part)}>{category} › {part}</option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}
