import { useState } from 'react'
import type { CSSProperties, MouseEvent, ReactNode } from 'react'
import type { Transaction } from '../lib/types'
import type { CorrectionInfo } from '../lib/corrections'
import { tableRows } from '../lib/tableRows'
import type { TableSort } from '../lib/tableSort'
import { useSortedRows } from '../hooks/useSortedRows'
import { useCompact } from '../hooks/useElementWidth'
import { useElementHeight } from '../hooks/useElementHeight'
import { CategoryPick } from './CategoryPick'
import { CategoryPartPick } from './CategoryPartPick'
import { SubcategoryPick } from './SubcategoryPick'
import { CorrectionActions } from './CorrectionActions'
import { TransactionRow } from './TransactionRow'
import { TransactionItem } from './TransactionItem'
import { onButton, showListTop } from './listTop'

interface TransactionTableProps {
  /** The rows to list: those the filters leave */
  transactions: Transaction[]
  /** How many rows there are before the filters */
  total: number
  /** The order to list them in */
  sort: TableSort
  /** What's listed, and in what order: while it's unchanged, a row changed here keeps its place (useSortedRows) */
  listing: string
  /** The table's header row (SortHeaders), which sets the order */
  head: ReactNode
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
 * The rows in view, in the order chosen: a table of date, store, category and amount, or on a phone, as
 * narrow as the chart draws itself compact, a list with the store over its category and date. The rows
 * are part of the page, which scrolls through them; the table's filters and column headers stay pinned
 * to the top of the window as it does, and on a phone nothing is pinned
 */
export function TransactionTable({
  transactions, total, sort, listing, head, filters, overrides, subcategories, correctionInfo, correctionCount, correctionsKept,
  onOverride: override, onRemember, onUndo: undo, onForget, onForgetAll,
}: TransactionTableProps) {
  const [body, setBody] = useState<HTMLDivElement | null>(null)
  const compact = useCompact(body)
  // The column headers are pinned under the filters, as tall as they are as they wrap
  const [pin, setPin] = useState<HTMLDivElement | null>(null)
  const pinHeight = useElementHeight(pin)
  // A change in the filters or the column headers, never one from the chart: made mid-list, the new listing shows from its top
  const [header, setHeader] = useState<HTMLDivElement | null>(null)
  const fromBar = () => { if (header) showListTop(header) }
  const clickInBar = (event: MouseEvent) => { if (onButton(event)) fromBar() }
  const { rows: listed, hold } = useSortedRows(tableRows(transactions, overrides, subcategories), sort, listing)
  // A row's category or part picked or undone here: it stays where it's listed until the order or a filter changes
  const onOverride = (id: string, ...pick: [category: string, subcategory?: string]) => { hold(id); override(id, ...pick) }
  const onUndo = (id: string) => { hold(id); undo(id) }
  const corrections = `${correctionCount} ${correctionCount === 1 ? 'correction' : 'corrections'}`
  const forgetAll = () => {
    if (window.confirm(`Forget all ${corrections}? Every corrected transaction goes back to the app's category.`)) onForgetAll()
  }
  if (total === 0) return null

  const rows = listed.map((row) => {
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
    <div className="tx-table-wrap" style={pinHeight === null ? undefined : { '--tx-pin-height': `${pinHeight}px` } as CSSProperties}>
      {/* Named by the tab it's in */}
      <div className="tx-table-header" ref={setHeader}>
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
      {filters && (
        <div ref={setPin} className={compact ? undefined : 'tx-table-pin'} onChange={fromBar} onClick={clickInBar}>{filters}</div>
      )}
      <div ref={setBody}>
        {transactions.length === 0 ? (
          <p className="tx-table-count tx-filters__empty">No transactions match.</p>
        ) : compact ? (
          // A list's role, which Safari drops from a list drawn with no bullets
          <ul className="tx-list" role="list">{rows}</ul>
        ) : (
          <table className="tx-table">
            <thead onClick={clickInBar}>{head}</thead>
            <tbody>{rows}</tbody>
          </table>
        )}
      </div>
    </div>
  )
}
