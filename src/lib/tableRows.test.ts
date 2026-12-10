import { describe, it, expect } from 'vitest'
import { tableRows } from './tableRows'
import { storeName } from './unsorted'
import type { Transaction } from './types'

function tx(id: string, date: Date, fields: Partial<Transaction> = {}): Transaction {
  return {
    id, date, description: 'QWZX PET SPA #12 SPRINGFIELD', amount: 26.75, type: 'debit', category: 'Shopping',
    subcategory: 'Pet Supplies', sourceFile: 'card.csv', ...fields,
  }
}

describe('tableRows', () => {
  it('names the store as the Sort screen does, over the bank line, and signs the amounts', () => {
    const [row] = tableRows([tx('a', new Date(2026, 2, 31), { description: 'QWZX PET SPA #12 &AMP; GROOMING' })], {})
    expect(row.store).toBe(storeName(row.tx))
    expect(row.bank).toBe('QWZX PET SPA #12 & GROOMING')
    expect(row.amount).toBe('−$26.75')
    const [pay] = tableRows([tx('p', new Date(2026, 2, 25), { type: 'credit', amount: 3225, category: 'Income' })], {})
    expect(pay.amount).toBe('+$3,225.00')
  })

  it("leaves out a bank line that says no more than the store's name", () => {
    const [row] = tableRows([tx('a', new Date(2026, 0, 2), { description: 'QWZX  BAKERY' })], {})
    expect(row.store).toBe('Qwzx Bakery')
    expect(row.bank).toBe('')
  })

  it('keeps the order given, which tableSort.ts sets, and leaves the year out when all share it', () => {
    const rows = [tx('a', new Date(2026, 0, 5)), tx('b', new Date(2026, 2, 31)), tx('c', new Date(2026, 0, 5))]
    expect(tableRows(rows, {}).map((r) => [r.tx.id, r.date])).toEqual([['a', 'Jan 5'], ['b', 'Mar 31'], ['c', 'Jan 5']])
    const twoYears = tableRows([tx('a', new Date(2025, 11, 30)), tx('b', new Date(2026, 0, 2))], {})
    expect(twoYears.map((r) => r.date)).toEqual(['Dec 30, 2025', 'Jan 2, 2026'])
  })

  it('says which purchases are not sorted yet, until they are corrected, and drops the subcategory of a corrected row', () => {
    const rows = [
      tx('sorted', new Date(2026, 0, 1)),
      tx('unsorted', new Date(2026, 0, 2), { category: 'Other', subcategory: '' }),
      tx('deposit', new Date(2026, 0, 3), { type: 'credit', category: 'Income', subcategory: '' }),
    ]
    // Listed newest first, as the table starts
    const before = tableRows([...rows].reverse(), {})
    // Money in that no one has sorted is Income, as the chart counts it, with nothing to choose
    expect(before.map((r) => [r.tx.id, r.category, r.unsorted])).toEqual([
      ['deposit', 'Income', false], ['unsorted', 'Uncategorized', true], ['sorted', 'Shopping', false],
    ])
    // The app's words off Shopping's list stay in view, after its parts
    expect(before[2].part).toBe('Pet Supplies')
    expect(before[2].parts).toEqual(['Online Retail', 'Department Store', 'Electronics', 'Clothing', 'Pet Supplies'])
    // Nothing to pick for a row not sorted yet
    expect(before[1].parts).toEqual([])

    const after = tableRows([...rows].reverse(), { unsorted: 'Health', sorted: 'Groceries' })
    expect(after.map((r) => [r.tx.id, r.category, r.unsorted, r.part])).toEqual([
      ['deposit', 'Income', false, ''], ['unsorted', 'Health', false, ''], ['sorted', 'Groceries', false, ''],
    ])
    expect(after[2].parts).toEqual(['Supermarket', 'Warehouse Club', 'Grocery Delivery', 'Specialty Food'])
    // A correction to the app's own category keeps its subcategory
    expect(tableRows([rows[0]], { sorted: 'Shopping' })[0].part).toBe('Pet Supplies')
    // Another part, or none, picked in it: the app's words stay to pick again
    for (const picked of ['Electronics', '']) {
      const [row] = tableRows([rows[0]], { sorted: 'Shopping' }, { sorted: picked })
      expect([row.part, row.parts]).toEqual([picked, ['Online Retail', 'Department Store', 'Electronics', 'Clothing', 'Pet Supplies']])
    }
  })

  it('shows the part picked with a correction, and none for a category with no parts', () => {
    const school = tx('fee', new Date(2026, 0, 9), { description: 'QWZX ACADEMY BURSAR', category: 'Education', subcategory: 'Tutoring' })
    expect(tableRows([school], {})[0].part).toBe('Tutoring')
    const [picked] = tableRows([school], { fee: 'Education' }, { fee: 'Tuition' })
    expect([picked.category, picked.part]).toEqual(['Education', 'Tuition'])
    expect(picked.parts).toEqual(['Tuition', 'Student Loan', 'Tutoring', 'Online Course', 'Test Prep'])
    expect(tableRows([school], { fee: 'Other' }, { fee: 'Donation' })[0].part).toBe('Donation')
    // None, or the category's own name, is no part
    expect(tableRows([school], { fee: 'Education' }, { fee: '' })[0].part).toBe('')
    expect(tableRows([{ ...school, category: 'Other', subcategory: 'Other' }], {})[0].part).toBe('')
    const [moved] = tableRows([school], { fee: 'Transfer' })
    expect([moved.parts, moved.part]).toEqual([[], ''])
  })
})
