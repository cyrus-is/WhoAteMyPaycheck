import type { LoadedFile } from './types'
import { dataBounds } from './dateRange'

/** What the files menu says of one loaded file */
export interface FileSummary {
  id: string
  name: string
  /** Its rows read, those counted once included */
  count: number
  /** Of its rows, those counted once: an export of the same account loaded before it has them too
   *  (lib/dedupe.ts). Overlapping downloads of one account are usual, so they're no problem */
  duplicates: number
  /** Its rows left out: their date or amount couldn't be read */
  skipped: number
  /** Its first and last days with rows, as YYYY-MM-DD. Unset when no row could be read */
  first?: string
  last?: string
  /** Why it couldn't be read, when it couldn't */
  failed?: string
}

/** Each loaded file, in the order loaded: its rows and days, and what went wrong reading it */
export function summarizeFiles(files: LoadedFile[]): FileSummary[] {
  return files.map((file) => {
    const duplicates = file.transactions.filter((tx) => tx.duplicateOf !== undefined).length
    // Its days are the days its rows are on, counted or not: they're what the file covers
    const { minDate, maxDate } = dataBounds(file.transactions)
    const failed = file.parseError ?? (file.transactions.length === 0 ? 'no transaction rows' : undefined)
    return {
      id: file.id,
      name: file.name,
      count: file.transactions.length,
      duplicates,
      skipped: file.skippedRows ?? 0,
      ...(minDate ? { first: minDate, last: maxDate } : {}),
      ...(failed !== undefined ? { failed } : {}),
    }
  })
}

/** Something said of a file in the files menu. A problem (rows skipped, the file not read) is one
 *  to check; the rest just say what the app did */
export interface FileNote {
  text: string
  problem: boolean
}

const rows = (n: number) => `${n} ${n === 1 ? 'row' : 'rows'}`

/** What there is to say of a file, each in a sentence: none when it read cleanly with nothing shared */
export function fileNotes(file: FileSummary): FileNote[] {
  const notes: FileNote[] = []
  if (file.failed !== undefined) {
    notes.push({ text: `Couldn't be read: ${file.failed}. Check that it's a transaction export from your bank.`, problem: true })
  }
  if (file.skipped > 0) {
    const their = file.skipped === 1 ? 'its' : 'their'
    notes.push({ text: `${rows(file.skipped)} skipped: ${their} date or amount couldn't be read.`, problem: true })
  }
  if (file.duplicates > 0) notes.push({ text: countedOnce(file), problem: false })
  return notes
}

/** Of a file's rows, those another file of the account already has: all of them, or some */
function countedOnce({ count, duplicates }: FileSummary): string {
  if (duplicates < count) {
    return duplicates === 1
      ? "1 of them was already in another file of this account, so it's counted once."
      : `${duplicates} of them were already in another file of this account, so they're counted once.`
  }
  return count === 1
    ? "It was already in another file of this account, so it's counted once."
    : `All ${count} were already in another file of this account, so they're counted once.`
}

/** Whether a file has something to check: rows skipped, or it couldn't be read */
export function hasProblem(file: FileSummary): boolean {
  return fileNotes(file).some((note) => note.problem)
}

/** The first and last days of all the files read, or undefined with none read */
export function filesSpan(files: FileSummary[]): { first: string; last: string } | undefined {
  let span: { first: string; last: string } | undefined
  for (const { first, last } of files) {
    if (first === undefined || last === undefined) continue
    span = span === undefined
      ? { first, last }
      : { first: first < span.first ? first : span.first, last: last > span.last ? last : span.last }
  }
  return span
}
