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

/**
 * Write a categorization run's answers into the files as they are now: Claude's, or the example's
 * own (lib/exampleAnswers.ts). Files can change while a run is in flight, pairing or releasing
 * rows, so each row is judged by its state now:
 *  - a Transfer an offline layer filed keeps that answer;
 *  - a row paired mid-run keeps the answer the run brought back, for its release;
 *  - a row Claude skipped takes the offline layers' answer if they have one, and otherwise stays
 *    unanswered, so it is retried;
 *  - every other answered row takes the run's answer, and a row with no answer keeps what it had.
 */
export function mergeCategorization(files: LoadedFile[], answers: CategorizationAnswer[]): LoadedFile[] {
  const answerOf = new Map(answers.map((a) => [a.id, a]))
  // A duplicate wasn't sent (it isn't counted): it takes its twin's answer (lib/dedupe.ts)
  return mirrorDuplicates(files.map((file) => ({
    ...file,
    transactions: file.transactions.map((tx) => {
      const answer = answerOf.get(tx.id)
      if (!answer) return tx
      if (tx.category === 'Transfer') {
        // An offline layer's Transfer (not held by the detector) keeps its answer.
        if (!tx.beforeTransfer) return tx
        return { ...tx, beforeTransfer: isSkippedPlaceholder(answer) ? classificationOf(skipped(tx)) : answered(answer) }
      }
      return isSkippedPlaceholder(answer) ? skipped(tx) : { ...tx, ...answered(answer) }
    }),
  })))
}

/**
 * A row Claude left out of its reply: the offline layers' answer if they have one; otherwise
 * unanswered, at its default category (a credit stays Income), so it is retried.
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
