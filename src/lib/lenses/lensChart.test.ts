import { describe, it, expect } from 'vitest'
import { lensChart } from './lensChart'
import type { TaxAnswers } from './lensChart'
import type { SankeyData } from '../sankey'
import type { Transaction } from '../types'
import type { TaxResult } from './types'

function tx(id: string, description: string, amount: number, type: Transaction['type'], category: string, subcategory = 'Misc'): Transaction {
  return { id, date: new Date(2024, 2, 5), description, amount, type, category, subcategory, sourceFile: 'a.csv' }
}

const rows = [
  tx('pay', 'ZQX PAYROLL', 3000, 'credit', 'Income', 'Payroll'),
  tx('groc', 'CORNER GROCER', 200, 'debit', 'Groceries'),
  tx('shop', 'QWZX GADGET HUT', 120, 'debit', 'Shopping'),
  tx('refund', 'QWZX GADGET HUT', 45, 'credit', 'Shopping'),
  tx('dine', 'NOODLE BAR', 30, 'debit', 'Dining'),
  tx('odd', 'PLRV KJX 22', 15, 'debit', 'Other', ''),
  tx('move', 'TRANSFER TO SAVINGS', 500, 'debit', 'Transfer'),
]

const NO_TAX: TaxAnswers = { results: null, picks: {} }
const NOTHING_HIDDEN = new Set<string>()

/** The spending nodes, by name, with their totals */
const spending = (chart: SankeyData) =>
  Object.fromEntries(chart.nodes.filter((n) => n.kind === 'category' || n.kind === 'unsorted').map((n) => [n.id.slice(4), n.value]))

describe('lensChart', () => {
  it('draws the spending categories, less those hidden', () => {
    expect(spending(lensChart('spending', rows, {}, NOTHING_HIDDEN, NO_TAX)))
      .toEqual({ Groceries: 200, Shopping: 75, Dining: 30, Uncategorized: 15 })
    const hidden = lensChart('spending', rows, {}, new Set(['Shopping', 'Uncategorized']), NO_TAX)
    expect(spending(hidden)).toEqual({ Groceries: 200, Dining: 30 })
    expect(hidden.totalExpenses).toBe(230)
  })

  it('hides only spending: money in not sorted yet still came in, in every view', () => {
    const withCredit = [...rows, tx('odd-in', 'QXJ DEPOSIT 7', 50, 'credit', 'Income', '')]
    const hidden = new Set(['Uncategorized'])
    for (const lens of ['spending', 'essentials', 'tax-us'] as const) {
      const shown = lensChart(lens, withCredit, {}, NOTHING_HIDDEN, NO_TAX)
      const hiding = lensChart(lens, withCredit, {}, hidden, NO_TAX)
      expect(hiding.totalIncome).toBe(3050)
      expect(hiding.nodes.filter((n) => n.kind === 'source')).toEqual(shown.nodes.filter((n) => n.kind === 'source'))
    }
    const hiding = lensChart('spending', withCredit, {}, hidden, NO_TAX)
    expect(spending(hiding)).toEqual({ Groceries: 200, Shopping: 75, Dining: 30 })
    expect(hiding.nodes.find((n) => n.id === 'leftover')?.value).toBe(3050 - 305)
    // A hidden category's refunds go with it
    expect(spending(lensChart('spending', rows, {}, new Set(['Shopping']), NO_TAX))).not.toHaveProperty('Shopping')
    expect(lensChart('spending', rows, {}, new Set(['Shopping']), NO_TAX).totalIncome).toBe(3000)
  })

  it('opens the node given into its parts, in each view', () => {
    const parts = (chart: SankeyData) => chart.nodes.filter((n) => n.kind === 'part').map((n) => [n.id, n.value])
    const more = [
      ...rows.map((row) => (row.id === 'groc' ? { ...row, subcategory: 'Supermarket' } : row)),
      tx('deli', 'CORNER DELI', 20, 'debit', 'Groceries', 'Specialty Food'),
      tx('film', 'MOVIE HOUSE', 12, 'debit', 'Entertainment'),
    ]
    expect(parts(lensChart('spending', more, {}, NOTHING_HIDDEN, NO_TAX, { expand: 'cat:Groceries' })))
      .toEqual([['sub:Groceries/Supermarket', 200], ['sub:Groceries/Specialty Food', 20]])
    expect(parts(lensChart('essentials', more, {}, NOTHING_HIDDEN, NO_TAX, { expand: 'cat:Easy Cut' })))
      .toEqual([['sub:Easy Cut/Dining', 30], ['sub:Easy Cut/Entertainment', 12]])
    const results: TaxResult[] = [{ id: 'shop', taxArea: 'schedule-c', ambiguous: false }, { id: 'dine', taxArea: 'schedule-c', ambiguous: false }]
    const tax = lensChart('tax-us', rows, {}, NOTHING_HIDDEN, { results, picks: {} }, { expand: 'cat:Business Expenses' })
    // The Shopping refund goes with its purchase
    expect(parts(tax)).toEqual([['sub:Business Expenses/Shopping', 75], ['sub:Business Expenses/Dining', 30]])
    // The parts aren't counted again in what's deductible
    expect(tax.totalDeductible).toBe(105)
  })

  it('opens every category at once in Where it went, the hidden ones gone with their parts', () => {
    const more = [
      ...rows.map((row) => (row.id === 'groc' ? { ...row, subcategory: 'Supermarket' } : row)),
      tx('deli', 'CORNER DELI', 20, 'debit', 'Groceries', 'Specialty Food'),
      tx('bar', 'CORNER BAR', 9, 'debit', 'Dining', 'Bar'),
    ]
    const parts = (chart: SankeyData) => chart.nodes.filter((n) => n.kind === 'part').map((n) => n.id)
    const all = lensChart('spending', more, {}, NOTHING_HIDDEN, NO_TAX, { split: true })
    expect(parts(all)).toEqual(expect.arrayContaining(['sub:Groceries/Supermarket', 'sub:Groceries/Specialty Food', 'sub:Dining/Bar']))
    const hiding = lensChart('spending', more, {}, new Set(['Groceries']), NO_TAX, { split: true })
    expect(parts(hiding).some((id) => id.startsWith('sub:Groceries/'))).toBe(false)
    expect(parts(hiding)).toContain('sub:Dining/Bar')
    // The other views open only the one given
    expect(parts(lensChart('essentials', more, {}, NOTHING_HIDDEN, NO_TAX))).toEqual([])
  })

  it('draws the Essentials groups from every row, hidden or not, with the same totals', () => {
    const chart = lensChart('essentials', rows, {}, new Set(['Groceries']), NO_TAX)
    expect(spending(chart)).toEqual({ 'Variable Essential': 200, Discretionary: 75, 'Easy Cut': 30, Uncategorized: 15 })
    expect(chart.nodes.find((n) => n.id === 'cat:Discretionary')?.color).toBe('#b794f4')
    expect(chart.nodes.some((n) => n.id.startsWith('sub:'))).toBe(false)
    expect([chart.totalIncome, chart.totalExpenses]).toEqual([3000, 320])
  })

  it('draws the tax areas by name and color, and sums what is deductible', () => {
    const results: TaxResult[] = [
      { id: 'groc', taxArea: 'non-deductible', ambiguous: false },
      { id: 'shop', taxArea: 'schedule-c', ambiguous: false },
      { id: 'refund', taxArea: 'schedule-c', ambiguous: false },
      { id: 'dine', taxArea: 'schedule-c', ambiguous: false },
      { id: 'odd', taxArea: 'schedule-a', ambiguous: false },
    ]
    const chart = lensChart('tax-us', rows, {}, NOTHING_HIDDEN, { results, picks: { groc: 'hsa-medical' } })
    expect(spending(chart)).toEqual({ 'Business Expenses': 105, 'Medical / HSA': 200, 'Itemized Deductions': 15 })
    expect(chart.nodes.find((n) => n.id === 'cat:Business Expenses')?.color).toBe('#b794f4')
    expect(chart).toMatchObject({ totalDeductible: 320, totalNonDeductible: 0, totalIncome: 3000, totalExpenses: 320 })
  })

  it('draws the categories in the tax view until it has answers', () => {
    const chart = lensChart('tax-us', rows, {}, new Set(['Groceries']), NO_TAX)
    expect(spending(chart)).toEqual({ Groceries: 200, Shopping: 75, Dining: 30, Uncategorized: 15 })
    expect(chart.totalDeductible).toBeUndefined()
  })
})
