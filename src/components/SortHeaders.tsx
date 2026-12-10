import type { SortColumn, TableSort } from '../lib/tableSort'
import { columnDirection, sortByColumn } from '../lib/tableSort'

interface SortHeadersProps {
  /** The order the rows are listed in */
  sort: TableSort
  onSort: (sort: TableSort) => void
}

// Each column's width is its header's (global.css), the store's what the others leave
const COLUMNS: { column: SortColumn; label: string; className?: string }[] = [
  { column: 'date', label: 'Date', className: 'tx-col-date' },
  { column: 'store', label: 'Store' },
  { column: 'category', label: 'Category', className: 'tx-col-category' },
  { column: 'amount', label: 'Amount', className: 'tx-amount tx-col-amount' },
]

/**
 * The transaction table's header row. A click on a column's header lists the rows by it, as
 * Newest first or Store A–Z, and the other way on a second click. The column they're listed by
 * says which way, with an arrow
 */
export function SortHeaders({ sort, onSort }: SortHeadersProps) {
  return (
    <tr>
      {COLUMNS.map(({ column, label, className }) => {
        const direction = columnDirection(column, sort)
        return (
          <th key={column} className={className} aria-sort={direction}>
            <button type="button" className={`tx-sort${direction ? ' tx-sort--active' : ''}`} onClick={() => onSort(sortByColumn(column, sort))}>
              {label}
              {direction && <span className="tx-sort__arrow" aria-hidden="true">{direction === 'ascending' ? '▲' : '▼'}</span>}
            </button>
          </th>
        )
      })}
    </tr>
  )
}
