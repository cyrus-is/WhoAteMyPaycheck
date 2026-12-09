import type { LoadedFile, Transaction } from './types'
import { detectTransfers } from './transfers'
import { findDuplicates, mirrorDuplicates } from './dedupe'
import { classifyByMerchant } from './merchantLookup'
import { classifyByBankCategory } from './bankCategory'
import { classifyByDictionary } from './merchantDict'
import { isUnclassifiedDefault } from './classification'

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
 * take it away. A row the detector flags keeps the classification it had in `beforeTransfer`;
 * when the detector stops flagging it, that classification comes back (a Claude answer
 * included) instead of the row staying a Transfer by inertia.
 */
export function classifyOffline(files: LoadedFile[]): LoadedFile[] {
  const { accountOf, duplicates } = findDuplicates(files)
  const identified = files.map((file) => ({
    ...file,
    transactions: file.transactions.map((tx) => withIdentity(tx, accountOf.get(file.id) ?? file.name, duplicates.get(tx.id))),
  }))
  const transferIds = detectTransfers(identified.flatMap((f) => f.transactions).filter((tx) => !tx.duplicateOf))

  return mirrorDuplicates(identified.map((file) => ({
    ...file,
    transactions: file.transactions.map((current) => {
      if (transferIds.has(current.id)) {
        if (current.beforeTransfer) return current
        const { category, subcategory, source } = current
        return { ...current, category: 'Transfer', subcategory: '', source: undefined, beforeTransfer: { category, subcategory, source } }
      }
      return withOfflineAnswer(released(current))
    }),
  })))
}

/**
 * A row with no answer yet (isUnclassifiedDefault: the parser's default, or categorize's
 * "Other" placeholder for a row Claude skipped), answered by the offline layers if one of them
 * knows it. An answer that came back without a subcategory ("Shopping") is still an answer,
 * and is kept.
 */
export function withOfflineAnswer(tx: Transaction): Transaction {
  if (!isUnclassifiedDefault(tx)) return tx
  const dictMatch = classifyByDictionary(tx.description, tx.type)
  if (dictMatch) return { ...tx, category: dictMatch.category, subcategory: dictMatch.subcategory }
  const match = classifyByMerchant(tx.description, tx.type)
  if (match) return { ...tx, category: match.category, subcategory: match.subcategory }
  const bankMatch = classifyByBankCategory(tx.bankCategory, tx.type)
  if (bankMatch) {
    return { ...tx, category: bankMatch.category, subcategory: bankMatch.subcategory, source: bankMatch.source }
  }
  return tx
}

/** The row with its account and twin as findDuplicates found them; unchanged if they are. */
function withIdentity(tx: Transaction, account: string, duplicateOf: string | undefined): Transaction {
  if (tx.account === account && tx.duplicateOf === duplicateOf) return tx
  const next: Transaction = { ...tx, account }
  if (duplicateOf) next.duplicateOf = duplicateOf
  else delete next.duplicateOf
  return next
}

/** The row as it was before the detector held it as a Transfer; unchanged if it wasn't held. */
function released(tx: Transaction): Transaction {
  if (!tx.beforeTransfer) return tx
  const { beforeTransfer, ...rest } = tx
  return { ...rest, ...beforeTransfer }
}
