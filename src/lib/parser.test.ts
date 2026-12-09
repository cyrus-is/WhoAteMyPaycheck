import { describe, it, expect } from 'vitest'
import { detectFormat, detectDateOrder, findHeaderRow, headerlessColumns, parseAmountCell, parseDate, parseTransactions } from './parser'

// ─── detectFormat ────────────────────────────────────────────────────────────

describe('detectFormat', () => {
  it('detects Chase-style headers', () => {
    const headers = ['Transaction Date', 'Post Date', 'Description', 'Category', 'Type', 'Amount', 'Memo']
    const mapping = detectFormat(headers, [])
    expect(mapping.date).toBe('Transaction Date')
    expect(mapping.description).toBe('Description')
    expect(mapping.amount).toBe('Amount')
  })

  it('detects BofA debit/credit columns', () => {
    const headers = ['Date', 'Description', 'Amount', 'Running Bal.']
    const mapping = detectFormat(headers, [])
    expect(mapping.date).toBe('Date')
    expect(mapping.description).toBe('Description')
    expect(mapping.amount).toBe('Amount')
  })

  it('detects separate Debit/Credit columns (credit union style)', () => {
    const headers = ['Date', 'Description', 'Debit', 'Credit', 'Balance']
    const mapping = detectFormat(headers, [])
    expect(mapping.date).toBe('Date')
    expect(mapping.description).toBe('Description')
    expect(mapping.debit).toBe('Debit')
    expect(mapping.credit).toBe('Credit')
  })

  it('detects Amex-style (Transaction Date, Description, Amount)', () => {
    const headers = ['Date', 'Reference', 'Amount', 'Extended Details', 'Appears On Your Statement As', 'Address', 'City/State', 'Zip Code', 'Country', 'Reference', 'Category']
    const mapping = detectFormat(headers, [])
    expect(mapping.date).toBe('Date')
    expect(mapping.amount).toBe('Amount')
    expect(mapping.description).toBe('Appears On Your Statement As')
  })

  it('picks the best-ranked column wherever it sits in the header row', () => {
    expect(detectFormat(['Details', 'Posting Date', 'Description', 'Amount'], []).description).toBe('Description')
    expect(detectFormat(['Date', 'Memo', 'Description', 'Amount'], []).description).toBe('Description')
    expect(detectFormat(['Post Date', 'Transaction Date', 'Description', 'Amount'], []).date).toBe('Transaction Date')
    expect(detectFormat(['Settle Date', 'Activity Date', 'Description', 'Amount'], []).date).toBe('Activity Date')
    expect(detectFormat(['Date', 'Description', 'Local amount', 'Amount (GBP)'], []).amount).toBe('Amount (GBP)')
  })

  it('reads each row\'s direction from a Debit/Credit column when the amount has no sign', () => {
    const rows = [
      { Date: '01/02/2024', Description: 'GROCER', Amount: '82.15', Type: 'Debit' },
      { Date: '01/05/2024', Description: 'PAYROLL', Amount: '2500.00', Type: 'Credit' },
      { Date: '01/09/2024', Description: 'FUEL', Amount: '41.20', Type: 'Debit' },
    ]
    const mapping = detectFormat(['Date', 'Description', 'Amount', 'Type'], rows)
    expect(mapping.type).toBe('Type')
    const { transactions } = parseTransactions('cu.csv', rows, mapping)
    expect(transactions.map((t) => t.type)).toEqual(['debit', 'credit', 'debit'])
  })

  it('leaves out declined and reverted rows', () => {
    const rows = [
      { Date: '2024-01-03', Description: 'GROCER', Amount: '-23.40', State: 'COMPLETED' },
      { Date: '2024-01-04', Description: 'CAFE', Amount: '-9.99', State: 'DECLINED' },
      { Date: '2024-01-05', Description: 'FUEL', Amount: '-41.20', State: 'REVERTED' },
      { Date: '2024-01-06', Description: 'BOOKS', Amount: '-12.00', State: 'PENDING' },
    ]
    const mapping = detectFormat(['Date', 'Description', 'Amount', 'State'], rows)
    expect(parseTransactions('x.csv', rows, mapping).transactions.map((t) => t.description)).toEqual(['GROCER', 'BOOKS'])
  })

  it('guesses a lightly used card\'s sign from its payment rows, and a file\'s from its row kinds', () => {
    const card = [
      { Date: '01/04/2024', Description: 'STREAMING', Amount: '-15.49' },
      { Date: '01/20/2024', Description: 'PAYMENT - THANK YOU', Amount: '15.49' },
    ]
    expect(detectFormat(['Date', 'Description', 'Amount'], card).positiveIsCredit).toBe(true)
    const kinds = [
      { Date: '01/04/2024', Description: 'STREAMING', Amount: '15.49', Type: 'Sale' },
      { Date: '01/09/2024', Description: 'BOOKS', Amount: '12.00', Type: 'Sale' },
      { Date: '01/20/2024', Description: 'AUTOPAY', Amount: '-27.49', Type: 'Payment' },
    ]
    expect(detectFormat(['Date', 'Description', 'Amount', 'Type'], kinds).positiveIsCredit).toBe(false)
  })

  it('reads a short file of only negative amounts as spending', () => {
    const rows = [
      { Date: '01/04/2024', Description: 'STREAMING', Amount: '-15.49' },
      { Date: '01/09/2024', Description: 'BOOKS', Amount: '-12.00' },
    ]
    expect(detectFormat(['Date', 'Description', 'Amount'], rows).positiveIsCredit).toBe(true)
  })

  it("doesn't flip a card whose charge reads like money in", () => {
    const card = [
      { Date: '01/04/2024', Description: 'HOTEL DEPOSIT', Amount: '200.00' },
      { Date: '01/09/2024', Description: 'PAYROLL SERVICE FEE', Amount: '45.00' },
      { Date: '01/12/2024', Description: 'BOOKS', Amount: '12.00' },
    ]
    expect(detectFormat(['Date', 'Description', 'Amount'], card).positiveIsCredit).toBe(false)
  })

  it('detects a bank-provided Category column when present', () => {
    const headers = ['Transaction Date', 'Post Date', 'Description', 'Category', 'Type', 'Amount', 'Memo']
    const mapping = detectFormat(headers, [])
    expect(mapping.category).toBe('Category')
  })

  it('leaves category undefined when no Category-like column exists', () => {
    const headers = ['Date', 'Description', 'Amount', 'Running Bal.']
    const mapping = detectFormat(headers, [])
    expect(mapping.category).toBeUndefined()
  })

  it('throws when no date column found', () => {
    const headers = ['Foo', 'Bar', 'Amount']
    expect(() => detectFormat(headers, [])).toThrow('date column')
  })

  it('throws when no description column found', () => {
    const headers = ['Date', 'Amount']
    expect(() => detectFormat(headers, [])).toThrow('description column')
  })

  it('detects DMY order from sample rows with day > 12', () => {
    const rows = [{ Date: '15/01/2024', Description: 'Test', Amount: '10' }]
    const mapping = detectFormat(['Date', 'Description', 'Amount'], rows)
    expect(mapping.dateOrder).toBe('dmy')
  })

  it('defaults to MDY order when all values ≤ 12 (ambiguous)', () => {
    const rows = [{ Date: '01/02/2024', Description: 'Test', Amount: '10' }]
    const mapping = detectFormat(['Date', 'Description', 'Amount'], rows)
    expect(mapping.dateOrder).toBe('mdy')
  })
})

// ─── detectDateOrder ─────────────────────────────────────────────────────────

describe('detectDateOrder', () => {
  it('detects DMY when first token > 12', () => {
    expect(detectDateOrder(['15/01/2024', '20/02/2024'])).toBe('dmy')
  })

  it('detects MDY when second token > 12', () => {
    expect(detectDateOrder(['01/15/2024', '02/20/2024'])).toBe('mdy')
  })

  it('defaults to MDY for ambiguous dates (all ≤ 12)', () => {
    expect(detectDateOrder(['01/02/2024', '03/04/2024'])).toBe('mdy')
  })

  it('returns MDY for empty input', () => {
    expect(detectDateOrder([])).toBe('mdy')
  })

  it('ignores ISO dates and returns MDY by default', () => {
    expect(detectDateOrder(['2024-01-15', '2024-03-20'])).toBe('mdy')
  })

  it('detects DMY from a mixed set where one date has day > 12', () => {
    expect(detectDateOrder(['01/02/2024', '25/03/2024'])).toBe('dmy')
  })
})

// ─── parseDate ───────────────────────────────────────────────────────────────

describe('parseDate', () => {
  it('parses ISO format', () => {
    const d = parseDate('2024-03-15')
    expect(d.getFullYear()).toBe(2024)
    expect(d.getMonth()).toBe(2) // March = 2
    expect(d.getDate()).toBe(15)
  })

  it('parses MM/DD/YYYY (mdy default)', () => {
    const d = parseDate('03/15/2024')
    expect(d.getFullYear()).toBe(2024)
    expect(d.getMonth()).toBe(2)
    expect(d.getDate()).toBe(15)
  })

  it('parses MM/DD/YY', () => {
    const d = parseDate('03/15/24')
    expect(d.getFullYear()).toBe(2024)
  })

  it('parses DD/MM/YYYY when dateOrder is dmy', () => {
    const d = parseDate('15/03/2024', 'dmy')
    expect(d.getFullYear()).toBe(2024)
    expect(d.getMonth()).toBe(2) // March
    expect(d.getDate()).toBe(15)
  })

  it('parses natural date string', () => {
    const d = parseDate('Mar 15, 2024')
    expect(d.getFullYear()).toBe(2024)
  })

  it('throws on unparseable date', () => {
    expect(() => parseDate('not-a-date')).toThrow()
  })
})

// ─── parseTransactions ───────────────────────────────────────────────────────

describe('parseTransactions', () => {
  it('parses Chase-style transactions', () => {
    const rows = [
      { 'Transaction Date': '01/15/2024', Description: 'AMAZON.COM*2K7', Amount: '42.99', Type: 'Sale' },
      { 'Transaction Date': '01/14/2024', Description: 'DIRECT DEPOSIT EMPLOYER', Amount: '-3500.00', Type: 'Payment' },
    ]
    const mapping = detectFormat(
      ['Transaction Date', 'Description', 'Amount', 'Type'],
      rows,
    )
    const { transactions: txns } = parseTransactions('chase.csv', rows, mapping)
    expect(txns).toHaveLength(2)
    expect(txns[0].description).toBe('AMAZON.COM*2K7')
    expect(txns[0].amount).toBe(42.99)
    expect(txns[0].type).toBe('debit')
    expect(txns[1].type).toBe('credit')
    expect(txns[1].amount).toBe(3500)
  })

  it('parses separate debit/credit columns', () => {
    const rows = [
      { Date: '2024-01-15', Description: 'Grocery Store', Debit: '87.54', Credit: '' },
      { Date: '2024-01-10', Description: 'Payroll', Debit: '', Credit: '2500.00' },
    ]
    const mapping = detectFormat(
      ['Date', 'Description', 'Debit', 'Credit'],
      rows,
    )
    const { transactions: txns } = parseTransactions('credit-union.csv', rows, mapping)
    expect(txns).toHaveLength(2)
    expect(txns[0].type).toBe('debit')
    expect(txns[0].amount).toBe(87.54)
    expect(txns[1].type).toBe('credit')
    expect(txns[1].amount).toBe(2500)
  })

  it('auto-detects DD/MM/YYYY and parses dates correctly', () => {
    const rows = [
      { Date: '15/01/2024', Description: 'Supermarket', Amount: '54.20' },
      { Date: '20/01/2024', Description: 'Petrol', Amount: '30.00' },
    ]
    const mapping = detectFormat(['Date', 'Description', 'Amount'], rows)
    expect(mapping.dateOrder).toBe('dmy')
    const { transactions: txns } = parseTransactions('uk-bank.csv', rows, mapping)
    expect(txns[0].date.getMonth()).toBe(0)  // January
    expect(txns[0].date.getDate()).toBe(15)
  })

  it('skips rows with missing date or description', () => {
    const rows = [
      { Date: '', Description: 'Valid', Amount: '10.00' },
      { Date: '2024-01-01', Description: '', Amount: '10.00' },
      { Date: '2024-01-01', Description: 'Valid', Amount: '10.00' },
    ]
    const mapping = detectFormat(['Date', 'Description', 'Amount'], rows)
    const { transactions: txns } = parseTransactions('test.csv', rows, mapping)
    expect(txns).toHaveLength(1)
  })

  it('handles amount with currency symbols and commas', () => {
    const rows = [
      { Date: '2024-01-01', Description: 'Rent', Amount: '$1,500.00' },
    ]
    const mapping = detectFormat(['Date', 'Description', 'Amount'], rows)
    const { transactions: txns } = parseTransactions('test.csv', rows, mapping)
    expect(txns[0].amount).toBe(1500)
  })

  it('handles parenthetical negative amounts', () => {
    const rows = [
      { Date: '2024-01-01', Description: 'Refund', Amount: '(25.00)' },
    ]
    const mapping = detectFormat(['Date', 'Description', 'Amount'], rows)
    const { transactions: txns } = parseTransactions('test.csv', rows, mapping)
    expect(txns[0].amount).toBe(25)
    expect(txns[0].type).toBe('credit')
  })

  it('captures a bank-provided category column onto each transaction', () => {
    const rows = [
      { 'Transaction Date': '01/15/2024', Description: 'WHOLEFDS #10', Category: 'Food & Drink', Amount: '42.99' },
    ]
    const mapping = detectFormat(['Transaction Date', 'Description', 'Category', 'Amount'], rows)
    const { transactions: txns } = parseTransactions('chase.csv', rows, mapping)
    expect(txns[0].bankCategory).toBe('Food & Drink')
  })

  it('omits bankCategory when the CSV has no Category column', () => {
    const rows = [
      { Date: '2024-01-01', Description: 'Rent', Amount: '1500.00' },
    ]
    const mapping = detectFormat(['Date', 'Description', 'Amount'], rows)
    const { transactions: txns } = parseTransactions('test.csv', rows, mapping)
    expect(txns[0].bankCategory).toBeUndefined()
  })

  it('omits bankCategory when the row leaves it blank', () => {
    const rows = [
      { Date: '2024-01-01', Description: 'Rent', Category: '', Amount: '1500.00' },
    ]
    const mapping = detectFormat(['Date', 'Description', 'Category', 'Amount'], rows)
    const { transactions: txns } = parseTransactions('test.csv', rows, mapping)
    expect(txns[0].bankCategory).toBeUndefined()
  })
})

// ─── parseAmountCell ─────────────────────────────────────────────────────────

describe('parseAmountCell', () => {
  it('reads a sign however a bank writes it', () => {
    for (const raw of ['-12.34', '$-12.34', '-$12.34', '(12.34)', '$(12.34)', '($12.34)', '12.34-', '\u221212.34', 'USD -12.34']) {
      expect(parseAmountCell(raw)?.value, raw).toBe(-12.34)
    }
    for (const raw of ['12.34', '$12.34', '+12.34', ' 12.34 ', '£12.34']) {
      expect(parseAmountCell(raw)?.value, raw).toBe(12.34)
    }
    expect(parseAmountCell('1,234.50')?.value).toBe(1234.5)
  })

  it('reads a trailing CR or DR as the direction, and a decimal comma', () => {
    expect(parseAmountCell('23.40 DR')).toEqual({ value: 23.4, marker: 'debit' })
    expect(parseAmountCell('2,100.00 CR')).toEqual({ value: 2100, marker: 'credit' })
    expect(parseAmountCell('12,34')?.value).toBe(12.34)
    expect(parseAmountCell('1.234,56')?.value).toBe(1234.56)
    expect(parseAmountCell('1,234')?.value).toBe(1234)
  })

  it('tells a blank cell from one with no number', () => {
    expect(parseAmountCell('  ')).toBeNull()
    expect(parseAmountCell('Pending')?.value).toBeNaN()
    expect(parseAmountCell('01/05/2024')?.value).toBeNaN()
    expect(parseAmountCell('-')).toBeNull()
  })

  it('skips a row whose amount is not a number, and a summary row with none', () => {
    const rows = [
      { Date: '01/01/2024', Description: 'Beginning balance', Amount: '' },
      { Date: '01/02/2024', Description: 'GROCER', Amount: 'n/a' },
      { Date: '01/03/2024', Description: 'FUEL', Amount: '41.20' },
    ]
    const { transactions, skippedRows } = parseTransactions('x.csv', rows, detectFormat(['Date', 'Description', 'Amount'], rows))
    expect(transactions.map((t) => t.description)).toEqual(['FUEL'])
    expect(skippedRows).toBe(1)
  })
})

// ─── dates past the first rows ───────────────────────────────────────────────

describe('parseDate: impossible days and more layouts', () => {
  it('rejects a day that does not exist instead of rolling it over', () => {
    expect(() => parseDate('13/01/2024', 'mdy')).toThrow()
    expect(() => parseDate('02/30/2024')).toThrow()
    expect(() => parseDate('2024-02-30')).toThrow()
    expect(parseDate('02/29/2024')).toEqual(new Date(2024, 1, 29))
  })

  it('reads year-first, dotted, compact and month-name layouts', () => {
    const jan15 = new Date(2024, 0, 15)
    for (const raw of ['2024/01/15', '2024/1/15', '2024.01.15', '20240115', '2024-01-15 10:12:00', '15 Jan 2024', '15-Jan-2024', '15-Jan-24', 'Sept 15, 2024']) {
      const expected = raw.startsWith('Sept') ? new Date(2024, 8, 15) : jan15
      expect(parseDate(raw), raw).toEqual(expected)
    }
    expect(parseDate('15.01.2024', 'dmy')).toEqual(jan15)
  })

  it('takes the date order from every row, not the first few', () => {
    const dates = [...Array(40).fill('05/01/2024'), '15/01/2024']
    expect(detectDateOrder(dates)).toBe('dmy')
  })
})

// ─── header row ──────────────────────────────────────────────────────────────

describe('findHeaderRow and headerlessColumns', () => {
  it('finds the header row below a summary block', () => {
    const rows = [['Description', '', 'Summary Amt.'], ['Total credits', '', '10.00'], [], ['Date', 'Description', 'Amount']]
    expect(findHeaderRow(rows)).toBe(3)
    expect(findHeaderRow([['Foo', 'Bar'], ['1', '2']])).toBe(-1)
  })

  it('names the columns of an export with no header row by what they hold', () => {
    const rows = [['01/02/2024', '-82.15', '*', '', 'CORNER GROCER'], ['01/05/2024', '2500.00', '*', '', 'ACME PAYROLL']]
    expect(headerlessColumns(rows)).toEqual(['Date', 'Amount', 'Column 3', 'Column 4', 'Description'])
    expect(headerlessColumns([['Foo', 'Bar'], ['x', 'y']])).toBeNull()
  })
})

describe('parseTransactions — whose card a row is on', () => {
  function holders(headers: string[], rows: string[][]): (string | undefined)[] {
    const records = rows.map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i]])))
    return parseTransactions('card.csv', records, detectFormat(headers, records)).transactions.map((tx) => tx.holder)
  }

  it("takes a card member's name, in capitals, before the card's number", () => {
    const headers = ['Date', 'Description', 'Card Member', 'Account #', 'Amount']
    expect(holders(headers, [['01/04/2024', 'CORNER GROCER', 'Jane  Doe', 'XXXXX1234', '34.20'], ['01/05/2024', 'FUEL STOP', 'JOHN DOE', 'XXXXX1242', '20.00']]))
      .toEqual(['JANE DOE', 'JOHN DOE'])
    expect(holders(['Date', 'Description', 'Amount', 'Purchased By'], [['01/04/2024', 'CORNER GROCER', '5.00', 'Jane Doe']])).toEqual(['JANE DOE'])
    expect(holders(['Date', 'Card Number', 'Description', 'Amount', 'Cardholder Name'], [['01/04/2024', '4321', 'CORNER GROCER', '5.00', 'Jane Doe']]))
      .toEqual(['JANE DOE'])
  })

  it("takes a card's last four digits, and nothing from a card column without a number", () => {
    expect(holders(['Transaction Date', 'Card No.', 'Description', 'Debit', 'Credit'], [['01/04/2024', '1234', 'CORNER GROCER', '5.00', ''], ['01/05/2024', 'XXXX-XXXX-XXXX-9876', 'FUEL STOP', '9.00', '']]))
      .toEqual(['Card ending 1234', 'Card ending 9876'])
    expect(holders(['Date', 'Description', 'Amount', 'Card'], [['01/04/2024', 'CORNER GROCER', '5.00', 'Visa']])).toEqual([undefined])
    // A bare Card column holding the card's type doesn't hide a card number column after it
    expect(holders(['Date', 'Card', 'Description', 'Amount', 'Card Number'], [['01/04/2024', 'Visa', 'CORNER GROCER', '5.00', '4321']])).toEqual(['Card ending 4321'])
  })

  it("takes the last run of four digits, not every digit in the cell", () => {
    expect(holders(['Date', 'Description', 'Amount', 'Card Number'], [['01/04/2024', 'CORNER GROCER', '5.00', 'VISA 1234 EXP 08/27'], ['01/05/2024', 'FUEL STOP', '9.00', '1234.00']]))
      .toEqual(['Card ending 1234', 'Card ending 1234'])
  })

  it('tells two cardholders\' identical rows apart by the holder column', () => {
    const headers = ['Status', 'Date', 'Description', 'Debit', 'Credit', 'Member Name']
    expect(detectFormat(headers, []).identity).toEqual(['Member Name'])
  })

  it("leaves a row's holder unset when the export doesn't say, or the row's cell is blank", () => {
    expect(holders(['Date', 'Description', 'Amount', 'Name'], [['01/04/2024', 'CORNER GROCER', '5.00', 'Jane Doe']])).toEqual([undefined])
    expect(holders(['Date', 'Description', 'Amount', 'Card Member'], [['01/04/2024', 'CORNER GROCER', '5.00', ' ']])).toEqual([undefined])
  })
})
