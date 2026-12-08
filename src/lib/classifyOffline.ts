import type { LoadedFile } from './types'
import { detectTransfers } from './transfers'
import { defaultCategory } from './classification'
import { classifyByMerchant } from './merchantLookup'
import { classifyByBankCategory } from './bankCategory'
import { classifyByDictionary } from './merchantDict'

/**
 * Free, key-free offline layers — transfer detection, the shipped merchant dictionary, the
 * merchant regex table, and bank-provided category harvesting
 * (docs/classification-improvement-fable.md §2.C/§2.D/§2.F, §4 PR-3/PR-5/PR-7) — run over
 * every loaded file whenever the set of files changes, so a Sankey can render before any API
 * key exists. The dictionary runs first (§3's layer ranking: shipped dictionary before the
 * regex table's generic keyword rules); bank category only applies when neither classifies
 * the merchant — it's a mid-confidence hint, not truth.
 *
 * Transfer pairing is one-to-one, so adding or removing a file can move a row's partner or
 * take it away. A row the detector flagged for `previous` but not for `next` goes back to the
 * parser default and through the layers again, rather than staying a Transfer by inertia.
 */
export function classifyOffline(previous: LoadedFile[], next: LoadedFile[]): LoadedFile[] {
  const transferIds = detectTransfers(next.flatMap((f) => f.transactions))
  const previousTransferIds = detectTransfers(previous.flatMap((f) => f.transactions))

  return next.map((file) => ({
    ...file,
    transactions: file.transactions.map((current) => {
      if (transferIds.has(current.id)) return { ...current, category: 'Transfer' }
      const tx = previousTransferIds.has(current.id)
        ? { ...current, category: defaultCategory(current.type), subcategory: '', source: undefined }
        : current
      if (tx.category === 'Transfer' || tx.subcategory !== '') return tx
      const dictMatch = classifyByDictionary(tx.description, tx.type)
      if (dictMatch) return { ...tx, category: dictMatch.category, subcategory: dictMatch.subcategory }
      const match = classifyByMerchant(tx.description, tx.type)
      if (match) return { ...tx, category: match.category, subcategory: match.subcategory }
      const bankMatch = classifyByBankCategory(tx.bankCategory, tx.type)
      if (bankMatch) {
        return { ...tx, category: bankMatch.category, subcategory: bankMatch.subcategory, source: bankMatch.source }
      }
      return tx
    }),
  }))
}
