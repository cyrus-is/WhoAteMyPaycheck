import type { LoadedFile } from './types'

// Ids are short, since Claude is sent them, and unique in the page: a file restored from a saved
// visit (lib/savedVisit.ts) keeps its ids, so new ones continue past them (continueIdsPast)
let fileCounter = 0
let transactionCounter = 0

/** A new loaded file's id */
export function newFileId(): string {
  return `file-${++fileCounter}`
}

/** A new transaction's id */
export function newTransactionId(): string {
  return `tx-${++transactionCounter}`
}

/** Makes the ids given from now on differ from those of these files and their transactions */
export function continueIdsPast(files: LoadedFile[]): void {
  for (const file of files) {
    fileCounter = Math.max(fileCounter, idNumber(file.id, 'file-'))
    for (const tx of file.transactions) transactionCounter = Math.max(transactionCounter, idNumber(tx.id, 'tx-'))
  }
}

/** The number in an id this module gave, or 0 for any other id */
function idNumber(id: string, prefix: string): number {
  const digits = id.startsWith(prefix) ? id.slice(prefix.length) : ''
  return /^[1-9]\d{0,14}$/.test(digits) ? Number(digits) : 0
}
