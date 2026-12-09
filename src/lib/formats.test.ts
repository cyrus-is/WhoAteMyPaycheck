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
import { classifyOffline } from './classifyOffline'
import { findDuplicates } from './dedupe'
import type { LoadedFile } from './types'

function load(name: string) {
  const bytes = new Uint8Array(readFileSync(resolve(__dirname, '../../sample-data/formats', name)))
  const { headers, rows } = parseCsvText(decodeCsv(bytes))
  const mapping = detectFormat(headers, rows)
  const { transactions, skippedRows } = parseTransactions(name, rows, mapping)
  const rowsAs = transactions.map((t) => `${t.description} ${t.type === 'credit' ? '+' : '-'}${t.amount}`)
  return { headers, mapping, transactions, skippedRows, rowsAs }
}

function asFile(name: string): LoadedFile {
  const { headers, transactions } = load(name)
  return { id: `f-${name}`, name, rawHeaders: headers, transactions }
}

/** CSV text through the same path as a dropped file's bytes. */
function read(name: string, text: string) {
  const { headers, rows } = parseCsvText(text)
  const mapping = detectFormat(headers, rows)
  const { transactions, skippedRows } = parseTransactions(name, rows, mapping)
  const rowsAs = transactions.map((t) => `${t.description} ${t.type === 'credit' ? '+' : '-'}${t.amount}`)
  const file: LoadedFile = { id: `f-${name}`, name, rawHeaders: headers, transactions }
  return { mapping, transactions, skippedRows, rowsAs, file }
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
    file: 'credit-debit-indicator.csv',
    mapping: { date: 'Transaction Date', description: 'Description', amount: 'Amount', type: 'Credit Debit Indicator' },
    rows: ['CORNER GROCER ANYTOWN -82.15', 'ACME CORP PAYROLL +2500', 'FUEL STOP 4411 -41.2', 'CITY POWER UTILITY -120.4', 'CORNER GROCER RETURN +12'],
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
    mapping: { date: 'Transaction Date', description: 'Description', amount: 'Amount (USD)', positiveIsCredit: false },
    rows: [
      'CORNER GROCER 123 MAIN ST ANYTOWN -82.15', 'STREAMFLIX.COM -15.49',
      'ACH DEPOSIT INTERNET TRANSFER FROM ACCOUNT ENDING IN 0000 +500', 'CORNER GROCER 123 MAIN ST ANYTOWN +12',
      'FUEL STOP 4411 -41.2',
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

  it("keeps a card's transfer wording, and holds a brokerage's trades as transfers", () => {
    const card = classifyOffline([asFile('card-merchant-column.csv')]).flatMap((f) => f.transactions)
    expect(card.find((t) => t.amount === 500)?.category).toBe('Transfer')
    const brokerage = classifyOffline([asFile('brokerage-cash.csv')]).flatMap((f) => f.transactions)
    expect(brokerage.filter((t) => t.trade).map((t) => [t.amount, t.category])).toEqual([[200, 'Transfer'], [101, 'Transfer']])
    expect(brokerage.find((t) => t.description.startsWith('Cash Div'))?.category).not.toBe('Transfer')
  })

  it('reads dates in their own day, past a summary block, and the first data row', () => {
    const { transactions } = load('checking-summary-block.csv')
    expect(transactions[0].date).toEqual(new Date(2024, 0, 2))
    const dmy = load('uk-counter-party.csv').transactions
    expect(dmy[3].date).toEqual(new Date(2024, 0, 15))
    expect(load('statuses.csv').transactions[0].date).toEqual(new Date(2024, 0, 3))
  })
})

describe('layouts the first version misread (review findings)', () => {
  it("reads every row when a merchant column is mostly blank, and a row with an amount but no description is reported", () => {
    const wise = read('wise.csv', [
      'ID,Date,Amount,Currency,Description,Running Balance,Payee Name,Merchant',
      'T-1,02-01-2024,2500.00,GBP,Received money from ACME LTD,3500.00,,',
      'C-1,03-01-2024,-23.40,GBP,Card transaction issued by Corner Grocer,3476.60,,Corner Grocer',
      'T-2,08-01-2024,-1200.00,GBP,Sent money to a landlord,2276.60,A Landlord,',
      'C-2,14-01-2024,-41.20,GBP,,2235.40,,',
    ].join('\n'))
    expect(wise.mapping.description).toBe('Description')
    expect(wise.rowsAs.slice(0, 3)).toEqual(['Received money from ACME LTD +2500', 'Card transaction issued by Corner Grocer -23.4', 'Sent money to a landlord -1200'])
    // The last row has no description in any column: counted, not dropped unseen
    expect(wise.skippedRows).toBe(1)
    expect(wise.rowsAs).toHaveLength(3)

    const sparse = read('sparse.csv', ['Date,Name,Description,Amount', '01/02/2024,,CORNER GROCER,-82.15', '01/03/2024,Streamflix,STREAMFLIX.COM,-15.49', '01/04/2024,,,-9.00'].join('\n'))
    expect(sparse.rowsAs).toEqual(['CORNER GROCER -82.15', 'Streamflix -15.49'])
    expect(sparse.skippedRows).toBe(1)
  })

  it("prefers a name to a counterparty's account number", () => {
    const bunq = read('bunq.csv', ['Date,Interest Date,Amount,Account,Counterparty,Name,Description', '2024-01-02,2024-01-02,-23.40,NL00BANK0000000000,NL11BANK1111111111,Corner Grocer,Card payment'].join('\n'))
    expect(bunq.mapping.description).toBe('Name')
  })

  it('reads a card that marks only its credits CR, or only its debits DR, and unspaced markers', () => {
    const crOnly = read('cr.csv', ['Date,Description,Amount', '02/01/2024,CORNER GROCER,82.15', '05/01/2024,STREAMFLIX.COM,15.49', '14/01/2024,PAYMENT RECEIVED - THANK YOU,500.00 CR', '20/01/2024,CORNER CAFE,6.75'].join('\n'))
    expect(crOnly.rowsAs).toEqual(['CORNER GROCER -82.15', 'STREAMFLIX.COM -15.49', 'PAYMENT RECEIVED - THANK YOU +500', 'CORNER CAFE -6.75'])
    const drOnly = read('dr.csv', ['Date,Description,Amount', '02/01/2024,CORNER GROCER,82.15DR', '15/01/2024,ACME SALARY,2100.00', '20/01/2024,CORNER CAFE,6.75DR'].join('\n'))
    expect(drOnly.rowsAs).toEqual(['CORNER GROCER -82.15', 'ACME SALARY +2100', 'CORNER CAFE -6.75'])
  })

  it('reads amounts with any currency code or a trailing mark, and reports a debit or credit cell it cannot read', () => {
    const single = read('chf.csv', ['Date,Description,Amount', '01/02/2024,CORNER GROCER,-82.15 CHF', '01/03/2024,ACME SALARY,NZD 2100.00', '01/04/2024,FUEL STOP,-41.20*'].join('\n'))
    expect(single.transactions.map((t) => t.amount)).toEqual([82.15, 2100, 41.2])
    const split = read('split.csv', ['Date,Description,Debit,Credit', '01/02/2024,CORNER GROCER,23.40 CHF,', '01/03/2024,BAD ROW,n/a,'].join('\n'))
    expect(split.rowsAs).toEqual(['CORNER GROCER -23.4'])
    expect(split.skippedRows).toBe(1)
  })

  it("doesn't let one misread kind overturn a file's clear majority of signs", () => {
    // The only kind with a direction word is a money-out row's: misread as credit, and a card payment
    for (const withBalance of [false, true]) {
      const lines = [`Date,Description,Amount,Type${withBalance ? ',Balance' : ''}`]
      let balance = 1000
      const row = (date: string, text: string, amount: number, type: string) => {
        balance = Math.round((balance + amount) * 100) / 100
        lines.push(`${date},${text},${amount.toFixed(2)},${type}${withBalance ? `,${balance.toFixed(2)}` : ''}`)
      }
      row('01/02/2024', 'ACME PAYROLL', 2500, 'DEP')
      for (let d = 3; d < 9; d++) row(`01/0${d}/2024`, `SHOP ${d}`, -d, 'POS')
      row('01/10/2024', 'MOBILE CHECK', -300, 'DEPOSIT REVERSAL')
      row('01/12/2024', 'CARD BILL PAY', -300, 'Credit Card Payment')
      row('01/15/2024', 'SIDE JOB', 300, 'MISC')
      expect(read('chk.csv', lines.join('\n')).mapping.positiveIsCredit).toBe(true)
    }
    // A savings export of deposits, one typed as a credit: money in, as the parser always read it
    const savings = ['Date,Description,Amount,Type', '01/02/2024,TRANSFER FROM CHECKING,200.00,ACH CREDIT']
    for (let d = 3; d < 8; d++) savings.push(`01/0${d}/2024,TRANSFER ${d},${d}0.19,TRANSFER`)
    expect(read('sav.csv', savings.join('\n')).mapping.positiveIsCredit).toBe(true)
  })

  it("reads a short checking file's sign from its running balance, oldest or newest first", () => {
    const oldest = ['Date,Description,Amount,Balance', '01/02/2024,MOBILE DEPOSIT,100.00,1100.00', '01/03/2024,CORNER GROCER,-20.00,1080.00', '01/04/2024,FUEL STOP,-30.00,1050.00']
    expect(read('a.csv', oldest.join('\n')).rowsAs).toEqual(['MOBILE DEPOSIT +100', 'CORNER GROCER -20', 'FUEL STOP -30'])
    const newest = ['Date,Description,Amount,Balance', '01/04/2024,FUEL STOP,-30.00,1050.00', '01/03/2024,CORNER GROCER,-20.00,1080.00', '01/02/2024,MOBILE DEPOSIT,100.00,1100.00']
    expect(read('b.csv', newest.join('\n')).mapping.positiveIsCredit).toBe(true)
  })

  it("lets correct votes decide a file of mostly one sign, and doesn't read a card payment's \"credit card\" as a credit", () => {
    const deposits = read('dep.csv', ['Date,Description,Amount,Type', '01/02/2024,ACME PAYROLL,1200.00,ACH CREDIT', '01/09/2024,SIDE JOB,1500.12,ACH CREDIT',
      '01/12/2024,MOBILE DEPOSIT,300.00,MISC', '01/20/2024,RENT,-2000.00,CHECK'].join('\n'))
    expect(deposits.mapping.positiveIsCredit).toBe(true)
    const short = read('s.csv', ['Date,Description,Amount,Type', '01/02/2024,ACME PAYROLL,2500.00,ACH_CREDIT', '01/05/2024,CARD BILL PAY,-300.00,Credit Card Payment'].join('\n'))
    expect(short.mapping.positiveIsCredit).toBe(true)
  })

  it('takes row directions only from a type column with a debit word', () => {
    const allCredit = read('t1.csv', ['Date,Description,Amount,Type', '01/02/2024,CORNER GROCER,82.15,Credit', '01/05/2024,STREAMFLIX.COM,15.49,Credit'].join('\n'))
    expect(allCredit.mapping.type).toBeUndefined()
    const accountKind = read('t2.csv', ['Date,Description,Amount,Account Type', '01/02/2024,CORNER GROCER,82.15,Debit', '01/05/2024,STREAMFLIX.COM,15.49,Credit', '01/07/2024,FUEL STOP,41.20,Debit'].join('\n'))
    expect(accountKind.mapping.type).toBeUndefined()
    const dc = read('t3.csv', ['Date,Description,Amount,Type', '01/02/2024,CORNER GROCER,82.15,D', '01/05/2024,ACME PAYROLL,2500.00,C'].join('\n'))
    expect(dc.rowsAs).toEqual(['CORNER GROCER -82.15', 'ACME PAYROLL +2500'])
  })

  it("guesses from the rows that count, keeps a balance's DR, and reads a placeholder description as none", () => {
    const declined = ['Date,Description,Amount,State', '01/02/2024,CORNER GROCER,-23.40,COMPLETED', '01/03/2024,FUEL STOP,-41.20,COMPLETED']
    for (let d = 4; d < 10; d++) declined.push(`01/0${d}/2024,TOP-UP ${d},${d}0.00,DECLINED`)
    expect(read('dec.csv', declined.join('\n')).mapping.positiveIsCredit).toBe(true)
    const overdrawn = read('od.csv', ['Date,Narrative,Amount,Balance', '03/01/2024,CORNER GROCER,23.40 DR,976.60 CR', '04/01/2024,CORNER GROCER,23.40 DR,976.60 DR'].join('\n'))
    expect(overdrawn.transactions[0].identity).not.toEqual(overdrawn.transactions[1].identity)
    expect(read('c.csv', 'Date,Description,Amount\n01/02/2024,CAFE,",50"\n01/03/2024,BAKERY,-1.00').transactions[0].amount).toBe(0.5)
    const fid = read('f.csv', ['Run Date,Action,Description,Amount ($)', '01/02/2024,DIVIDEND RECEIVED SAMPLE FUND,No Description,1.12', '01/03/2024,DEBIT CARD PURCHASE CORNER GROCER,No Description,-45.10'].join('\n'))
    expect(fid.transactions.map((t) => t.description)).toEqual(['DIVIDEND RECEIVED SAMPLE FUND', 'DEBIT CARD PURCHASE CORNER GROCER'])
  })

  it("reads an owed balance's card by its payment line before its balance, and a balance by its dates' order", () => {
    // A card's balance is the amount owed: a charge raises it
    const owed = read('owed.csv', ['Date,Description,Amount,Balance', '01/02/2024,CORNER GROCER,82.15,82.15', '01/05/2024,STREAMFLIX.COM,15.49,97.64',
      '01/09/2024,FUEL STOP,41.20,138.84', '01/20/2024,PAYMENT - THANK YOU,-138.84,0.00'].join('\n'))
    expect(owed.mapping.positiveIsCredit).toBe(false)
    // Equal deposits fit either order; the dates say newest first
    const savings = read('sav.csv', ['Date,Description,Amount,Balance', '03/01/2024,TRANSFER IN,100.00,1300.00', '02/01/2024,TRANSFER IN,100.00,1200.00',
      '01/01/2024,TRANSFER IN,100.00,1100.00'].join('\n'))
    expect(savings.rowsAs).toEqual(['TRANSFER IN +100', 'TRANSFER IN +100', 'TRANSFER IN +100'])
  })

  it('reads a card payment thanked the other way round, and no dotted date as an amount', () => {
    const card = read('c.csv', ['Date,Description,Amount', '01/04/2024,STREAMFLIX.COM,-15.49', '01/20/2024,THANK YOU FOR YOUR PAYMENT,15.49'].join('\n'))
    expect(card.mapping.positiveIsCredit).toBe(true)
    expect(read('d.csv', 'Date,Description,Amount\n01/02/2024,CAFE,15.01.2024\n01/03/2024,BAKERY,-1.00').skippedRows).toBe(1)
    const points = read('p.csv', 'Date,Description,Amount\n01/02/2024,CAFE,-5.\n01/03/2024,RENT,"-1,234."\n01/04/2024,REFUND,(5.)')
    expect(points.transactions.map((t) => t.amount)).toEqual([5, 1234, 5])
  })

  it('reads Value and Net Amount columns, and refuses a file with no amount column', () => {
    expect(read('v.csv', 'Date,Type,Description,Value,Balance\n02/01/2024,POS,CORNER GROCER,-23.40,976.60').mapping.amount).toBe('Value')
    expect(read('n.csv', 'Trade Date,Description,Net Amount\n01/02/2024,DIVIDEND,12.00').mapping.amount).toBe('Net Amount')
    expect(() => read('x.csv', 'Date,Description,Notes\n01/02/2024,GROCER,weekly')).toThrow('no amount column')
  })

  it('names a card-type column of "Credit" no direction', () => {
    const typed = read('t.csv', ['Date,Description,Amount,Card Type', '01/02/2024,CORNER GROCER,82.15,Credit', '01/05/2024,STREAMFLIX.COM,15.49,Credit'].join('\n'))
    expect(typed.mapping.type).toBeUndefined()
    expect(typed.rowsAs).toEqual(['CORNER GROCER -82.15', 'STREAMFLIX.COM -15.49'])
  })

  it('reads card payments written with a comma, a dash or cut short', () => {
    for (const payment of ['PAYMENT, THANK YOU', 'PAYMENT \u2013 THANK YOU', 'AUTOMATIC PAYMENT - THANK']) {
      const card = read('c.csv', ['Date,Description,Amount', '01/04/2024,STREAMFLIX.COM,-15.49', `01/20/2024,"${payment}",15.49`].join('\n'))
      expect(card.mapping.positiveIsCredit, payment).toBe(true)
    }
  })

  it('names headerless columns only when the amount is unambiguous', () => {
    // A debit, a credit and a balance column: refused, as before, rather than a balance read as amounts
    expect(() => read('h1.csv', ['01/02/2024,CORNER GROCER,82.15,,917.85', '01/05/2024,ACME PAYROLL,,2500.00,3417.85'].join('\n'))).toThrow()
    const mostlyDebits = ['01/02/2024,CORNER GROCER,82.15,,917.85', '01/03/2024,STREAMFLIX.COM,15.49,,902.36', '01/04/2024,FUEL STOP,41.20,,861.16', '01/05/2024,ACME PAYROLL,,2500.00,3361.16']
    expect(() => read('h2.csv', mostlyDebits.join('\n'))).toThrow()
    const refFirst = read('h3.csv', ['100231,01/02/2024,-82.15,CORNER GROCER', '100232,01/05/2024,2500.00,ACME PAYROLL', '100233,01/09/2024,-41.20,FUEL STOP', '100234,01/12/2024,-120.40,CITY POWER', '100235,01/20/2024,-15.49,STREAMFLIX.COM'].join('\n'))
    expect(refFirst.rowsAs).toEqual(['CORNER GROCER -82.15', 'ACME PAYROLL +2500', 'FUEL STOP -41.2', 'CITY POWER -120.4', 'STREAMFLIX.COM -15.49'])
    const dmy = read('h4.csv', ['15/01/2024,-82.15,CORNER GROCER', '20/01/2024,2500.00,ACME PAYROLL', '22/01/2024,-41.20,FUEL STOP'].join('\n'))
    expect(dmy.transactions.map((t) => t.date)).toEqual([new Date(2024, 0, 15), new Date(2024, 0, 20), new Date(2024, 0, 22)])
  })

  it('takes the date order from rows past the first 30', () => {
    const lines = ['Date,Description,Amount', ...Array(35).fill('05/01/2024,CORNER CAFE,-4.50'), '15/01/2024,CORNER CAFE,-4.50']
    expect(read('d.csv', lines.join('\n')).mapping.dateOrder).toBe('dmy')
  })

  it("votes a card's sign by its row kinds", () => {
    const card = read('k.csv', ['Date,Description,Amount,Type', '01/04/2024,STREAMFLIX.COM,-15.49,Sale', '01/09/2024,BOOK NOOK,-12.00,Sale', '01/20/2024,BOOK NOOK,12.00,Return'].join('\n'))
    expect(card.mapping.positiveIsCredit).toBe(true)
  })

  it('counts a row once when the earlier download had it pending with a blank balance or posting date', () => {
    const header = 'Date,Description,Amount,Running Bal.'
    const a = read('a.csv', [header, '01/02/2024,ACME PAYROLL,2500.00,3500.00', '01/04/2024,CORNER GROCER,-82.15,3417.85', '01/09/2024,CITY POWER,-120.40,3297.45', '01/11/2024,FUEL STOP,-41.20,'].join('\n'))
    const b = read('b.csv', [header, '01/04/2024,CORNER GROCER,-82.15,3417.85', '01/09/2024,CITY POWER,-120.40,3297.45', '01/11/2024,FUEL STOP,-41.20,3256.25', '01/16/2024,MOBILE DEPOSIT,150.00,3406.25'].join('\n'))
    expect(findDuplicates([a.file, b.file]).duplicates.size).toBe(3)
    const revHeader = 'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance'
    const r1 = read('r1.csv', [revHeader, 'CARD_PAYMENT,Current,2024-01-03 10:12:00,2024-01-04 08:00:00,Corner Grocer,-23.40,0.00,GBP,COMPLETED,976.60',
      'CARD_PAYMENT,Current,2024-01-07 12:00:00,2024-01-08 08:00:00,Fuel Stop,-41.20,0.00,GBP,COMPLETED,935.40',
      'CARD_PAYMENT,Current,2024-01-10 12:00:00,2024-01-11 08:00:00,Corner Cafe,-6.75,0.00,GBP,COMPLETED,928.65',
      'CARD_PAYMENT,Current,2024-01-14 19:30:00,,Hardware Barn,-130.00,0.00,GBP,PENDING,'].join('\n'))
    const r2 = read('r2.csv', [revHeader, 'CARD_PAYMENT,Current,2024-01-03 10:12:00,2024-01-04 08:00:00,Corner Grocer,-23.40,0.00,GBP,COMPLETED,976.60',
      'CARD_PAYMENT,Current,2024-01-07 12:00:00,2024-01-08 08:00:00,Fuel Stop,-41.20,0.00,GBP,COMPLETED,935.40',
      'CARD_PAYMENT,Current,2024-01-10 12:00:00,2024-01-11 08:00:00,Corner Cafe,-6.75,0.00,GBP,COMPLETED,928.65',
      'CARD_PAYMENT,Current,2024-01-14 19:30:00,2024-01-16 08:00:00,Hardware Barn,-130.00,0.00,GBP,COMPLETED,798.65'].join('\n'))
    expect(findDuplicates([r1.file, r2.file]).duplicates.size).toBe(4)
  })

  it("doesn't join two accounts whose only shared rows match through a blank", () => {
    const header = 'Date,Description,Amount,Running Bal.'
    // The same two purchases on the one shared day: posted in one account, pending in the other
    const a = read('a.csv', [header, '01/02/2024,ACME PAYROLL,2500.00,3500.00', '01/04/2024,CORNER GROCER,-82.15,3417.85',
      '01/09/2024,CORNER CAFE,-4.50,3413.35', '01/09/2024,BOOK NOOK,-12.00,3401.35'].join('\n'))
    const b = read('b.csv', [header, '01/09/2024,CORNER CAFE,-4.50,', '01/09/2024,BOOK NOOK,-12.00,', '01/12/2024,FUEL STOP,-41.20,646.80',
      '01/16/2024,MOBILE DEPOSIT,150.00,796.80'].join('\n'))
    expect(findDuplicates([a.file, b.file]).duplicates.size).toBe(0)
  })

  it("doesn't join two accounts on pending rows when their balances don't connect, newest rows or not", () => {
    const header = 'Date,Description,Amount,Check Number,Balance'
    // The one shared day: pending, the newest rows of one account; posted, the oldest of the other.
    // Both accounts pass through 1,000.00 on other days.
    const b = read('b.csv', [header, '12/20/2023,MOBILE DEPOSIT,150.00,,1150.00', '12/22/2023,FUEL STOP,-150.00,,1000.00',
      '01/09/2024,CORNER CAFE,-4.50,,', '01/09/2024,BOOK NOOK,-12.00,,'].join('\n'))
    const a = read('a.csv', [header, '01/09/2024,CORNER CAFE,-4.50,,3413.35', '01/09/2024,BOOK NOOK,-12.00,,3401.35',
      '01/12/2024,RENT,-2401.35,,1000.00', '01/16/2024,ACME PAYROLL,2500.00,,3500.00'].join('\n'))
    expect(findDuplicates([a.file, b.file]).duplicates.size).toBe(0)
    expect(findDuplicates([b.file, a.file]).duplicates.size).toBe(0)
  })

  it('merges downloads that share only rows pending at the end of the earlier one', () => {
    const header = 'Date,Description,Amount,Running Bal.'
    const a = read('a.csv', [header, '01/02/2024,ACME PAYROLL,2500.00,3500.00', '01/04/2024,CORNER GROCER,-82.15,3417.85',
      '01/09/2024,CORNER CAFE,-4.50,', '01/09/2024,BOOK NOOK,-43.45,'].join('\n'))
    const b = read('b.csv', [header, '01/09/2024,CORNER CAFE,-4.50,3413.35', '01/09/2024,BOOK NOOK,-43.45,3369.90', '01/12/2024,FUEL STOP,-41.20,3328.70'].join('\n'))
    expect(findDuplicates([a.file, b.file]).duplicates.size).toBe(2)
    // A pending balance written out, not left blank
    const pendingText = read('p.csv', [header, '01/02/2024,ACME PAYROLL,2500.00,3500.00', '01/04/2024,CORNER GROCER,-82.15,3417.85',
      '01/09/2024,CORNER CAFE,-4.50,Pending', '01/09/2024,BOOK NOOK,-43.45,Pending'].join('\n'))
    expect(findDuplicates([pendingText.file, b.file]).duplicates.size).toBe(2)
    // A card's balance owed, which a charge raises
    const cardHeader = 'Date,Description,Amount,Balance'
    const c1 = read('c1.csv', [cardHeader, '01/02/2024,STREAMFLIX.COM,15.49,15.49', '01/04/2024,CORNER GROCER,82.15,97.64',
      '01/05/2024,PAYMENT - THANK YOU,-97.64,0.00', '01/09/2024,CORNER CAFE,4.50,', '01/09/2024,BOOK NOOK,43.45,'].join('\n'))
    const c2 = read('c2.csv', [cardHeader, '01/09/2024,CORNER CAFE,4.50,4.50', '01/09/2024,BOOK NOOK,43.45,47.95',
      '01/10/2024,PAYMENT - THANK YOU,-47.95,0.00', '01/12/2024,FUEL STOP,41.20,41.20'].join('\n'))
    expect(findDuplicates([c1.file, c2.file]).duplicates.size).toBe(2)
    expect(findDuplicates([c2.file, c1.file]).duplicates.size).toBe(2)
  })
})
