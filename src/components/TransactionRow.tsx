import type { ReactNode } from 'react'
import type { TableRow } from '../lib/tableRows'

interface TransactionRowProps {
  row: TableRow
  /** Its category, to change (CategoryPick) */
  pick: ReactNode
  /** Its subcategory, to change (SubcategoryPick), when its category has parts */
  part: ReactNode
  /** What can be done with its correction (CorrectionActions) */
  actions: ReactNode
}

/** A row of the transaction table: the date, the store over the bank's line, the category and its part, the amount */
export function TransactionRow({ row, pick, part, actions }: TransactionRowProps) {
  return (
    <tr className={row.unsorted ? 'tx-row--unsorted' : undefined}>
      <td className="tx-date">{row.date}</td>
      <td className="tx-merchant">
        <span className="tx-merchant__store">{row.store}</span>
        {row.bank && <span className="tx-merchant__bank">{row.bank}</span>}
      </td>
      <td className="tx-category">
        {pick}
        {part && <><span className="tx-subcategory" aria-hidden="true"> · </span>{part}</>}
        {actions}
      </td>
      <td className={`tx-amount tx-amount--${row.tx.type}`}>{row.amount}</td>
    </tr>
  )
}
