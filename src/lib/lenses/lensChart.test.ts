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
    expect(spending(lensChart('spending', rows, {}, NOTHING_HIDDEN, NO_TAX, 'simple')))
      .toEqual({ Groceries: 200, Shopping: 75, Dining: 30, Uncategorized: 15 })
    const hidden = lensChart('spending', rows, {}, new Set(['Shopping', 'Uncategorized']), NO_TAX, 'simple')
    expect(spending(hidden)).toEqual({ Groceries: 200, Dining: 30 })
    expect(hidden.totalExpenses).toBe(230)
  })

  it('adds the subcategories in detailed mode', () => {
    const chart = lensChart('spending', rows, {}, NOTHING_HIDDEN, NO_TAX, 'detailed')
    expect(chart.nodes.map((n) => n.id)).toContain('sub:Groceries/Misc')
  })

  it('draws the Essentials groups from every row, hidden or not, with the same totals', () => {
    const chart = lensChart('essentials', rows, {}, new Set(['Groceries']), NO_TAX, 'detailed')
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
    const chart = lensChart('tax-us', rows, {}, NOTHING_HIDDEN, { results, picks: { groc: 'hsa-medical' } }, 'simple')
    expect(spending(chart)).toEqual({ 'Business Expenses': 105, 'Medical / HSA': 200, 'Itemized Deductions': 15 })
    expect(chart.nodes.find((n) => n.id === 'cat:Business Expenses')?.color).toBe('#b794f4')
    expect(chart).toMatchObject({ totalDeductible: 320, totalNonDeductible: 0, totalIncome: 3000, totalExpenses: 320 })
  })

  it('draws the categories in the tax view until it has answers', () => {
    const chart = lensChart('tax-us', rows, {}, new Set(['Groceries']), NO_TAX, 'simple')
    expect(spending(chart)).toEqual({ Groceries: 200, Shopping: 75, Dining: 30, Uncategorized: 15 })
    expect(chart.totalDeductible).toBeUndefined()
  })
})
