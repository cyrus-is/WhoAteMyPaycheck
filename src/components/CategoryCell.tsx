import type { Transaction } from '../lib/types'
import { CATEGORIES } from '../lib/types'
import { isUnclassifiedDefault } from '../lib/classification'
import type { CorrectionInfo } from '../lib/corrections'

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

function buildReportUrl(tx: Transaction, originalCategory: string, correctedCategory: string): string {
  const title = encodeURIComponent(`Misclassification: "${tx.description}" → ${correctedCategory}`)
  const body = encodeURIComponent(
    `**Description:** ${tx.description}\n` +
    `**Amount:** $${tx.amount.toFixed(2)}\n` +
    `**Type:** ${tx.type}\n` +
    `**Classified as:** ${originalCategory}${tx.subcategory ? ` / ${tx.subcategory}` : ''}\n` +
    `**Correct category:** ${correctedCategory}\n\n` +
    `---\n_Reported via the in-app misclassification tool. ` +
    `Do not include sensitive information — this becomes a public GitHub issue._`
  )
  return `https://github.com/cyrus-is/spending-sankey/issues/new?title=${title}&body=${body}&labels=misclassification`
}

export function CategoryCell({ tx, override, info, onOverride, onRemember, onUndo, onForget }: CategoryCellProps) {
  const category = override ?? tx.category
  const ownCorrection = info?.source === 'row'
  const isCorrected = ownCorrection && override !== tx.category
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
        override === undefined && isUnclassifiedDefault(tx) && <span className="tx-subcategory"> · Uncategorized</span>
      )}
      {info?.source === 'merchant' && (
        <span className="tx-report-wrap">
          <span className="tx-subcategory">Remembered for {info.merchant}</span>
          <button
            type="button"
            className="tx-correction-btn"
            onClick={() => onForget(tx.id)}
            aria-label={`Forget the correction for ${info.merchant}`}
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
            title={`Also gives ${info.merchant}'s transactions in later visits this category, until you forget it`}
          >
            Apply to {info.others} more from {info.merchant}
          </button>
        </span>
      )}
      {isCorrected && (
        <span className="tx-report-wrap">
          <a
            className="tx-report-link"
            href={buildReportUrl(tx, tx.category, category)}
            target="_blank"
            rel="noopener noreferrer"
            title="Report this misclassification to help improve the classifier. Opens a public GitHub issue — don't click if the transaction details are private."
          >
            Report misclassification
          </a>
        </span>
      )}
    </td>
  )
}
