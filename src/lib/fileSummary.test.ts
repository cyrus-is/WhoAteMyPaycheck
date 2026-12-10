import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { fileNotes, filesSpan, hasProblem, summarizeFiles } from './fileSummary'
import type { FileSummary } from './fileSummary'
import { detectFormat, parseTransactions } from './parser'
import { parseCsvText } from './readCsv'
import { classifyOffline } from './classifyOffline'
import type { LoadedFile } from './types'

/** A file as the app reads it (useCategorization's handleFiles): the real reader and parser */
function read(name: string, text: string): LoadedFile {
  const { headers, rows } = parseCsvText(text)
  const { transactions, skippedRows } = parseTransactions(name, rows, detectFormat(headers, rows))
  return { id: `f-${name}`, name, rawHeaders: headers, transactions, ...(skippedRows > 0 ? { skippedRows } : {}) }
}

const sample = (name: string) => readFileSync(resolve(__dirname, '../../sample-data', name), 'utf8').trim().split('\n')

describe('summarizeFiles', () => {
  it("names a file read cleanly with its rows and first and last days, and nothing to check", () => {
    const checking = read('chase-checking.csv', sample('chase-checking.csv').join('\n'))
    const [summary] = summarizeFiles([checking])
    expect(summary).toEqual({
      id: 'f-chase-checking.csv', name: 'chase-checking.csv', count: checking.transactions.length, duplicates: 0, skipped: 0,
      first: '2024-01-01', last: '2024-12-31',
    })
    expect(fileNotes(summary)).toEqual([])
    expect(hasProblem(summary)).toBe(false)
  })

  it('says the rows two exports of one account share are counted once, in the later one, which is no problem', () => {
    const [header, ...lines] = sample('chase-checking.csv')
    // January to July, then June to December: June and July are in both
    const early = read('checking-early.csv', [header, ...lines.filter((l) => l < '08')].join('\n'))
    const late = read('checking-late.csv', [header, ...lines.filter((l) => l >= '06')].join('\n'))
    const shared = early.transactions.filter((tx) => tx.date.getMonth() >= 5).length
    expect(shared).toBeGreaterThan(10)

    const [first, second] = summarizeFiles(classifyOffline([early, late]))
    // Each file's own rows and days
    expect(first).toMatchObject({ count: early.transactions.length, duplicates: 0, first: '2024-01-01', last: '2024-07-31' })
    expect(second).toMatchObject({ count: late.transactions.length, duplicates: shared, first: '2024-06-01', last: '2024-12-31' })
    // Each row counted once across the two
    expect(first.count + second.count - second.duplicates).toBe(read('all.csv', [header, ...lines].join('\n')).transactions.length)
    expect(fileNotes(first)).toEqual([])
    expect(fileNotes(second)).toEqual([
      { text: `${shared} of them were already in another file of this account, so they're counted once.`, problem: false },
    ])
    expect(hasProblem(second)).toBe(false)
  })

  it("says which months its account has no rows for, as something to check", () => {
    const [header, ...lines] = sample('chase-checking.csv')
    const noMarch = read('chase-checking.csv', [header, ...lines.filter((l) => !l.startsWith('03/'))].join('\n'))
    const [summary] = summarizeFiles(classifyOffline([noMarch]))
    expect(summary.missing).toEqual(['2024-03'])
    expect(fileNotes(summary, '2024')).toEqual([{ text: 'March is missing from this file.', problem: true }])
    expect(fileNotes(summary)).toEqual([{ text: 'March 2024 is missing from this file.', problem: true }])
    expect(hasProblem(summary)).toBe(true)
  })

  it('says how many rows were skipped as unreadable', () => {
    const one = read('one-bad.csv', 'Date,Description,Amount\n01/05/2024,CORNER GROCER,-12.00\nsoon,CORNER GROCER,-3.00\n')
    const two = read('two-bad.csv', 'Date,Description,Amount\n01/05/2024,CORNER GROCER,-12.00\nsoon,A,-3.00\n01/06/2024,B,lots\n')
    const [a, b] = summarizeFiles([one, two])
    expect(a).toMatchObject({ count: 1, skipped: 1, first: '2024-01-05', last: '2024-01-05' })
    expect(fileNotes(a)).toEqual([{ text: "1 row skipped: its date or amount couldn't be read.", problem: true }])
    expect(fileNotes(b)).toEqual([{ text: "2 rows skipped: their date or amount couldn't be read.", problem: true }])
    expect(hasProblem(a)).toBe(true)
  })

  it("says why a file couldn't be read, with no days or rows", () => {
    const failed: LoadedFile = {
      id: 'f-notes', name: 'notes.csv', rawHeaders: ['Date', 'Description', 'Notes'], transactions: [],
      parseError: 'no amount column (columns: Date, Description, Notes)',
    }
    const [summary] = summarizeFiles([failed])
    expect(summary).toEqual({
      id: 'f-notes', name: 'notes.csv', count: 0, duplicates: 0, skipped: 0, failed: 'no amount column (columns: Date, Description, Notes)',
    })
    expect(fileNotes(summary)).toEqual([{
      text: "Couldn't be read: no amount column (columns: Date, Description, Notes). Check that it's a transaction export from your bank.",
      problem: true,
    }])
    expect(hasProblem(summary)).toBe(true)
    // A file with no rows and no reason given is still one that couldn't be read
    expect(summarizeFiles([{ ...failed, parseError: undefined }])[0].failed).toBe('no transaction rows')
  })
})

describe('fileNotes', () => {
  const file = (count: number, duplicates: number): FileSummary => ({ id: 'f', name: 'f.csv', count, duplicates, skipped: 0 })
  const said = (summary: FileSummary) => fileNotes(summary).map((note) => note.text)

  it('says how many of a file\'s rows another file of the account already has: all, some, or one', () => {
    expect(said(file(119, 119))).toEqual(["All 119 were already in another file of this account, so they're counted once."])
    expect(said(file(1, 1))).toEqual(["It was already in another file of this account, so it's counted once."])
    expect(said(file(40, 12))).toEqual(["12 of them were already in another file of this account, so they're counted once."])
    expect(said(file(40, 1))).toEqual(["1 of them was already in another file of this account, so it's counted once."])
  })

  it('counts rows skipped as a problem beside rows counted once, which are not', () => {
    const both = { ...file(40, 12), skipped: 3 }
    expect(fileNotes(both).map((note) => note.problem)).toEqual([true, false])
    expect(hasProblem(both)).toBe(true)
  })
})

describe('filesSpan', () => {
  it('runs from the earliest first day to the latest last day, past the files that were not read', () => {
    const files = summarizeFiles([
      read('b.csv', 'Date,Description,Amount\n03/01/2024,B,-1.00\n03/31/2024,B,-1.00\n'),
      { id: 'f-x', name: 'x.csv', rawHeaders: [], transactions: [], parseError: 'no transaction rows' },
      read('a.csv', 'Date,Description,Amount\n01/15/2024,A,-1.00\n02/10/2024,A,-1.00\n'),
    ])
    expect(filesSpan(files)).toEqual({ first: '2024-01-15', last: '2024-03-31' })
    expect(filesSpan(files.slice(1, 2))).toBeUndefined()
    expect(filesSpan([])).toBeUndefined()
  })
})
