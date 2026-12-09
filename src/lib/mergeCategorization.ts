import type { LoadedFile, Transaction } from './types'
import { defaultCategory, isSkippedPlaceholder } from './classification'
import { withOfflineAnswer } from './classifyOffline'
import { mirrorDuplicates } from './dedupe'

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
 *  - a held Transfer isn't re-sent; one an offline layer filed keeps that answer. After a mode change its old-mode answer is dropped, so it
 *    is categorized again in this mode if released;
 *  - a row paired mid-run keeps the answer the run brought back, for its release;
 *  - after a mode change, a row held when the run started and released mid-run drops the
 *    old-mode answer it got back, and gets the offline layers as a row released after the run
 *    does;
 *  - a row Claude skipped takes the offline layers' answer if they have one, and otherwise stays
 *    unanswered, so it is retried;
 *  - every other answered row takes the run's answer.
 */
export function mergeCategorization(
  files: LoadedFile[],
  answers: CategorizationAnswer[],
  { modeChangedRun, heldAtStart }: MergeContext,
): LoadedFile[] {
  const answerOf = new Map(answers.map((a) => [a.id, a]))
  // A duplicate wasn't sent (it isn't counted): it takes its twin's answer (lib/dedupe.ts)
  return mirrorDuplicates(files.map((file) => ({
    ...file,
    transactions: file.transactions.map((tx) => {
      const answer = answerOf.get(tx.id)
      const notAnswered = { category: defaultCategory(tx.type), subcategory: '', source: undefined }
      if (tx.category === 'Transfer') {
        // An offline layer's Transfer (not held by the detector) keeps its answer.
        if (!tx.beforeTransfer) return tx
        if (answer) return { ...tx, beforeTransfer: isSkippedPlaceholder(answer) ? classificationOf(skipped(tx)) : answered(answer) }
        return modeChangedRun ? { ...tx, beforeTransfer: notAnswered } : tx
      }
      if (answer) return isSkippedPlaceholder(answer) ? skipped(tx) : { ...tx, ...answered(answer) }
      if (modeChangedRun && heldAtStart.has(tx.id)) return withOfflineAnswer({ ...tx, ...notAnswered })
      return tx
    }),
  })))
}

/**
 * A row Claude left out of its reply: the offline layers' answer if they have one, as after a
 * mode change, when a row they answered is sent to Claude again; otherwise unanswered, at its
 * default category (a credit stays Income), so it is retried.
 */
function skipped(tx: Transaction): Transaction {
  return withOfflineAnswer({ ...tx, category: defaultCategory(tx.type), subcategory: '', source: undefined })
}

function classificationOf({ category, subcategory, source }: Transaction): Pick<Transaction, 'category' | 'subcategory' | 'source'> {
  return { category, subcategory, source }
}

/** An answer as a row's classification, written as it came back. */
function answered({ category, subcategory }: CategorizationAnswer): Pick<Transaction, 'category' | 'subcategory' | 'source'> {
  return { category, subcategory, source: undefined }
}
