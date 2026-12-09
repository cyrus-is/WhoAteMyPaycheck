import { describe, it, expect } from 'vitest'
import { findDuplicates, mirrorDuplicates, rowKey, sameExport, uniqueName } from './dedupe'
import { detectFormat, parseTransactions } from './parser'
import type { LoadedFile, Transaction } from './types'

const HEADERS = ['Date', 'Description', 'Debit', 'Credit']
let seq = 0

/** One row: "MM-DD description amount", a debit unless the amount is negative. */
function row(sourceFile: string, spec: string): Transaction {
  const [md, ...rest] = spec.split(' ')
  const amount = Number(rest.pop())
  const [m, d] = md.split('-').map(Number)
  return {
    id: `r${++seq}`,
    date: new Date(2024, m - 1, d),
    description: rest.join(' '),
    amount: Math.abs(amount),
    type: amount < 0 ? 'credit' : 'debit',
    category: 'Other',
    subcategory: '',
    sourceFile,
  }
}

function file(name: string, rows: string[], headers = HEADERS): LoadedFile {
  return { id: `f-${name}`, name, rawHeaders: headers, transactions: rows.map((r) => row(name, r)) }
}

/** A file parsed from CSV lines through the real parser, so its identity columns count. */
function csv(name: string, lines: string[]): LoadedFile {
  const headers = lines[0].split(',')
  const rows = lines.slice(1).map((line) => Object.fromEntries(line.split(',').map((v, i) => [headers[i], v])))
  const { transactions } = parseTransactions(name, rows, detectFormat(headers, rows))
  return { id: `f-${name}`, name, rawHeaders: headers, transactions }
}

const ids = (f: LoadedFile, at: number[]) => at.map((i) => f.transactions[i].id)
const dupes = (files: LoadedFile[]) => [...findDuplicates(files).duplicates.keys()].sort()
const visible = (files: LoadedFile[]) => {
  const { duplicates } = findDuplicates(files)
  return files.flatMap((f) => f.transactions).filter((tx) => !duplicates.has(tx.id)).length
}

describe('rowKey', () => {
  it('ignores spacing and case in the description, not the amount or direction', () => {
    const a = row('a.csv', '01-05 Corner  Cafe 4.50')
    expect(rowKey(a)).toBe(rowKey(row('b.csv', '01-05 CORNER CAFE 4.50')))
    expect(rowKey(a)).not.toBe(rowKey(row('b.csv', '01-05 CORNER CAFE 4.51')))
    expect(rowKey(a)).not.toBe(rowKey(row('b.csv', '01-05 CORNER CAFE -4.50')))
    expect(rowKey(row('a.csv', '01-05 CHECK #1234 90'))).not.toBe(rowKey(row('a.csv', '01-05 CHECK #1235 90')))
  })

  it("keys on an export's identity columns: posting date, balance, reference, card", () => {
    const chase = csv('card.csv', [
      'Transaction Date,Post Date,Description,Category,Type,Amount,Memo',
      '01/31/2024,01/31/2024,TRANSIT FARE,Travel,Sale,-2.90,',
      '01/31/2024,02/01/2024,TRANSIT FARE,Travel,Sale,-2.90,',
    ])
    expect(rowKey(chase.transactions[0])).not.toBe(rowKey(chase.transactions[1]))
    const union = csv('cu.csv', ['Date,Description,Debit,Credit,Balance', '2024-03-03,COFFEE,5.00,,95.00', '2024-03-03,COFFEE,5.00,,90.00'])
    expect(rowKey(union.transactions[0])).not.toBe(rowKey(union.transactions[1]))
    // The same row, re-saved by a spreadsheet program
    const saved = csv('cu.csv', ['Date,Description,Debit,Credit,Balance,Posted Date', '2024-03-03,COFFEE,5.00,, 1234.50 ,03/04/2024'])
    const resaved = csv('cu.csv', ['Date,Description,Debit,Credit,Balance,Posted Date', '2024-03-03,COFFEE,5.00,,$1234.5,3/4/2024'])
    expect(rowKey(saved.transactions[0])).toBe(rowKey(resaved.transactions[0]))
    const amex = csv('amex.csv', ['Date,Description,Card Member,Account #,Amount', '01/04/2024,GRUBHUB,A SMITH,-11001,34.20', '01/04/2024,GRUBHUB,B SMITH,-11002,34.20'])
    expect(rowKey(amex.transactions[0])).not.toBe(rowKey(amex.transactions[1]))
  })
})

describe('findDuplicates', () => {
  it('counts the overlap of two exports of one account once, keeping the earlier-loaded rows', () => {
    const janFeb = file('checking-1.csv', ['01-05 RENT 1500', '01-20 GROCER 80', '02-01 RENT 1500', '02-14 GROCER 95'])
    const febMar = file('checking-2.csv', ['02-01 RENT 1500', '02-14 GROCER 95', '03-01 RENT 1500'])
    const { accountOf, duplicates } = findDuplicates([janFeb, febMar])
    expect([...duplicates]).toEqual([[febMar.transactions[0].id, janFeb.transactions[2].id], [febMar.transactions[1].id, janFeb.transactions[3].id]])
    expect(accountOf.get(febMar.id)).toBe('checking-1.csv')
    expect(accountOf.get(janFeb.id)).toBe('checking-1.csv')
  })

  it('counts the same export dropped twice once', () => {
    const rows = ['01-05 RENT 1500', '01-20 GROCER 80', '01-22 PAYROLL -3000']
    const first = file('activity.csv', rows)
    const again = file('activity (2).csv', rows)
    expect(dupes([first, again])).toEqual(ids(again, [0, 1, 2]).sort())
  })

  it('keeps identical rows within one file, and counts a row one export has more of', () => {
    const a = file('a.csv', ['03-03 COFFEE 5', '03-03 COFFEE 5', '03-04 BAKERY 7', '03-05 LUNCH 12'])
    const b = file('b.csv', ['03-03 COFFEE 5', '03-03 COFFEE 5', '03-03 COFFEE 5', '03-04 BAKERY 7', '03-05 LUNCH 12'])
    expect(dupes([a, b])).toEqual(ids(b, [0, 1, 3, 4]).sort())
  })

  it('keeps two accounts apart when they share a header row and a few rows', () => {
    const card1 = file('card-1.csv', ['01-05 GROCER 80', '01-09 FUEL 40', '01-15 STREAMING 15.49', '01-18 CINEMA 24', '01-20 PHARMACY 22'])
    const card2 = file('card-2.csv', ['01-06 BOOKS 30', '01-15 STREAMING 15.49', '01-18 CINEMA 24', '01-25 HARDWARE 61', '01-27 BAKERY 9'])
    const { accountOf, duplicates } = findDuplicates([card1, card2])
    expect(duplicates.size).toBe(0)
    expect(accountOf.get(card2.id)).toBe('card-2.csv')
  })

  it("doesn't join a sparse card to a busy one by the few charges they share", () => {
    // Each card pays its own streaming plan on the same day
    const busy = file('card-a.csv', ['01-02 GROCER 80', '01-05 STREAMING 11.99', '01-09 FUEL 40', '01-14 PHARMACY 22', '01-20 BOOKS 30',
      '02-03 GROCER 85', '02-05 STREAMING 11.99', '02-11 FUEL 42', '02-19 CINEMA 24', '02-26 BAKERY 9',
      '03-01 GROCER 79', '03-05 STREAMING 11.99', '03-10 FUEL 39'])
    const sparse = file('card-b.csv', ['01-05 STREAMING 11.99', '02-05 STREAMING 11.99', '03-05 STREAMING 11.99'])
    expect(dupes([busy, sparse])).toEqual([])
  })

  it("doesn't take one matching row on a shared boundary day as proof", () => {
    // A split dinner check on the day two cards' statements touch
    const a = file('card-a.csv', ['01-10 GROCER 80', '01-20 FUEL 40', '01-31 DINNER 45'])
    const b = file('card-b.csv', ['01-31 DINNER 45', '02-04 BOOKS 30', '02-12 CINEMA 24'])
    expect(dupes([a, b])).toEqual([])
  })

  it('keeps a same-day purchase that posted in the next statement', () => {
    const header = 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo'
    const jan = csv('jan.csv', [header,
      '01/29/2024,01/30/2024,GROCER,Food,Sale,-80.00,', '01/31/2024,01/31/2024,TRANSIT FARE,Travel,Sale,-2.90,'])
    const feb = csv('feb.csv', [header,
      '01/31/2024,02/01/2024,TRANSIT FARE,Travel,Sale,-2.90,', '02/03/2024,02/04/2024,FUEL,Gas,Sale,-40.00,'])
    expect(visible([jan, feb])).toBe(4)
  })

  it('joins two downloads that share their overlap, and keeps a same-day twin posted apart', () => {
    const header = 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo'
    const shared = ['01/30/2024,02/01/2024,GROCER,Food,Sale,-80.00,', '01/30/2024,02/01/2024,FUEL,Gas,Sale,-40.00,',
      '01/31/2024,02/01/2024,PHARMACY,Health,Sale,-22.00,', '01/31/2024,02/01/2024,BAKERY,Food,Sale,-9.00,']
    const a = csv('a.csv', [header, '01/20/2024,01/21/2024,BOOKS,Shopping,Sale,-30.00,', ...shared, '01/31/2024,01/31/2024,TRANSIT FARE,Travel,Sale,-2.90,'])
    const b = csv('b.csv', [header, ...shared, '01/31/2024,02/02/2024,TRANSIT FARE,Travel,Sale,-2.90,', '02/05/2024,02/06/2024,CINEMA,Fun,Sale,-24.00,'])
    expect(dupes([a, b])).toEqual(ids(b, [0, 1, 2, 3]).sort())
    // Books, the four shared rows, both fares and the cinema
    expect(visible([a, b])).toBe(8)
  })

  it('never joins files with different header rows', () => {
    const rows = ['01-05 RENT 1500', '01-20 GROCER 80']
    const a = file('a.csv', rows)
    const b = file('b.csv', rows, ['Posted Date', 'Payee', 'Amount'])
    expect(findDuplicates([a, b]).duplicates.size).toBe(0)
  })

  it('keeps exports whose dates do not overlap as separate accounts', () => {
    const jan = file('jan.csv', ['01-05 RENT 1500', '01-20 GROCER 80'])
    const feb = file('feb.csv', ['02-01 RENT 1500', '02-14 GROCER 95'])
    const { accountOf, duplicates } = findDuplicates([jan, feb])
    expect(duplicates.size).toBe(0)
    expect(accountOf.get(feb.id)).toBe('feb.csv')
  })

  it('joins an account through a file that overlaps both of two others', () => {
    const jan = file('1.csv', ['01-05 RENT 1500', '01-30 GROCER 80', '01-31 FUEL 40'])
    const mar = file('3.csv', ['03-01 RENT 1500', '03-02 BAKERY 9', '03-14 GROCER 95'])
    const janToMar = file('2.csv', ['01-30 GROCER 80', '01-31 FUEL 40', '02-01 RENT 1500', '03-01 RENT 1500', '03-02 BAKERY 9'])
    const { accountOf } = findDuplicates([jan, mar, janToMar])
    expect(accountOf.get(mar.id)).toBe('1.csv')
    expect(accountOf.get(janToMar.id)).toBe('1.csv')
    expect(dupes([jan, mar, janToMar])).toEqual(ids(janToMar, [0, 1, 3, 4]).sort())
  })

  it('leaves a file with no rows on its own, beside one with rows', () => {
    const failed: LoadedFile = { id: 'f-x', name: 'x.csv', rawHeaders: HEADERS, transactions: [] }
    const a = file('a.csv', ['01-05 RENT 1500', '01-20 GROCER 80'])
    const { accountOf, duplicates } = findDuplicates([a, failed])
    expect(accountOf.get('f-x')).toBe('x.csv')
    expect(duplicates.size).toBe(0)
  })
})

describe('mirrorDuplicates', () => {
  it("gives a duplicate its twin's classification, the twin's own when it is held as a transfer", () => {
    const a = file('a.csv', ['01-05 GROCER 80', '01-10 ZELLE TO J DOE 50'])
    const b = file('b.csv', ['01-05 GROCER 80', '01-10 ZELLE TO J DOE 50'])
    a.transactions[0] = { ...a.transactions[0], category: 'Groceries', subcategory: 'Supermarket', source: 'bank' }
    a.transactions[1] = { ...a.transactions[1], category: 'Transfer', subcategory: '', beforeTransfer: { category: 'Other', subcategory: 'Gifts' } }
    b.transactions = b.transactions.map((tx, i) => ({ ...tx, duplicateOf: a.transactions[i].id }))
    const [, mirrored] = mirrorDuplicates([a, b])
    expect(mirrored.transactions.map(({ category, subcategory, source }) => [category, subcategory, source]))
      .toEqual([['Groceries', 'Supermarket', 'bank'], ['Other', 'Gifts', undefined]])
  })
})

describe('sameExport', () => {
  it('tells the same export from another with the same name', () => {
    const rows = ['01-05 RENT 1500', '01-20 GROCER 80']
    expect(sameExport(file('a.csv', rows), file('a.csv', rows))).toBe(true)
    expect(sameExport(file('a.csv', rows), file('a.csv', [...rows, '01-22 FUEL 40']))).toBe(false)
    expect(sameExport(file('a.csv', rows), file('a.csv', ['01-05 RENT 1500', '01-20 GROCER 81']))).toBe(false)
    expect(sameExport(file('a.csv', rows), file('a.csv', rows, ['Posted Date', 'Payee', 'Amount']))).toBe(false)
  })
})

describe('uniqueName', () => {
  it('numbers a taken name before its extension', () => {
    expect(uniqueName('Activity.csv', new Set())).toBe('Activity.csv')
    expect(uniqueName('Activity.csv', new Set(['Activity.csv']))).toBe('Activity (2).csv')
    expect(uniqueName('Activity.csv', new Set(['Activity.csv', 'Activity (2).csv']))).toBe('Activity (3).csv')
    expect(uniqueName('export', new Set(['export']))).toBe('export (2)')
  })
})

describe('findDuplicates — two cardholders on one account', () => {
  const CITI = ['Date', 'Description', 'Debit', 'Credit', 'Member Name']
  const loaded = (id: string, name: string, rows: string[][]): LoadedFile => {
    const records = rows.map((r) => Object.fromEntries(CITI.map((h, i) => [h, r[i] ?? ''])))
    return { id, name, rawHeaders: CITI, transactions: parseTransactions(name, records, detectFormat(CITI, records)).transactions }
  }
  const shared = [['01/10/2024', 'FUEL STOP', '20.00', '', 'JANE DOE'], ['01/12/2024', 'BOOK NOOK', '12.00', '', 'JANE DOE'], ['01/20/2024', 'CAFE LUNA', '5.00', '', 'JOHN DOE']]

  it("pairs each cardholder's row with their own identical row", () => {
    const a = loaded('a', 'citi-jan.csv', shared)
    const b = loaded('b', 'citi-jan-feb.csv', [...shared.slice(0, 2), ['01/20/2024', 'CAFE LUNA', '5.00', '', 'JANE DOE'], ['01/20/2024', 'CAFE LUNA', '5.00', '', 'JOHN DOE']])
    const { duplicates } = findDuplicates([a, b])
    const kept = [...a.transactions, ...b.transactions].filter((tx) => !duplicates.has(tx.id) && tx.description === 'CAFE LUNA')
    expect(kept.map((tx) => tx.holder).sort()).toEqual(['JANE DOE', 'JOHN DOE'])
  })

  it('still joins exports whose cards read differently, as blank while pending', () => {
    const a = loaded('a', 'citi-1.csv', shared.map((r) => [...r.slice(0, 4), '']))
    const b = loaded('b', 'citi-2.csv', [...shared, ['01/25/2024', 'DELI', '9.00', '', 'JANE DOE']])
    const { accountOf, duplicates } = findDuplicates([a, b])
    expect(accountOf.get('b')).toBe('citi-1.csv')
    expect(duplicates.size).toBe(3)
  })
})
