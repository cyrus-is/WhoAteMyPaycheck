import { beforeAll, describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { detectFormat, parseTransactions } from './parser'
import { decodeCsv, parseCsvText } from './readCsv'
import { classifyOffline } from './classifyOffline'
import { loadMerchantDict } from './merchantDict'
import type { LoadedFile } from './types'
import { cardGapNote, missingMonths, monthsLabel, unloadedCards } from './fileCoverage'

/** A file as the app reads it: the real parser over CSV text */
function file(name: string, lines: string[]): LoadedFile {
  const { headers, rows } = parseCsvText(lines.join('\n'))
  const { transactions, skippedRows } = parseTransactions(name, rows, detectFormat(headers, rows))
  return { id: `id:${name}`, name, rawHeaders: headers, transactions, skippedRows }
}

function sample(name: string): LoadedFile {
  const { headers, rows } = parseCsvText(decodeCsv(new Uint8Array(readFileSync(resolve(__dirname, '../../sample-data', name)))))
  const { transactions, skippedRows } = parseTransactions(name, rows, detectFormat(headers, rows))
  return { id: `id:${name}`, name, rawHeaders: headers, transactions, skippedRows }
}

const day = (month: number, date: number) => `${String(month).padStart(2, '0')}/${String(date).padStart(2, '0')}/2024`
/** `perMonth` purchases a month, three days apart from `from`, in each month given */
const purchases = (what: string, months: number[], perMonth = 5, from = 1) =>
  months.flatMap((month) => Array.from({ length: perMonth }, (_, i) => `${day(month, from + i * 3)},${what},${20 + i}.00,`))

const CHECKING = 'Date,Description,Debit,Credit'
const checking = (rows: string[]) => file('checking.csv', [CHECKING, ...rows])
const card = (rows: string[], name = 'card.csv', header = 'Date,Description,Debit,Credit') => file(name, [header, ...rows])

beforeAll(async () => {
  await loadMerchantDict()
})

describe('missingMonths', () => {
  it('finds a month with no rows inside an account, named on its file', () => {
    expect(missingMonths(classifyOffline([checking(purchases('CORNER GROCER', [1, 2, 4, 5]))]))).toEqual({ 'id:checking.csv': ['2024-03'] })
    expect(missingMonths(classifyOffline([checking(purchases('CORNER GROCER', [1, 2, 3, 4, 5]))]))).toEqual({})
  })

  it("expects the loaded period's months at either end only when it covers 15 days of them", () => {
    const cardFrom = (from: number, months: number[]) => card(purchases('BOOK NOOK', months, 5, from))
    // The checking account covers January whole: the card starting Feb 3 is missing it
    let files = classifyOffline([checking(purchases('CORNER GROCER', [1, 2, 3])), cardFrom(3, [2, 3])])
    expect(missingMonths(files)).toEqual({ 'id:card.csv': ['2024-01'] })
    // From January 20, the period covers 12 of its days: not expected of the card
    files = classifyOffline([checking(purchases('CORNER GROCER', [1, 2, 3], 3, 20).concat(purchases('CORNER GROCER', [2, 3]))), cardFrom(3, [2, 3])])
    expect(missingMonths(files)).toEqual({})
    // At the other end: May to the 13th isn't expected of a card ending in April, to the 16th is
    const toMay = (last: number) => checking([...purchases('CORNER GROCER', [3, 4]), `${day(5, 1)},CORNER GROCER,9.00,`, `${day(5, last)},CORNER GROCER,9.00,`])
    expect(missingMonths(classifyOffline([toMay(13), cardFrom(1, [3, 4])]))).toEqual({})
    expect(missingMonths(classifyOffline([toMay(16), cardFrom(1, [3, 4])]))).toEqual({ 'id:card.csv': ['2024-05'] })
    // A card from June in a year-long period misses every month before it
    files = classifyOffline([checking(purchases('CORNER GROCER', [1, 2, 3, 4, 5, 6, 7])), cardFrom(1, [6, 7])])
    expect(missingMonths(files)).toEqual({ 'id:card.csv': ['2024-01', '2024-02', '2024-03', '2024-04', '2024-05'] })
  })

  it("doesn't nag about a quiet account, averaging under 4 rows a month", () => {
    const files = classifyOffline([checking(purchases('CORNER GROCER', [1, 2, 3, 4, 5])), card(purchases('BOOK NOOK', [1, 3, 4, 5], 4))])
    expect(missingMonths(files)).toEqual({})
  })

  it('checks an account across its exports, on the one it is named after', () => {
    const first = checking(purchases('CORNER GROCER', [1, 2]))
    const later = file('checking-later.csv', [CHECKING, ...purchases('CORNER GROCER', [2, 4, 5])])
    const files = classifyOffline([first, later])
    expect(files[1].transactions[0].account).toBe('checking.csv')
    expect(missingMonths(files)).toEqual({ 'id:checking.csv': ['2024-03'] })
  })
})

describe('monthsLabel', () => {
  it('names one or two months, and counts more in runs, with the year unless the menu names it', () => {
    expect(monthsLabel(['2026-01'], '2026')).toBe('January is missing from this file.')
    expect(monthsLabel(['2026-01', '2026-02'], '2026')).toBe('January and February are missing from this file.')
    expect(monthsLabel(['2026-01', '2026-02', '2026-03'], '2026')).toBe('3 months are missing (Jan to Mar).')
    expect(monthsLabel(['2026-01', '2026-03', '2026-04', '2026-07'], '2026')).toBe('4 months are missing (Jan, Mar to Apr and Jul).')
    expect(monthsLabel(['2025-12'])).toBe('December 2025 is missing from this file.')
    expect(monthsLabel(['2025-12', '2026-01', '2026-02'])).toBe('3 months are missing (Dec 2025 to Feb 2026).')
  })
})

describe('unloadedCards', () => {
  const year = (rows: string[]) => [...purchases('CORNER GROCER', [1, 2, 3, 4, 5]), ...rows]

  it('finds card payments no loaded card paired, by the last four, else the issuer, else together', () => {
    const files = classifyOffline([checking(year([
      `${day(2, 10)},AMEX EPAYMENT ACH PMT,500.00,`,
      `${day(3, 10)},AMEX EPAYMENT ACH PMT,710.00,`,
      `${day(3, 12)},Payment to Chase card ending in 4417,1200.00,`,
      `${day(4, 12)},CREDIT CARD PAYMENT,90.00,`,
    ]))])
    const gaps = unloadedCards(files, {})
    expect(gaps).toEqual([
      { fileId: 'id:checking.csv', issuer: 'American Express', count: 2, amount: 1210 },
      { fileId: 'id:checking.csv', lastFour: '4417', count: 1, amount: 1200 },
      { fileId: 'id:checking.csv', count: 1, amount: 90 },
    ])
    expect(cardGapNote(gaps[0], 'checking.csv')).toBe(
      "checking.csv paid $1,210 in 2 payments to an American Express card that isn't here. Add its file to see what was bought with it.",
    )
    expect(cardGapNote(gaps[1], 'checking.csv')).toBe(
      "checking.csv paid $1,200 to a card ending in 4417 that isn't here. Add its file to see what was bought with it.",
    )
    expect(cardGapNote(gaps[2], 'checking.csv')).toMatch(/^checking\.csv paid \$90 to a credit card that isn't here\./)
    expect(cardGapNote({ ...gaps[0], issuer: 'U.S. Bank' }, 'checking.csv')).toMatch(/to a U\.S\. Bank card/)
  })

  it("doesn't count a payment the card's file pairs, nor one the user recategorized", () => {
    const payment = `${day(2, 10)},AMEX EPAYMENT ACH PMT,500.00,`
    const amex = card([...purchases('BOOK NOOK', [1, 2, 3, 4, 5]), `${day(2, 11)},AUTOPAY PAYMENT - THANK YOU,,500.00`], 'amex.csv')
    const paired = classifyOffline([checking(year([payment])), amex])
    expect(paired[0].transactions.find((tx) => tx.description.startsWith('AMEX'))?.category).toBe('Transfer')
    expect(unloadedCards(paired, {})).toEqual([])

    const alone = classifyOffline([checking(year([payment]))])
    const row = alone[0].transactions.find((tx) => tx.description.startsWith('AMEX'))!
    expect(unloadedCards(alone, {})).toHaveLength(1)
    expect(unloadedCards(alone, { [row.id]: 'Shopping' })).toEqual([])
  })

  it("doesn't count a card a loaded file's card column shows", () => {
    const payment = `${day(3, 12)},Payment to Chase card ending in 4417,1200.00,`
    const withCard = card(purchases('BOOK NOOK,XXXX4417', [1, 2, 3, 4, 5]), 'chase-card.csv', 'Date,Description,Card No.,Debit,Credit')
    expect(withCard.transactions[0].holder).toBe('Card ending 4417')
    expect(unloadedCards(classifyOffline([checking(year([payment])), withCard]), {})).toEqual([])
    const other = card(purchases('BOOK NOOK,XXXX9999', [1, 2, 3, 4, 5]), 'chase-card.csv', 'Date,Description,Card No.,Debit,Credit')
    expect(unloadedCards(classifyOffline([checking(year([payment])), other]), {})).toHaveLength(1)
  })

  it("doesn't count a payment on a day a loaded card statement with payment lines covers, which may be that card's", () => {
    // The card's own line for the March 30 payment is after its file's last day
    const statement = card([...purchases('BOOK NOOK', [1, 2, 3]), `${day(3, 31)},BOOK NOOK,5.00,`, `${day(2, 11)},PAYMENT THANK YOU,,300.00`])
    const files = classifyOffline([
      checking(year([`${day(3, 30)},AMEX EPAYMENT ACH PMT,640.00,`, `${day(4, 15)},AMEX EPAYMENT ACH PMT,410.00,`])),
      statement,
    ])
    expect(unloadedCards(files, {})).toEqual([{ fileId: 'id:checking.csv', issuer: 'American Express', count: 1, amount: 410 }])
  })

  it('still counts a payment on such a day whose last four or issuer shows it is another card', () => {
    const payments = [
      `${day(2, 20)},Payment to Chase card ending in 4417,1200.00,`,
      `${day(3, 20)},AMEX EPAYMENT ACH PMT,640.00,`,
      `${day(3, 22)},CREDIT CARD PAYMENT,90.00,`,
    ]
    // The review's case: a Bank of America card's statement, with its payment lines, over those days
    const bofa = card([...purchases('BOOK NOOK', [1, 2, 3, 4, 5]), `${day(2, 11)},PAYMENT - THANK YOU,,300.00`], 'bofa-credit-card.csv')
    expect(unloadedCards(classifyOffline([checking(year(payments)), bofa]), {})).toEqual([
      { fileId: 'id:checking.csv', lastFour: '4417', count: 1, amount: 1200 },
      { fileId: 'id:checking.csv', issuer: 'American Express', count: 1, amount: 640 },
    ])

    // A card whose number shows: a payment to another card ending is counted, one to it isn't
    const numbered = card([...purchases('BOOK NOOK,XXXX9999', [1, 2, 3, 4, 5]), `${day(2, 11)},PAYMENT THANK YOU,XXXX9999,,300.00`],
      'card.csv', 'Date,Description,Card No.,Debit,Credit')
    expect(unloadedCards(classifyOffline([checking(year(payments)), numbered]), {})).toEqual([
      { fileId: 'id:checking.csv', lastFour: '4417', count: 1, amount: 1200 },
    ])

    // Named for its issuer, the statement takes that issuer's payment
    const amex = card([...purchases('BOOK NOOK', [1, 2, 3, 4]), `${day(2, 11)},PAYMENT THANK YOU,,300.00`], 'amex_2024.csv')
    expect(unloadedCards(classifyOffline([checking(year(payments)), amex]), {})).toEqual([
      { fileId: 'id:checking.csv', lastFour: '4417', count: 1, amount: 1200 },
    ])
  })
})

describe('the sample data', () => {
  it('finds nothing missing in chase-checking.csv, alone or with bofa-credit-card.csv, and no card it pays unloaded', () => {
    const alone = classifyOffline([sample('chase-checking.csv')])
    expect(missingMonths(alone)).toEqual({})
    expect(unloadedCards(alone, {})).toEqual([])
    const both = classifyOffline([sample('chase-checking.csv'), sample('bofa-credit-card.csv')])
    expect(missingMonths(both)).toEqual({})
    expect(unloadedCards(both, {})).toEqual([])
  })

  it("finds nothing in the five files together, and a month taken out of one", () => {
    const names = ['chase-checking.csv', 'bofa-credit-card.csv', 'credit-union-checking.csv', 'amex-gold.csv', 'monzo-uk.csv']
    const all = classifyOffline(names.map(sample))
    expect(missingMonths(all)).toEqual({})
    expect(unloadedCards(all, {})).toEqual([])
    const chase = sample('chase-checking.csv')
    const noMarch = { ...chase, transactions: chase.transactions.filter((tx) => tx.date.getMonth() !== 2) }
    expect(missingMonths(classifyOffline([noMarch, sample('bofa-credit-card.csv')]))).toEqual({ 'id:chase-checking.csv': ['2024-03'] })
  })
})
