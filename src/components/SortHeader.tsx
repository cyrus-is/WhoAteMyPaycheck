import type { SortColumn, TableSort } from '../lib/tableSort'
import { columnDirection, sortByColumn } from '../lib/tableSort'

interface SortHeaderProps {
  column: SortColumn
  label: string
  /** The order the rows are listed in */
  sort: TableSort
  onSort: (sort: TableSort) => void
  className?: string
}

/**
 * A column's header, which lists the rows by that column: Newest first, Store A–Z, and the other way
 * on a second click. The column they're listed by says which way, with an arrow
 */
export function SortHeader({ column, label, sort, onSort, className }: SortHeaderProps) {
  const direction = columnDirection(column, sort)
  return (
    <th className={className} aria-sort={direction}>
      <button type="button" className={`tx-sort${direction ? ' tx-sort--active' : ''}`} onClick={() => onSort(sortByColumn(column, sort))}>
        {label}
        {direction && <span className="tx-sort__arrow" aria-hidden="true">{direction === 'ascending' ? '▲' : '▼'}</span>}
      </button>
    </th>
  )
}
