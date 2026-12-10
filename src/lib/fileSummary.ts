import type { LoadedFile } from './types'
import { dataBounds } from './dateRange'

/** What the files menu says of one loaded file */
export interface FileSummary {
  id: string
  name: string
  /** Its rows that are counted. The counts of all the files add up to the rows counted in all */
  count: number
  /** Its rows counted once: an export of the same account loaded before it has them too (lib/dedupe.ts) */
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
      count: file.transactions.length - duplicates,
      duplicates,
      skipped: file.skippedRows ?? 0,
      ...(minDate ? { first: minDate, last: maxDate } : {}),
      ...(failed !== undefined ? { failed } : {}),
    }
  })
}

const rows = (n: number) => `${n} ${n === 1 ? 'row' : 'rows'}`

/** What there is to check in a file, each said in a sentence: none when it read cleanly */
export function fileNotes(file: FileSummary): string[] {
  const notes: string[] = []
  if (file.failed !== undefined) {
    notes.push(`Couldn't be read: ${file.failed}. Check that it's a transaction export from your bank.`)
  }
  if (file.skipped > 0) {
    const their = file.skipped === 1 ? 'its' : 'their'
    notes.push(`${rows(file.skipped)} skipped: ${their} date or amount couldn't be read.`)
  }
  if (file.duplicates > 0) {
    const them = file.duplicates === 1 ? 'it' : 'them'
    notes.push(`${rows(file.duplicates)} counted once: another file of the same account already has ${them}.`)
  }
  return notes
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
