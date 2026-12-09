/**
 * Export layouts beyond the five sample files, each through the real read path: bytes → text →
 * header row → column mapping → transactions. The fixtures in sample-data/formats/ are synthetic
 * rows in layouts modeled on published bank exports.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { decodeCsv, parseCsvText } from './readCsv'
import { detectFormat, parseTransactions } from './parser'
import type { ColumnMapping } from './parser'

function load(name: string) {
  const bytes = new Uint8Array(readFileSync(resolve(__dirname, '../../sample-data/formats', name)))
  const { headers, rows } = parseCsvText(decodeCsv(bytes))
  const mapping = detectFormat(headers, rows)
  const { transactions, skippedRows } = parseTransactions(name, rows, mapping)
  const rowsAs = transactions.map((t) => `${t.description} ${t.type === 'credit' ? '+' : '-'}${t.amount}`)
  return { headers, mapping, transactions, skippedRows, rowsAs }
}

interface Case {
  file: string
  mapping: Partial<ColumnMapping>
  /** Each row as "description ±amount", + for money in */
  rows: string[]
}

const cases: Case[] = [
  {
    file: 'checking-details-first.csv',
    mapping: { date: 'Posting Date', description: 'Description', amount: 'Amount', positiveIsCredit: true },
    rows: [
      'CORNER GROCER #12 ANYTOWN -82.15', 'ACME CORP PAYROLL PPD ID: 0000000000 +2500', 'CITY POWER UTILITY WEB PMT -120.4',
      'CHECK 1043 -300', 'STREAMFLIX.COM -15.49', 'REMOTE ONLINE DEPOSIT 1 +150', 'FUEL STOP 4411 -41.2',
      'ACME CORP PAYROLL PPD ID: 0000000000 +2500',
    ],
  },
  {
    file: 'checking-summary-block.csv',
    mapping: { date: 'Date', description: 'Description', amount: 'Amount', positiveIsCredit: true, identity: ['Running Bal.'] },
    rows: [
      'ACME CORP DES:PAYROLL ID:0000 INDN:SAMPLE USER CO ID:0000 PPD +2500', 'CORNER GROCER 01/03 PURCHASE ANYTOWN -82.15',
      'CITY POWER UTILITY DES:WEB PMT -120.4', 'FUEL STOP 4411 01/10 PURCHASE -41.2', 'MOBILE DEPOSIT +150',
      'STREAMFLIX.COM 01/21 PURCHASE -15.49', 'HARDWARE BARN 01/24 PURCHASE -304.51',
    ],
  },
  {
    file: 'credit-union-preamble.csv',
    mapping: { date: 'Date', description: 'Description', amount: 'Amount', type: 'Type' },
    rows: [
      'CORNER GROCER ANYTOWN -82.15', 'ACME CORP PAYROLL +2500', 'FUEL STOP 4411 -41.2', 'CITY POWER UTILITY -120.4',
      'DIVIDEND EARNED +1.25', 'STREAMFLIX.COM -15.49',
    ],
  },
  {
    file: 'brokerage-cash.csv',
    mapping: { date: 'Activity Date', description: 'Description', amount: 'Amount', positiveIsCredit: true },
    rows: [
      'ACH Deposit +500', 'Sample Index Fund -200', 'Debit Card Purchase CORNER GROCER -45.1',
      'Cash Div: Sample Index Fund +1.12', 'Sample Index Fund -101',
    ],
  },
  {
    file: 'card-trans-dot-date.csv',
    mapping: { date: 'Trans. Date', description: 'Description', amount: 'Amount', positiveIsCredit: false, category: 'Category' },
    rows: [
      'CORNER GROCER ANYTOWN -82.15', 'STREAMFLIX.COM -15.49', 'FUEL STOP 4411 -41.2', 'INTERNET PAYMENT - THANK YOU +138.84',
      'CORNER CAFE -6.75',
    ],
  },
  {
    file: 'card-merchant-column.csv',
    mapping: { date: 'Transaction Date', description: 'Merchant', amount: 'Amount (USD)', positiveIsCredit: false },
    rows: [
      'Corner Grocer -82.15', 'Streamflix -15.49', 'Ach Deposit Internet Transfer +500', 'Corner Grocer +12', 'Fuel Stop -41.2',
    ],
  },
  {
    file: 'uk-counter-party.csv',
    mapping: { date: 'Date', description: 'Counter Party', amount: 'Amount (GBP)', dateOrder: 'dmy', positiveIsCredit: true, category: 'Spending Category' },
    rows: ['Corner Grocer -23.4', 'City Power -64', 'Fuel Stop -41.2', 'Acme Ltd +2100', 'Streamflix -9.99'],
  },
  {
    file: 'statuses.csv',
    mapping: { date: 'Started Date', description: 'Description', amount: 'Amount', status: 'State', positiveIsCredit: true },
    rows: [
      'Corner Grocer -23.4', 'Top-Up by *0000 +500', 'Corner Cafe -6.75', 'Hardware Barn -30', 'Book Nook -12', 'Corner Grocer -18.1',
    ],
  },
  {
    file: 'headerless-checking.csv',
    mapping: { date: 'Date', description: 'Description', amount: 'Amount', positiveIsCredit: true },
    rows: ['CORNER GROCER ANYTOWN -82.15', 'ACME CORP PAYROLL +2500', 'FUEL STOP 4411 -41.2', 'CITY POWER UTILITY -120.4', 'STREAMFLIX.COM -15.49'],
  },
  {
    file: 'light-card.csv',
    mapping: { positiveIsCredit: true },
    rows: [
      'STREAMFLIX.COM -15.49', 'PAYMENT - THANK YOU +15.49', 'STREAMFLIX.COM -15.49', 'PAYMENT - THANK YOU +15.49',
      'STREAMFLIX.COM -15.49', 'PAYMENT - THANK YOU +15.49',
    ],
  },
  {
    file: 'cr-dr-suffix.csv',
    mapping: { description: 'Narrative', dateOrder: 'dmy', identity: ['Balance'] },
    rows: ['CORNER GROCER SYDNEY -23.4', 'ACME PTY LTD SALARY +2100', 'FUEL STOP 4411 -41.2', 'STREAMFLIX.COM -9.99'],
  },
  {
    file: 'windows-1252.csv',
    mapping: { positiveIsCredit: false },
    rows: ['CAFÉ DU COIN -4.5', 'CRÈME BAKERY -7.25', 'PAYMENT RECEIVED +11.75'],
  },
  {
    file: 'utf8-bom.csv',
    mapping: { date: 'Date', description: 'Description', amount: 'Amount' },
    rows: ['CORNER CAFÉ -4.5', 'BOOK NOOK -12'],
  },
]

describe('export layouts', () => {
  for (const { file, mapping, rows } of cases) {
    it(file, () => {
      const result = load(file)
      expect(result.mapping).toMatchObject(mapping)
      expect(result.rowsAs).toEqual(rows)
      expect(result.skippedRows).toBe(0)
    })
  }

  it('reads dates in their own day, past a summary block, and the first data row', () => {
    const { transactions } = load('checking-summary-block.csv')
    expect(transactions[0].date).toEqual(new Date(2024, 0, 2))
    const dmy = load('uk-counter-party.csv').transactions
    expect(dmy[3].date).toEqual(new Date(2024, 0, 15))
    expect(load('statuses.csv').transactions[0].date).toEqual(new Date(2024, 0, 3))
  })
})
