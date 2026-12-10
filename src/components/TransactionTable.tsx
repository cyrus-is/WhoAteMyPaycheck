import { useState } from 'react'
import type { ReactNode } from 'react'
import type { Transaction } from '../lib/types'
import type { CorrectionInfo } from '../lib/corrections'
import { tableRows } from '../lib/tableRows'
import type { TableSort } from '../lib/tableSort'
import { useSortedRows } from '../hooks/useSortedRows'
import { useCompact } from '../hooks/useElementWidth'
import { CategoryPick } from './CategoryPick'
import { CorrectionActions } from './CorrectionActions'
import { TransactionRow } from './TransactionRow'
import { TransactionItem } from './TransactionItem'
import { SortHeader } from './SortHeader'

interface TransactionTableProps {
  /** The rows to list: those the filters leave */
  transactions: Transaction[]
  /** How many rows there are before the filters */
  total: number
  /** The order to list them in, which the column headers set */
  sort: TableSort
  onSort: (sort: TableSort) => void
  /** What's listed, and in what order: while it's unchanged, each row keeps its place (useSortedRows) */
  listing: string
  /** Controls that narrow the rows, shown above them */
  filters?: ReactNode
  overrides: Record<string, string>
  correctionInfo: Record<string, CorrectionInfo>
  /** How many corrections there are */
  correctionCount: number
  /** Whether they are kept between visits */
  correctionsKept: boolean
  onOverride: (id: string, category: string) => void
  onRemember: (id: string) => void
  onUndo: (id: string) => void
  onForget: (id: string) => void
  onForgetAll: () => void
}

/**
 * The rows in view, in the order chosen: a table of date, store, category and amount, or on a phone, as
 * narrow as the chart draws itself compact, a list with the store over its category and date
 */
export function TransactionTable({
  transactions, total, sort, onSort, listing, filters, overrides, correctionInfo, correctionCount, correctionsKept,
  onOverride, onRemember, onUndo, onForget, onForgetAll,
}: TransactionTableProps) {
  const [body, setBody] = useState<HTMLDivElement | null>(null)
  const compact = useCompact(body)
  const listed = useSortedRows(tableRows(transactions, overrides), sort, listing)
  const corrections = `${correctionCount} ${correctionCount === 1 ? 'correction' : 'corrections'}`
  const forgetAll = () => {
    if (window.confirm(`Forget all ${corrections}? Every corrected transaction goes back to the app's category.`)) onForgetAll()
  }
  if (total === 0) return null

  const rows = listed.map((row) => {
    const id = row.tx.id
    const pick = <CategoryPick row={row} onOverride={onOverride} />
    const actions = (
      <CorrectionActions row={row} info={correctionInfo[id]} onRemember={onRemember} onUndo={onUndo} onForget={onForget} />
    )
    return compact
      ? <TransactionItem key={id} row={row} pick={pick} actions={actions} />
      : <TransactionRow key={id} row={row} pick={pick} actions={actions} />
  })

  return (
    <div className="tx-table-wrap">
      {/* Named by the tab it's in */}
      <div className="tx-table-header">
        <span className="tx-table-count" aria-live="polite">
          {transactions.length === total ? total : `${transactions.length} of ${total}`} transactions
        </span>
        {correctionCount > 0 && (
          <span className="tx-table-count">
            {corrections} {correctionsKept ? 'kept in this browser' : 'for this visit only'}
            <button type="button" className="tx-correction-btn" onClick={forgetAll}>Forget all</button>
          </span>
        )}
      </div>
      {filters}
      <div ref={setBody}>
        {transactions.length === 0 ? (
          <p className="tx-table-count tx-filters__empty">No transactions match.</p>
        ) : compact ? (
          // A list's role, which Safari drops from a list drawn with no bullets
          <ul className="tx-table-scroll tx-list" role="list">{rows}</ul>
        ) : (
          <div className="tx-table-scroll">
            <table className="tx-table">
              <thead>
                <tr>
                  <SortHeader column="date" label="Date" sort={sort} onSort={onSort} />
                  <SortHeader column="store" label="Store" sort={sort} onSort={onSort} />
                  <SortHeader column="category" label="Category" sort={sort} onSort={onSort} />
                  <SortHeader column="amount" label="Amount" sort={sort} onSort={onSort} className="tx-amount" />
                </tr>
              </thead>
              <tbody>{rows}</tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
