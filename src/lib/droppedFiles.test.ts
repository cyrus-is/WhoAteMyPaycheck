import { describe, it, expect } from 'vitest'
import { carriesFiles, notCsvMessage, splitDropped } from './droppedFiles'

const csv = (name: string) => new File(['Date,Description,Amount\n'], name, { type: 'text/csv' })
const pdf = new File(['%PDF-1.7'], 'statement.pdf', { type: 'application/pdf' })
const xlsx = new File(['PK'], 'activity.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
const named = (name: string) => new File([''], name, { type: 'application/pdf' })

describe('splitDropped', () => {
  it('refuses a PDF, loading nothing', () => {
    expect(splitDropped([pdf])).toEqual({ csv: [], refused: [pdf] })
  })

  it('loads the CSV files of a mixed drop, an upper-case one with no type too, and refuses the rest, in order', () => {
    const checking = csv('checking.csv')
    const extract = new File(['Date,Description,Amount\n'], 'EXPORT.CSV', { type: '' })
    expect(splitDropped([checking, pdf, extract, xlsx])).toEqual({ csv: [checking, extract], refused: [pdf, xlsx] })
  })

  it('loads a .txt or .tsv export, or a text file of any name, by its type', () => {
    const statement = new File(['Date\tDescription\tAmount\n'], 'Statement.txt', { type: 'text/plain' })
    const tsv = new File([''], 'activity.tsv', { type: '' })
    const plain = new File([''], 'download', { type: 'text/plain' })
    expect(splitDropped([statement, tsv, plain])).toEqual({ csv: [statement, tsv, plain], refused: [] })
  })

  it('refuses nothing when every file is a CSV file', () => {
    expect(splitDropped([csv('a.csv'), csv('b.csv')]).refused).toEqual([])
  })
})

describe('notCsvMessage', () => {
  it('names one file and says how to get a CSV', () => {
    expect(notCsvMessage([pdf])).toBe(
      "statement.pdf isn't a CSV file. On your bank's website, look for Download or Export and choose CSV.",
    )
  })

  it('names two files with "and"', () => {
    expect(notCsvMessage([pdf, xlsx])).toMatch(/^statement\.pdf and activity\.xlsx aren't CSV files\./)
  })

  it('names each file once, and at most three before saying how many others', () => {
    expect(notCsvMessage(['a.pdf', 'b.pdf', 'a.pdf', 'c.pdf', 'd.pdf'].map(named))).toMatch(
      /^a\.pdf, b\.pdf, c\.pdf and 1 other aren't CSV files\./,
    )
    expect(notCsvMessage(Array.from({ length: 50 }, (_, i) => named(`page-${i + 1}.pdf`)))).toBe(
      "page-1.pdf, page-2.pdf, page-3.pdf and 47 others aren't CSV files. On your bank's website, look for Download or Export and choose CSV.",
    )
    expect(notCsvMessage(['x.pdf', 'x.pdf'].map(named))).toMatch(/^x\.pdf isn't a CSV file\./)
  })
})

describe('carriesFiles', () => {
  const noFiles = [] as unknown as FileList

  it('says a drag carries files from its types, before the drop gives the files themselves', () => {
    expect(carriesFiles({ types: ['Files'], files: noFiles })).toBe(true)
  })

  it('says a drop carries files from the files themselves', () => {
    expect(carriesFiles({ types: [], files: [pdf] as unknown as FileList })).toBe(true)
  })

  it('says a drag of text, a link or nothing carries no files', () => {
    expect(carriesFiles({ types: ['text/plain'], files: noFiles })).toBe(false)
    expect(carriesFiles({ types: ['text/uri-list', 'text/html'], files: noFiles })).toBe(false)
    expect(carriesFiles(null)).toBe(false)
  })
})
