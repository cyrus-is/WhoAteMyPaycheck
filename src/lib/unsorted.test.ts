import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { isUnsortedPurchase, purchasesAndDeposits, storeName, tableCategory, unsortedStores, unsortedSummary } from './unsorted'
import { buildSankeyData } from './sankey'
import { merchantName } from './corrections'
import { decodeCsv, parseCsvText } from './readCsv'
import { detectFormat, parseTransactions } from './parser'
import { classifyOffline } from './classifyOffline'
import type { Transaction } from './types'

let next = 0
function tx(description: string, amount: number, fields: Partial<Transaction> = {}): Transaction {
  next += 1
  return {
    id: `tx-${next}`, date: new Date(2024, 0, next), description, amount, type: 'debit', category: 'Other', subcategory: '',
    sourceFile: 'card.csv', ...fields,
  }
}

describe('unsortedStores', () => {
  it('groups the purchases not sorted yet by store, the most spent at first, then by name', () => {
    const rows = [
      tx('ZQXV PET SPA #12', 40),
      tx('QWERTY HOBBIES', 95),
      tx('ZQXV PET SPA #34', 60),
      tx('ABCD BAKERY', 95),
      // Sorted, money in, a transfer, or corrected: none of them is listed
      tx('CORNER GROCER', 80, { category: 'Groceries', subcategory: 'Supermarket' }),
      tx('ZQXV PET SPA #12', 500, { type: 'credit', category: 'Income' }),
      tx('ZQXV MOVE', 300, { category: 'Transfer' }),
      tx('LMNO LAMPS', 25),
    ]
    const corrected = rows[rows.length - 1]
    const stores = unsortedStores(rows, { [corrected.id]: 'Shopping' })
    expect(stores.map((s) => [s.name, s.count, s.amount])).toEqual([
      ['Zqxv Pet Spa', 2, 100],
      ['Abcd Bakery', 1, 95],
      ['Qwerty Hobbies', 1, 95],
    ])
    const spa = stores[0]
    expect(spa.ids).toEqual([rows[0].id, rows[2].id])
    expect(spa.sampleId).toBe(rows[0].id)
    // The merchant a pick for the store is kept for, for each of its rows
    expect(spa.merchant).toBe(merchantName(rows[0]))
    expect(merchantName(rows[2])).toBe(spa.merchant)
  })

  it('lists a store paid by phone or through a processor as the one store, by its own name', () => {
    const rows = [tx('APLPAY QWZX TOOLS', 30), tx('QWZX TOOLS', 20), tx('POS DEBIT GPAY QWZX TOOLS', 10), tx('SQ *QWZX TOOLS', 5)]
    const stores = unsortedStores(rows, {})
    expect(stores.map((s) => [s.name, s.count, s.amount])).toEqual([['Qwzx Tools', 4, 65]])
  })

  it('lists a store the bank writes with and without a colon after its channel words as the one store', () => {
    const rows = [tx('ACH Debit: QWZX ACADEMY ES12345 - DONATION', 250), tx('ACH Debit QWZX ACADEMY ES12345 - DONATION', 100)]
    const stores = unsortedStores(rows, {})
    expect(stores.map((s) => [s.merchant, s.name, s.count, s.amount])).toEqual([
      ['QWZX ACADEMY ES12345 - DONATION', 'Qwzx Academy ES12345 - Donat…', 2, 350],
    ])
  })

  it('lists none when everything is sorted', () => {
    expect(unsortedStores([tx('CORNER GROCER', 80, { category: 'Groceries', subcategory: 'Supermarket' })], {})).toEqual([])
  })
})

describe('unsortedSummary', () => {
  it("counts what the chart's Not sorted yet node draws, and how much of what went out is sorted", () => {
    const rows = [
      tx('ZQXV PET SPA', 30),
      tx('QWERTY HOBBIES', 15),
      tx('CORNER GROCER', 250, { category: 'Groceries', subcategory: 'Supermarket' }),
      tx('CORNER GROCER', 50, { type: 'credit', category: 'Groceries', subcategory: 'Supermarket' }),
      tx('ACME PAYROLL', 1000, { type: 'credit', category: 'Income' }),
      tx('ZQXV MOVE', 300, { category: 'Transfer' }),
    ]
    const summary = unsortedSummary(rows, {})
    const node = buildSankeyData(rows, {}).nodes.find((n) => n.kind === 'unsorted')!
    expect(summary).toEqual({ amount: 45, count: 2, sortedPercent: 81 })
    expect(summary.amount).toBe(node.value)
    expect(summary.count).toBe(node.transactionIds!.length)
  })

  it('says 99% at most while anything is not sorted, and 100% once nothing is', () => {
    const rows = [tx('ZQXV KIOSK', 1), tx('CORNER GROCER', 1000, { category: 'Groceries', subcategory: 'Supermarket' })]
    expect(unsortedSummary(rows, {}).sortedPercent).toBe(99)
    expect(unsortedSummary(rows, { [rows[0].id]: 'Shopping' })).toEqual({ amount: 0, count: 0, sortedPercent: 100 })
    expect(unsortedSummary([], {})).toEqual({ amount: 0, count: 0, sortedPercent: 100 })
  })

  it('leaves out rows of $0.00, which move no money to sort', () => {
    const holds = [tx('ZQXV HOLD', 0), tx('ZQXV FEE', 0)]
    const grocer = tx('CORNER GROCER', 100, { category: 'Groceries', subcategory: 'Supermarket' })
    expect(unsortedSummary([...holds, grocer], {})).toEqual({ amount: 0, count: 0, sortedPercent: 100 })
    expect(unsortedStores([...holds, grocer], {})).toEqual([])
    expect(unsortedSummary([...holds, grocer, tx('ZQXV PET SPA', 25)], {})).toMatchObject({ amount: 25, count: 1 })
  })

  it("matches the chart's node for a sample file", () => {
    const { headers, rows } = parseCsvText(decodeCsv(new Uint8Array(readFileSync(resolve(__dirname, '../../sample-data/bofa-credit-card.csv')))))
    const { transactions } = parseTransactions('bofa-credit-card.csv', rows, detectFormat(headers, rows))
    const [file] = classifyOffline([{ id: 'f', name: 'bofa-credit-card.csv', rawHeaders: headers, transactions }])
    const node = buildSankeyData(file.transactions, {}).nodes.find((n) => n.kind === 'unsorted')
    const summary = unsortedSummary(file.transactions, {})
    expect(summary.amount).toBe(node?.value ?? 0)
    expect(summary.count).toBe(node?.transactionIds?.length ?? 0)
    const stores = unsortedStores(file.transactions, {})
    expect(stores.reduce((n, s) => n + s.count, 0)).toBe(summary.count)
  })
})

describe('isUnsortedPurchase', () => {
  it('is money out no one has sorted, until it is corrected', () => {
    const purchase = tx('QWZX PET SPA', 40)
    expect(isUnsortedPurchase(purchase, {})).toBe(true)
    expect(isUnsortedPurchase(purchase, { [purchase.id]: 'Shopping' })).toBe(false)
    expect(isUnsortedPurchase(tx('QWZX REFUND', 40, { type: 'credit', category: 'Income' }), {})).toBe(false)
    expect(isUnsortedPurchase(tx('CORNER GROCER', 80, { category: 'Groceries', subcategory: 'Supermarket' }), {})).toBe(false)
    // A pending hold or waived fee of $0.00 moves no money
    expect(isUnsortedPurchase(tx('ZQXV HOLD', 0), {})).toBe(false)
  })
})

describe('tableCategory', () => {
  it('is the category shown, with money in that no one has sorted as Income, as the chart counts it', () => {
    const deposit = tx('ZQXW VLORP', 250, { type: 'credit', category: 'Income' })
    const other = tx('ZQXW TRANSFER', 25, { type: 'credit' })
    expect([tableCategory(deposit, {}), tableCategory(other, {})]).toEqual(['Income', 'Income'])
    expect(tableCategory(deposit, { [deposit.id]: 'Transfer' })).toBe('Transfer')
    expect(tableCategory(tx('QWZX PET SPA', 40), {})).toBe('Uncategorized')
    // A row of $0.00 keeps the app's category: it's nothing to sort
    expect(tableCategory(tx('ZQXV HOLD', 0), {})).toBe('Other')
  })
})

describe('purchasesAndDeposits', () => {
  it('counts rows by which way the money went, naming only what there is', () => {
    const out = (n: number) => Array.from({ length: n }, () => tx('ZQXV KIOSK', 5))
    const into = (n: number) => Array.from({ length: n }, () => tx('ZQXV PAYOUT', 5, { type: 'credit' }))
    expect(purchasesAndDeposits([...out(40), ...into(11)])).toBe('40 purchases and 11 deposits')
    expect(purchasesAndDeposits([...out(1), ...into(1)])).toBe('1 purchase and 1 deposit')
    expect(purchasesAndDeposits(out(3))).toBe('3 purchases')
    expect(purchasesAndDeposits(into(2))).toBe('2 deposits')
  })
})

describe('storeName', () => {
  it('writes words in capitals in title case, and keeps initials', () => {
    expect(storeName(tx('FISH MARKET SAN DIEGO CA', 1))).toBe('Fish Market San Diego')
    expect(storeName(tx("KANG NAM BBQ SANTA CLARA CA", 1))).toMatch(/^Kang Nam BBQ/)
  })

  it('leaves out the payment words before the store, and keeps what names the payee', () => {
    const names: [string, string][] = [
      ['APLPAY SOME STORE CITY ST', 'Some Store City ST'],
      ['APPLE PAY CORNER GROCER', 'Corner Grocer'],
      ['GOOGLE PAY QWZX TOOLS', 'Qwzx Tools'],
      ['GPAY FUEL STOP 1234', 'Fuel Stop 1234'],
      ['SQ *CORNER GROCER', 'Corner Grocer'],
      ['TST* NOODLE BAR', 'Noodle Bar'],
      ['PAYPAL *QWZXSHOP', 'Qwzxshop'],
      ['POS DEBIT APLPAY SQ *BLUE KETTLE', 'Blue Kettle'],
      ['DR SOMEONE MD OFFICE', 'DR Someone MD Office'],
      ['ACH Debit: QWZX ACADEMY ES12345 - DONATION', 'Qwzx Academy ES12345 - Donat…'],
      ['ACH Debit QWZX ACADEMY ES12345 - DONATION', 'Qwzx Academy ES12345 - Donat…'],
    ]
    for (const [description, name] of names) expect(storeName(tx(description, 1)), description).toBe(name)
  })

  it('keeps letters a digit touches as the bank wrote them: a code, not a word', () => {
    const names: [string, string][] = [
      ['QWZX ACADEMY ES12345', 'Qwzx Academy ES12345'],
      ['QWZX STORAGE UNIT4B', 'Qwzx Storage UNIT4B'],
      ['FUEL STOP 1234', 'Fuel Stop 1234'],
      // Only the letters it touches: the rest of the word, or of the name, is in title case
      ['QWZX CAFE-2GO', 'Qwzx Cafe-2GO'],
      ['FITNESS*12345 CLUB', 'Fitness*12345 Club'],
    ]
    for (const [description, name] of names) expect(storeName(tx(description, 1)), description).toBe(name)
    // Only the name shown: the store is kept by its merchant, in capitals as before
    const row = tx('QWZX ACADEMY ES12345', 1)
    expect(merchantName(row)).toBe('QWZX ACADEMY ES12345')
  })
})
