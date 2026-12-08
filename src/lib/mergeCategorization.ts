import type { LoadedFile, Transaction } from './types'
import { defaultCategory } from './classification'
import { withOfflineAnswer } from './classifyOffline'

/** One answer from a categorization run. */
export interface CategorizationAnswer {
  id: string
  category: string
  subcategory: string
}

export interface MergeContext {
  /** The categorization mode changed since the last run, so every unheld row was re-sent. */
  modeChangedRun: boolean
  /** Rows held as Transfer when the run started. */
  heldAtStart: ReadonlySet<string>
}

/**
 * Write a categorization run's answers into the files as they are now. Files can change while
 * the run is in flight, pairing or releasing rows, so each row is judged by its state then and
 * now:
 *  - a held Transfer isn't re-sent. After a mode change its old-mode answer is dropped, so it
 *    is categorized again in this mode if released;
 *  - a row paired mid-run keeps the answer the run brought back, for its release;
 *  - after a mode change, a row held when the run started and released mid-run drops the
 *    old-mode answer it got back, and gets the offline layers as a row released after the run
 *    does;
 *  - every other answered row takes the run's answer.
 */
export function mergeCategorization(
  files: LoadedFile[],
  answers: CategorizationAnswer[],
  { modeChangedRun, heldAtStart }: MergeContext,
): LoadedFile[] {
  const answerOf = new Map(answers.map((a) => [a.id, a]))
  return files.map((file) => ({
    ...file,
    transactions: file.transactions.map((tx) => {
      const answer = answerOf.get(tx.id)
      const notAnswered = { category: defaultCategory(tx.type), subcategory: '', source: undefined }
      if (tx.category === 'Transfer') {
        if (answer) return { ...tx, beforeTransfer: answered(answer) }
        if (!modeChangedRun || !tx.beforeTransfer) return tx
        return { ...tx, beforeTransfer: notAnswered }
      }
      if (answer) return { ...tx, ...answered(answer) }
      if (modeChangedRun && heldAtStart.has(tx.id)) return withOfflineAnswer({ ...tx, ...notAnswered })
      return tx
    }),
  }))
}

/**
 * An answer as a row's classification. An empty subcategory marks a row nobody has answered
 * (the offline layers fill it, a run re-sends it), so an answer without one takes the category
 * name, as the detailed prompt asks for when nothing fits.
 */
function answered({ category, subcategory }: CategorizationAnswer): Pick<Transaction, 'category' | 'subcategory' | 'source'> {
  return { category, subcategory: subcategory || category, source: undefined }
}
