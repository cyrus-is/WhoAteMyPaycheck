import { describe, it, expect } from 'vitest'
import { findDuplicates, rowKey, uniqueName } from './dedupe'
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

const ids = (f: LoadedFile, specs: number[]) => specs.map((i) => f.transactions[i].id)

describe('rowKey', () => {
  it('ignores spacing and case in the description, not the amount or direction', () => {
    const a = row('a.csv', '01-05 Corner  Cafe 4.50')
    expect(rowKey(a)).toBe(rowKey(row('b.csv', '01-05 CORNER CAFE 4.50')))
    expect(rowKey(a)).not.toBe(rowKey(row('b.csv', '01-05 CORNER CAFE 4.51')))
    expect(rowKey(a)).not.toBe(rowKey(row('b.csv', '01-05 CORNER CAFE -4.50')))
    expect(rowKey(row('a.csv', '01-05 CHECK #1234 90'))).not.toBe(rowKey(row('a.csv', '01-05 CHECK #1235 90')))
  })
})

describe('findDuplicates', () => {
  it('counts the overlap of two exports of one account once, keeping the earlier-loaded rows', () => {
    const janFeb = file('checking-1.csv', ['01-05 RENT 1500', '01-20 GROCER 80', '02-01 RENT 1500', '02-14 GROCER 95'])
    const febMar = file('checking-2.csv', ['02-01 RENT 1500', '02-14 GROCER 95', '03-01 RENT 1500'])
    const { accountOf, duplicates } = findDuplicates([janFeb, febMar])
    expect([...duplicates]).toEqual(ids(febMar, [0, 1]))
    expect(accountOf.get(febMar.id)).toBe('checking-1.csv')
    expect(accountOf.get(janFeb.id)).toBe('checking-1.csv')
  })

  it('counts the same export dropped twice once', () => {
    const rows = ['01-05 RENT 1500', '01-20 GROCER 80', '01-22 PAYROLL -3000']
    const first = file('activity.csv', rows)
    const again = file('activity (2).csv', rows)
    expect([...findDuplicates([first, again]).duplicates]).toEqual(ids(again, [0, 1, 2]))
  })

  it('keeps identical rows within one file, and counts a row one export has more of', () => {
    const a = file('a.csv', ['03-03 COFFEE 5', '03-03 COFFEE 5', '03-04 BAKERY 7'])
    const b = file('b.csv', ['03-03 COFFEE 5', '03-03 COFFEE 5', '03-03 COFFEE 5', '03-04 BAKERY 7'])
    const { duplicates } = findDuplicates([a, b])
    expect(ids(a, [0, 1, 2]).some((id) => duplicates.has(id))).toBe(false)
    expect([...duplicates]).toEqual(ids(b, [0, 1, 3]))
  })

  it('keeps two accounts apart when they share a header row but not their rows', () => {
    const card1 = file('card-1.csv', ['01-05 GROCER 80', '01-09 FUEL 40', '01-15 STREAMING 15.49', '01-20 PHARMACY 22'])
    const card2 = file('card-2.csv', ['01-06 BOOKS 30', '01-15 STREAMING 15.49', '01-18 CINEMA 24', '01-25 HARDWARE 61'])
    const { accountOf, duplicates } = findDuplicates([card1, card2])
    expect(duplicates.size).toBe(0)
    expect(accountOf.get(card2.id)).toBe('card-2.csv')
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
    const jan = file('1.csv', ['01-05 RENT 1500', '01-31 GROCER 80'])
    const mar = file('3.csv', ['03-01 RENT 1500', '03-14 GROCER 95'])
    const janToMar = file('2.csv', ['01-31 GROCER 80', '02-01 RENT 1500', '03-01 RENT 1500'])
    const { accountOf, duplicates } = findDuplicates([jan, mar, janToMar])
    expect(accountOf.get(mar.id)).toBe('1.csv')
    expect(accountOf.get(janToMar.id)).toBe('1.csv')
    expect([...duplicates].sort()).toEqual([...ids(janToMar, [0, 2])].sort())
  })

  it('leaves a file with no rows on its own', () => {
    const failed: LoadedFile = { id: 'f-x', name: 'x.csv', rawHeaders: HEADERS, transactions: [] }
    expect(findDuplicates([failed]).accountOf.get('f-x')).toBe('x.csv')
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
