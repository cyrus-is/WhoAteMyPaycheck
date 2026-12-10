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
    return useChart({ loaded, rows: shown, overrides: {}, lens, hidden, tax, mode: 'simple', mergeThreshold: 0.02 })
  }).result.current
}

const categoryNodes = (chart: ReturnType<typeof renderChart>) =>
  Object.fromEntries(chart.data!.nodes.filter((n) => n.id.startsWith('cat:')).map((n) => [n.id.slice(4), n.value]))

describe('useChart', () => {
  it('draws the spending in view, and lists its categories with their totals, net of refunds', () => {
    const chart = renderChart()
    expect(chart.empty).toBe(false)
    expect(categoryNodes(chart)).toMatchObject({ Groceries: 200, Shopping: 75, Dining: 30, Uncategorized: 15 })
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
    // Hiding is the spending chart's: the groups keep every row
    expect(categoryNodes(chart)).toMatchObject({ 'Variable Essential': 200, 'Easy Cut': 30, Uncategorized: 15 })
    expect(chart.spendingCategories).toEqual([])
  })

  it('draws the tax areas by name, and sums what is deductible', () => {
    const taxResults: TaxResult[] = [
      { id: 'groc', taxArea: 'non-deductible', ambiguous: false },
      { id: 'shop', taxArea: 'schedule-c', ambiguous: false },
      { id: 'dine', taxArea: 'schedule-c', ambiguous: false },
      { id: 'odd', taxArea: 'schedule-a', ambiguous: false },
    ]
    const chart = renderChart({ lens: 'tax-us', taxResults })
    expect(categoryNodes(chart)).toMatchObject({ 'Business Expenses': 150, 'Itemized Deductions': 15 })
    expect(chart.data).toMatchObject({ totalDeductible: 165, totalNonDeductible: 200 })
  })

  it('has no chart with no rows loaded, and an empty one with none in view', () => {
    expect(renderChart({ loaded: false, rows: [] })).toEqual({ data: null, empty: false, spendingCategories: [] })
    const none = renderChart({ rows: [] })
    expect(none.empty).toBe(true)
    expect(none.spendingCategories).toEqual([])
  })
})
