import { useState } from 'react'
import type { ReactNode } from 'react'
import type { Transaction } from '../lib/types'
import type { CorrectionInfo } from '../lib/corrections'
import { tableRows } from '../lib/tableRows'
import { useCompact } from '../hooks/useElementWidth'
import { CategoryPick } from './CategoryPick'
import { CategoryPartPick } from './CategoryPartPick'
import { SubcategoryPick } from './SubcategoryPick'
import { CorrectionActions } from './CorrectionActions'
import { TransactionRow } from './TransactionRow'
import { TransactionItem } from './TransactionItem'

interface TransactionTableProps {
  /** The rows to list: those the filters leave */
  transactions: Transaction[]
  /** How many rows there are before the filters */
  total: number
  /** Controls that narrow the rows, shown above them */
  filters?: ReactNode
  overrides: Record<string, string>
  /** The subcategories picked with corrections, by row id ('' for none) */
  subcategories: Record<string, string>
  correctionInfo: Record<string, CorrectionInfo>
  /** How many corrections there are */
  correctionCount: number
  /** Whether they are kept between visits */
  correctionsKept: boolean
  /** A category picked for a row, alone, or with a subcategory ('' for none) */
  onOverride: (id: string, category: string, subcategory?: string) => void
  onRemember: (id: string) => void
  onUndo: (id: string) => void
  onForget: (id: string) => void
  onForgetAll: () => void
}

/**
 * The rows in view, newest first: a table of date, store, category and amount, or on a phone, as
 * narrow as the chart draws itself compact, a list with the store over its category and date
 */
export function TransactionTable({
  transactions, total, filters, overrides, subcategories, correctionInfo, correctionCount, correctionsKept,
  onOverride, onRemember, onUndo, onForget, onForgetAll,
}: TransactionTableProps) {
  const [body, setBody] = useState<HTMLDivElement | null>(null)
  const compact = useCompact(body)
  const corrections = `${correctionCount} ${correctionCount === 1 ? 'correction' : 'corrections'}`
  const forgetAll = () => {
    if (window.confirm(`Forget all ${corrections}? Every corrected transaction goes back to the app's category.`)) onForgetAll()
  }
  if (total === 0) return null

  const rows = tableRows(transactions, overrides, subcategories).map((row) => {
    const id = row.tx.id
    const actions = (
      <CorrectionActions row={row} info={correctionInfo[id]} onRemember={onRemember} onUndo={onUndo} onForget={onForget} />
    )
    // On a phone, one choice of category and part; else a choice of each, the part's for a category with parts
    if (compact) {
      return <TransactionItem key={id} row={row} pick={<CategoryPartPick row={row} onOverride={onOverride} />} actions={actions} />
    }
    const pick = <CategoryPick row={row} onOverride={onOverride} />
    const part = row.parts.length > 0 ? <SubcategoryPick row={row} onOverride={onOverride} /> : null
    return <TransactionRow key={id} row={row} pick={pick} part={part} actions={actions} />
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
                  <th>Date</th>
                  <th>Merchant</th>
                  <th>Category</th>
                  <th className="tx-amount">Amount</th>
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
