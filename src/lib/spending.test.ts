import { describe, it, expect } from 'vitest'
import { spendingAmount, spendingByCategory, monthKey, localIso, dataRange, isIncome, flowTotals, inChartOrder, categoryChips, toCents } from './spending'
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
      .filter((n) => n.kind === 'category' || n.kind === 'unsorted')
      .map((n) => [n.id.slice(4), n.value])
    const listed = [...spendingByCategory(rows, {})].filter(([, amount]) => amount > 0)
    expect(new Map(listed)).toEqual(new Map(drawn as [string, number][]))
  })
})

describe('toCents', () => {
  it('rounds to the cent, and never to -0', () => {
    expect(toCents(0.1 + 0.2)).toBe(0.3)
    expect(toCents(30.3 - 10.1 - 20.2)).toBe(0)
    expect(Object.is(toCents(-0.001), 0)).toBe(true)
  })
})

describe('isIncome', () => {
  const credit = (category: string) => isIncome(tx('credit', 10), category)
  it('is a credit that is neither a transfer nor a refund', () => {
    expect(credit('Income')).toBe(true)
    expect(credit('Uncategorized')).toBe(true)
    expect(credit('Shopping')).toBe(false)
    expect(credit('Transfer')).toBe(false)
    expect(isIncome(tx('debit', 10), 'Income')).toBe(false)
  })
})

describe('flowTotals', () => {
  const row = (id: string, type: Transaction['type'], amount: number, category: string, subcategory = 'Misc'): Transaction =>
    ({ ...tx(type, amount), id, category, subcategory })

  it("counts what came in, and what went out from spendingByCategory's totals above $0", () => {
    const rows = [
      row('pay', 'credit', 2500, 'Income', 'Payroll'),
      row('odd-in', 'credit', 40, 'Income', ''),
      row('s', 'debit', 120, 'Shopping'),
      row('r', 'credit', 45, 'Shopping'),
      row('h', 'debit', 10, 'Health'),
      row('hr', 'credit', 25, 'Health'),
      row('u', 'debit', 12.5, 'Other', ''),
      row('t', 'debit', 800, 'Transfer'),
      row('ti', 'credit', 800, 'Transfer'),
    ]
    expect(flowTotals(rows, {})).toEqual({
      cameIn: 2540,
      wentOut: 87.5,
      byCategory: new Map([['Shopping', 75], ['Uncategorized', 12.5]]),
    })
    // A correction moves a row between them
    expect(flowTotals(rows, { 'odd-in': 'Shopping', t: 'Housing' })).toMatchObject({ cameIn: 2500, wentOut: 847.5 })
  })

  it('counts nothing for no rows', () => {
    expect(flowTotals([], {})).toEqual({ cameIn: 0, wentOut: 0, byCategory: new Map() })
  })
})

describe('inChartOrder', () => {
  it('puts the biggest first, then the rows not sorted yet, whatever their total', () => {
    const items: [string, number][] = [['Dining', 40], ['Uncategorized', 900], ['Housing', 1500], ['Travel', 40]]
    expect(inChartOrder(items, ([name]) => name, ([, amount]) => amount).map(([name]) => name))
      .toEqual(['Housing', 'Dining', 'Travel', 'Uncategorized'])
  })
})

describe('categoryChips', () => {
  const row = (id: string, type: Transaction['type'], amount: number, category: string, subcategory = 'Misc'): Transaction =>
    ({ ...tx(type, amount), id, category, subcategory })
  const rows = [
    row('pay', 'credit', 2500, 'Income', 'Payroll'),
    row('u', 'debit', 300, 'Other', ''),
    row('d', 'debit', 30, 'Dining'),
    row('s', 'debit', 120, 'Shopping'),
    row('r', 'credit', 120, 'Shopping'),
    row('g', 'debit', 75, 'Groceries'),
  ]

  it("lists the spending categories with the chart's totals, in its order, and not one refunds cancel", () => {
    expect(categoryChips(rows, {}, new Set())).toEqual([
      { name: 'Groceries', amount: 75 }, { name: 'Dining', amount: 30 }, { name: 'Uncategorized', amount: 300 },
    ])
  })

  it('still lists a hidden one refunds cancel, so it can be shown again', () => {
    expect(categoryChips(rows, {}, new Set(['Shopping'])).map((c) => c.name)).toEqual(['Groceries', 'Dining', 'Shopping', 'Uncategorized'])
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
