import type { ReactNode } from 'react'
import type { TableRow } from '../lib/tableRows'

interface TransactionItemProps {
  row: TableRow
  /** Its category and part, to change (CategoryPartPick): unseen, over the row, so a tap on the row opens it */
  pick: ReactNode
  /** What can be done with its correction (CorrectionActions), under the row */
  actions: ReactNode
}

/** A row of the transaction table on a phone: the store, over its category, its part and the date, and the amount */
export function TransactionItem({ row, pick, actions }: TransactionItemProps) {
  return (
    <li className={`tx-item${row.unsorted ? ' tx-item--unsorted' : ''}`}>
      <div className="tx-item__row">
        <div className="tx-item__text">
          <span className="tx-item__store">{row.store}</span>
          <span className="tx-item__meta">
            {row.unsorted ? 'Not sorted yet: tap to choose' : `${row.category}${row.part ? ` › ${row.part}` : ''}, ${row.date}`}
          </span>
        </div>
        <span className={`tx-item__amount tx-amount--${row.tx.type}`}>{row.amount}</span>
        {pick}
      </div>
      {actions}
    </li>
  )
}
