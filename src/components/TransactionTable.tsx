import type { Transaction } from '../lib/types'
import type { CorrectionInfo } from '../lib/corrections'
import { CategoryCell } from './CategoryCell'

interface TransactionTableProps {
  transactions: Transaction[]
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

export function TransactionTable({
  transactions, overrides, correctionInfo, correctionCount, correctionsKept, onOverride, onRemember, onUndo, onForget, onForgetAll,
}: TransactionTableProps) {
  const corrections = `${correctionCount} ${correctionCount === 1 ? 'correction' : 'corrections'}`
  const forgetAll = () => {
    if (window.confirm(`Forget all ${corrections}? Every corrected transaction goes back to the app's category.`)) onForgetAll()
  }
  if (transactions.length === 0) return null

  const sorted = [...transactions].sort((a, b) => b.date.getTime() - a.date.getTime())

  return (
    <div className="tx-table-wrap">
      <div className="tx-table-header">
        <h2>Transactions</h2>
        <span className="tx-table-count">{transactions.length} transactions</span>
        {correctionCount > 0 && (
          <span className="tx-table-count">
            {corrections} {correctionsKept ? 'kept in this browser' : 'for this visit only'}
            <button type="button" className="tx-correction-btn" onClick={forgetAll}>Forget all</button>
          </span>
        )}
      </div>
      <div className="tx-table-scroll">
        <table className="tx-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Description</th>
              <th>Amount</th>
              <th>Type</th>
              <th>Category</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((tx) => (
              <tr key={tx.id} className={tx.type === 'credit' ? 'tx-row--credit' : ''}>
                <td className="tx-date">{tx.date.toLocaleDateString()}</td>
                <td className="tx-desc">{tx.description}</td>
                <td className={`tx-amount tx-amount--${tx.type}`}>
                  {tx.type === 'credit' ? '+' : '-'}${tx.amount.toFixed(2)}
                </td>
                <td>{tx.type}</td>
                <CategoryCell
                  tx={tx}
                  override={overrides[tx.id]}
                  info={correctionInfo[tx.id]}
                  onOverride={onOverride}
                  onRemember={onRemember}
                  onUndo={onUndo}
                  onForget={onForget}
                />
                <td className="tx-source">{tx.sourceFile}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
