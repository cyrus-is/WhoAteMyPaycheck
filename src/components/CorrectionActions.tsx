import type { CorrectionInfo } from '../lib/corrections'
import type { TableRow } from '../lib/tableRows'
import { decodeEntities } from '../lib/htmlEntities'

interface CorrectionActionsProps {
  row: TableRow
  info: CorrectionInfo | undefined
  onRemember: (id: string) => void
  onUndo: (id: string) => void
  onForget: (id: string) => void
}

/**
 * What can be done with a row's correction: undo the user's own, give it to the merchant's other
 * rows, or forget the merchant's. Nothing for a row with no correction.
 */
export function CorrectionActions({ row, info, onRemember, onUndo, onForget }: CorrectionActionsProps) {
  if (info?.source === undefined) return null
  const id = row.tx.id
  const merchant = decodeEntities(info.merchant)
  const own = info.source === 'row'
  return (
    <div className="tx-actions">
      {info.source === 'merchant' && (
        <span>
          Remembered for {merchant}
          <button
            type="button"
            className="tx-correction-btn"
            onClick={() => onForget(id)}
            aria-label={`Forget the correction for ${merchant}`}
          >
            Forget
          </button>
        </span>
      )}
      {own && (
        <button type="button" className="tx-correction-btn" onClick={() => onUndo(id)} aria-label={`Undo the correction to ${row.category}`}>
          Undo
        </button>
      )}
      {own && info.others > 0 && info.merchantCategory !== row.category && (
        <button
          type="button"
          className="tx-correction-btn"
          onClick={() => onRemember(id)}
          title={`Also gives ${merchant}'s transactions in later visits this category, until you forget it`}
        >
          Apply to {info.others} more from {merchant}
        </button>
      )}
    </div>
  )
}
