import type { Transaction } from '../lib/types'
import { CATEGORIES } from '../lib/types'
import { categoryLabel, isUnclassifiedDefault, UNSORTED } from '../lib/classification'
import type { CorrectionInfo } from '../lib/corrections'
import { decodeEntities } from '../lib/htmlEntities'

interface CategoryCellProps {
  tx: Transaction
  /** The user's correction of this transaction, if any */
  override: string | undefined
  info: CorrectionInfo | undefined
  onOverride: (id: string, category: string) => void
  onRemember: (id: string) => void
  onUndo: (id: string) => void
  onForget: (id: string) => void
}

export function CategoryCell({ tx, override, info, onOverride, onRemember, onUndo, onForget }: CategoryCellProps) {
  const merchant = info ? decodeEntities(info.merchant) : ''
  const category = override ?? tx.category
  const ownCorrection = info?.source === 'row'
  // A subcategory belongs to the app's category: a corrected row no longer has it
  const subcategory = override === undefined || override === tx.category ? tx.subcategory : ''
  return (
    <td>
      <select value={category} onChange={(e) => onOverride(tx.id, e.target.value)} className="tx-category-select">
        {CATEGORIES.map((c) => (
          <option key={c} value={c}>{c}</option>
        ))}
      </select>
      {subcategory ? (
        <span className="tx-subcategory"> · {subcategory}</span>
      ) : (
        override === undefined && isUnclassifiedDefault(tx) && <span className="tx-subcategory"> · {categoryLabel(UNSORTED)}</span>
      )}
      {info?.source === 'merchant' && (
        <span className="tx-report-wrap">
          <span className="tx-subcategory">Remembered for {merchant}</span>
          <button
            type="button"
            className="tx-correction-btn"
            onClick={() => onForget(tx.id)}
            aria-label={`Forget the correction for ${merchant}`}
          >
            Forget
          </button>
        </span>
      )}
      {ownCorrection && (
        <span className="tx-report-wrap">
          <button type="button" className="tx-correction-btn" onClick={() => onUndo(tx.id)} aria-label={`Undo the correction to ${category}`}>
            Undo
          </button>
        </span>
      )}
      {ownCorrection && info && info.others > 0 && info.merchantCategory !== category && (
        <span className="tx-report-wrap">
          <button
            type="button"
            className="tx-correction-btn"
            onClick={() => onRemember(tx.id)}
            title={`Also gives ${merchant}'s transactions in later visits this category, until you forget it`}
          >
            Apply to {info.others} more from {merchant}
          </button>
        </span>
      )}
    </td>
  )
}
