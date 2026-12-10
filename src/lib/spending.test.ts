import { describe, it, expect } from 'vitest'
import { spendingAmount, spendingByCategory, monthKey, localIso, dataRange } from './spending'
import { buildSankeyData } from './sankey'
import type { Transaction } from './types'

const tx = (type: Transaction['type'], amount: number): Transaction => ({
  id: 't',
  date: new Date(2024, 0, 15),
  description: 'STORE',
  amount,
  type,
  category: 'Shopping',
  subcategory: '',
  sourceFile: 'a.csv',
})

describe('spendingAmount', () => {
  it('adds a debit to its category', () => {
    expect(spendingAmount(tx('debit', 40), 'Shopping')).toBe(40)
  })

  it('takes a refund, a credit with an expense category, away', () => {
    expect(spendingAmount(tx('credit', 15), 'Shopping')).toBe(-15)
  })

  it('adds nothing for income or a transfer', () => {
    expect(spendingAmount(tx('credit', 500), 'Income')).toBe(0)
    expect(spendingAmount(tx('credit', 500), 'Uncategorized')).toBe(0)
    expect(spendingAmount(tx('debit', 500), 'Transfer')).toBe(0)
    expect(spendingAmount(tx('credit', 500), 'Transfer')).toBe(0)
  })
})

describe('spendingByCategory', () => {
  const row = (id: string, type: Transaction['type'], amount: number, category: string, subcategory = 'Misc'): Transaction =>
    ({ ...tx(type, amount), id, category, subcategory })

  it("nets each category's refunds against its purchases", () => {
    const totals = spendingByCategory([
      row('a', 'debit', 120, 'Shopping'),
      row('b', 'credit', 45, 'Shopping'),
      row('c', 'debit', 30, 'Dining'),
    ], {})
    expect([...totals]).toEqual([['Shopping', 75], ['Dining', 30]])
  })

  it('lists categories by the first purchase, then those with refunds only, whatever their totals', () => {
    const totals = spendingByCategory([
      row('a', 'credit', 20, 'Health'),
      row('b', 'debit', 10, 'Dining'),
      row('c', 'debit', 5, 'Travel'),
      row('d', 'credit', 5, 'Travel'),
    ], {})
    expect([...totals]).toEqual([['Dining', 10], ['Travel', 0], ['Health', -20]])
  })

  it('counts each row under the category it shows as, and leaves out income and transfers', () => {
    const totals = spendingByCategory([
      row('a', 'debit', 50, 'Dining'),
      row('b', 'debit', 15, 'Other', ''),
      row('c', 'credit', 900, 'Income', 'Salary'),
      row('d', 'credit', 25, 'Income', ''),
      row('e', 'debit', 400, 'Transfer', 'Card payment'),
      row('f', 'debit', 60, 'Dining'),
    ], { a: 'Groceries', f: 'Transfer' })
    expect([...totals]).toEqual([['Groceries', 50], ['Uncategorized', 15]])
  })

  it('rounds each total to the cent, so refunds that cancel a purchase leave exactly 0', () => {
    const totals = spendingByCategory([
      row('a', 'debit', 30.1, 'Shopping'),
      row('b', 'credit', 10.05, 'Shopping'),
      row('c', 'credit', 20.05, 'Shopping'),
      // Added up as floats, 30.30 − 10.10 − 20.20 comes to 3.6e-15, not 0
      row('d', 'debit', 30.3, 'Travel'),
      row('e', 'credit', 10.1, 'Travel'),
      row('f', 'credit', 20.2, 'Travel'),
      row('g', 'debit', 10.1, 'Dining'),
      row('h', 'credit', 10.05, 'Dining'),
    ], {})
    expect([...totals]).toEqual([['Shopping', 0], ['Travel', 0], ['Dining', 0.05]])
    // So the chart draws neither: no hairline node for a cancelled category
    expect(buildSankeyData([row('d', 'debit', 30.3, 'Travel'), row('e', 'credit', 10.1, 'Travel'), row('f', 'credit', 20.2, 'Travel')], {}).nodes.map((n) => n.id))
      .not.toContain('cat:Travel')
  })

  it('gives the totals the Sankey draws its categories with', () => {
    const rows = [
      row('a', 'debit', 120.1, 'Shopping'),
      row('b', 'credit', 45.05, 'Shopping'),
      row('c', 'debit', 30, 'Dining'),
      row('d', 'credit', 40, 'Dining'),
      row('e', 'debit', 12, 'Other', ''),
      row('f', 'credit', 2000, 'Income', 'Salary'),
    ]
    const drawn = buildSankeyData(rows, {}).nodes
      .filter((n) => n.id.startsWith('cat:') && n.id !== 'cat:Savings')
      .map((n) => [n.label, n.value])
    const listed = [...spendingByCategory(rows, {})].filter(([, amount]) => amount > 0)
    expect(listed).toEqual(drawn)
  })
})

describe('monthKey', () => {
  it('gives the local year and month', () => {
    expect(monthKey(new Date(2024, 0, 31))).toBe('2024-01')
    expect(monthKey(new Date(2024, 11, 1))).toBe('2024-12')
  })
})

describe('localIso', () => {
  it('gives the local date', () => {
    expect(localIso(new Date(2024, 1, 9, 23, 30))).toBe('2024-02-09')
  })
})

describe('dataRange', () => {
  it("moves the viewed range's start up to the data, and leaves its end", () => {
    expect(dataRange({ start: '2023-12-01', end: '2024-11-30' }, '2024-09-09', '2024-12-08')).toEqual({ start: '2024-09-09', end: '2024-11-30' })
    expect(dataRange({ start: '2024-12-01', end: '2024-12-31' }, '2024-09-09', '2024-12-08')).toEqual({ start: '2024-12-01', end: '2024-12-31' })
    expect(dataRange({ start: '', end: '' }, '2024-09-09', '2024-12-08')).toEqual({ start: '2024-09-09', end: '2024-12-08' })
  })

  it('gives null for a range holding no data', () => {
    expect(dataRange({ start: '2025-01-01', end: '2025-01-31' }, '2024-09-09', '2024-12-08')).toBeNull()
    expect(dataRange({ start: '2024-01-01', end: '2024-01-31' }, '2024-09-09', '2024-12-08')).toBeNull()
    expect(dataRange({ start: '2024-10-01', end: '2024-10-31' }, '', '')).toBeNull()
  })
})
