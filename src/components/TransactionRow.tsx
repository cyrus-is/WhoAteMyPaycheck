import type { ReactNode } from 'react'
import type { TableRow } from '../lib/tableRows'

interface TransactionRowProps {
  row: TableRow
  /** Its category, to change (CategoryPick) */
  pick: ReactNode
  /** What can be done with its correction (CorrectionActions) */
  actions: ReactNode
}

/** A row of the transaction table: the date, the store over the bank's line, the category, the amount */
export function TransactionRow({ row, pick, actions }: TransactionRowProps) {
  return (
    <tr className={row.unsorted ? 'tx-row--unsorted' : undefined}>
      <td className="tx-date">{row.date}</td>
      <td className="tx-merchant">
        <span className="tx-merchant__store">{row.store}</span>
        {row.bank && <span className="tx-merchant__bank">{row.bank}</span>}
      </td>
      <td className="tx-category">
        {pick}
        {row.subcategory && <span className="tx-subcategory"> · {row.subcategory}</span>}
        {actions}
      </td>
      <td className={`tx-amount tx-amount--${row.tx.type}`}>{row.amount}</td>
    </tr>
  )
}
