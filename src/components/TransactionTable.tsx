import { useState } from 'react'
import type { ReactNode, Ref } from 'react'
import type { Transaction } from '../lib/types'
import type { CorrectionInfo } from '../lib/corrections'
import { tableRows } from '../lib/tableRows'
import { useElementWidth } from '../hooks/useElementWidth'
import { COMPACT_BELOW } from './SankeyChart'
import { CategoryPick } from './CategoryPick'
import { CorrectionActions } from './CorrectionActions'
import { TransactionRow } from './TransactionRow'
import { TransactionItem } from './TransactionItem'

interface TransactionTableProps {
  ref?: Ref<HTMLDivElement>
  /** The rows to list: those the filters leave */
  transactions: Transaction[]
  /** How many rows there are before the filters */
  total: number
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
 * The rows in view, newest first: a table of date, store, category and amount, or on a phone, as
 * narrow as the chart draws itself compact, a list with the store over its category and date
 */
export function TransactionTable({
  ref, transactions, total, filters, overrides, correctionInfo, correctionCount, correctionsKept, onOverride, onRemember, onUndo, onForget, onForgetAll,
}: TransactionTableProps) {
  const [body, setBody] = useState<HTMLDivElement | null>(null)
  const width = useElementWidth(body)
  const compact = width !== null && width > 0 && width < COMPACT_BELOW
  const corrections = `${correctionCount} ${correctionCount === 1 ? 'correction' : 'corrections'}`
  const forgetAll = () => {
    if (window.confirm(`Forget all ${corrections}? Every corrected transaction goes back to the app's category.`)) onForgetAll()
  }
  if (total === 0) return null

  const rows = tableRows(transactions, overrides).map((row) => {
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
    <div className="tx-table-wrap" ref={ref}>
      <div className="tx-table-header">
        <h2>Transactions</h2>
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
