import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useChart } from './useChart'
import { useTaxLens } from './useTaxLens'
import type { Transaction } from '../lib/types'
import type { LensId, TaxResult } from '../lib/lenses/types'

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

interface Options {
  lens?: LensId
  hidden?: Set<string>
  rows?: Transaction[]
  loaded?: boolean
  taxResults?: TaxResult[] | null
}

function renderChart({ lens = 'spending', hidden = new Set(), rows: shown = rows, loaded = true, taxResults = null }: Options = {}) {
  return renderHook(() => {
    const tax = useTaxLens({ taxResults, taxOverrides: {} })
    return useChart({ loaded, rows: shown, overrides: {}, lens, hidden, tax, mode: 'simple' })
  }).result.current
}

const categoryNodes = (chart: ReturnType<typeof renderChart>) =>
  Object.fromEntries(chart.data!.nodes.filter((n) => n.id.startsWith('cat:')).map((n) => [n.id.slice(4), n.value]))

describe('useChart', () => {
  it('draws the spending in view, and lists its categories with their totals, net of refunds, in its order', () => {
    const chart = renderChart()
    expect(chart.empty).toBe(false)
    expect(categoryNodes(chart)).toEqual({ Groceries: 200, Shopping: 75, Dining: 30, Uncategorized: 15 })
    expect(chart.spendingCategories).toEqual([
      { name: 'Groceries', amount: 200 }, { name: 'Shopping', amount: 75 },
      { name: 'Dining', amount: 30 }, { name: 'Uncategorized', amount: 15 },
    ])
  })

  it('leaves a hidden category out of the chart, and still lists it', () => {
    const chart = renderChart({ hidden: new Set(['Shopping', 'Uncategorized']) })
    expect(categoryNodes(chart)).not.toHaveProperty('Shopping')
    expect(categoryNodes(chart)).not.toHaveProperty('Uncategorized')
    expect(chart.spendingCategories.map((c) => c.name)).toEqual(['Groceries', 'Shopping', 'Dining', 'Uncategorized'])
  })

  it('draws the Essentials groups, leaves unsorted rows as they are, and lists no categories', () => {
    const chart = renderChart({ lens: 'essentials', hidden: new Set(['Groceries']) })
    // Hiding is the spending chart's: the groups keep every row. The Shopping refund nets against its group
    expect(categoryNodes(chart)).toEqual({ 'Variable Essential': 200, Discretionary: 75, 'Easy Cut': 30, Uncategorized: 15 })
    expect(chart.spendingCategories).toEqual([])
    // What came in and went out is the spending chart's
    const where = renderChart()
    expect([chart.data!.totalIncome, chart.data!.totalExpenses]).toEqual([where.data!.totalIncome, where.data!.totalExpenses])
  })

  it('draws the tax areas by name, and sums what is deductible', () => {
    const taxResults: TaxResult[] = [
      { id: 'groc', taxArea: 'non-deductible', ambiguous: false },
      { id: 'shop', taxArea: 'schedule-c', ambiguous: false },
      { id: 'refund', taxArea: 'schedule-c', ambiguous: false },
      { id: 'dine', taxArea: 'schedule-c', ambiguous: false },
      { id: 'odd', taxArea: 'schedule-a', ambiguous: false },
    ]
    const chart = renderChart({ lens: 'tax-us', taxResults })
    // The refund nets against Business Expenses: it isn't money in
    expect(categoryNodes(chart)).toEqual({ Personal: 200, 'Business Expenses': 105, 'Itemized Deductions': 15 })
    expect(chart.data).toMatchObject({ totalDeductible: 120, totalNonDeductible: 200, totalIncome: 3000, totalExpenses: 320 })
  })

  it("isn't rebuilt when the page renders again with the same rows and answers", () => {
    const taxResults: TaxResult[] = [{ id: 'shop', taxArea: 'schedule-c', ambiguous: false }]
    const taxOverrides = {}
    const overrides = {}
    const hidden = new Set<string>()
    for (const lens of ['spending', 'essentials', 'tax-us'] as const) {
      // A new tax object each render, as useTaxLens returns, holding the same answers and picks
      const { result, rerender } = renderHook(() =>
        useChart({ loaded: true, rows, overrides, lens, hidden, tax: { taxResults, taxOverrides }, mode: 'simple' }),
      )
      const first = result.current
      rerender()
      expect(result.current.data).toBe(first.data)
      expect(result.current.spendingCategories).toBe(first.spendingCategories)
    }
  })

  it('has no chart with no rows loaded, and an empty one with none in view', () => {
    expect(renderChart({ loaded: false, rows: [] })).toEqual({ data: null, empty: false, spendingCategories: [] })
    const none = renderChart({ rows: [] })
    expect(none.empty).toBe(true)
    expect(none.spendingCategories).toEqual([])
  })
})
