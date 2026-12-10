import { useState } from 'react'
import type { CategoryRow } from '../lib/categoryRows'
import type { ChartPick } from '../lib/sankey'
import { CategoryRowButton } from './CategoryRowButton'

interface CategoryListProps {
  /** The rows, ranked (categoryRows) */
  rows: CategoryRow[]
  /** As the chart's: opens a category into its parts, or closes it */
  onToggle: (id: string) => void
  /** As the chart's: lists a category's or a part's rows */
  onSelect: (pick: ChartPick) => void
  /** As the chart's: opens the Sort screen */
  onSort: () => void
  /** How many rows show before "Show N more" */
  limit?: number
}

/** Where the money went, as a list ranked by dollars: a tap on a row does what a click on its node does */
export function CategoryList({ rows, onToggle, onSelect, onSort, limit = 8 }: CategoryListProps) {
  const [all, setAll] = useState(false)
  const opened = rows.findIndex((row) => row.parts !== undefined)
  // "Show 1 more" would take the room the row itself would: it's shown. So is a row opened in the chart
  const shown = all || rows.length <= limit + 1 ? rows : rows.slice(0, Math.max(limit, opened + 1))
  const tap = (row: CategoryRow) => {
    if (row.action === 'sort') onSort()
    else if (row.action === 'open') onToggle(row.id)
    else onSelect({ source: row.id })
  }
  return (
    <>
      <ul className="category-list" role="list">
        {shown.map((row) => (
          <li key={row.id}>
            <CategoryRowButton row={row} onTap={tap} />
            {row.parts && (
              <ul className="category-list__parts" role="list">
                {row.parts.map((part) => <li key={part.id}><CategoryRowButton row={part} onTap={tap} /></li>)}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {shown.length < rows.length && (
        <button type="button" className="category-list__more" onClick={() => setAll(true)}>
          Show {rows.length - shown.length} more
        </button>
      )}
    </>
  )
}
