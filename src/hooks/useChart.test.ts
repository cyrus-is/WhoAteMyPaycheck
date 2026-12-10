import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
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
    return useChart({ loaded, rows: shown, overrides: {}, lens, hidden, tax })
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

  it('counts what came in and went out the same in every view, and before any category is hidden', () => {
    const taxResults: TaxResult[] = rows.map((row) => ({ id: row.id, taxArea: row.id === 'shop' ? 'schedule-c' : 'non-deductible', ambiguous: false }))
    const views: Options[] = [{}, { hidden: new Set(['Shopping', 'Uncategorized']) }, { lens: 'essentials' }, { lens: 'tax-us', taxResults }]
    for (const view of views) {
      const chart = renderChart(view)
      // Pay in; groceries, gadgets less their refund, dinner and the row not sorted yet out; the transfer in neither
      expect(chart.totals).toMatchObject({ cameIn: 3000, wentOut: 320 })
    }
    // The chart with categories hidden draws less, but the totals are what's in view
    const hiding = renderChart(views[1])
    expect(hiding.data!.totalExpenses).toBe(230)
    expect(hiding.data!.totalIncome).toBe(hiding.totals.cameIn)
    // Each view draws what the totals count
    for (const view of [views[0], views[2], views[3]]) {
      const chart = renderChart(view)
      expect([chart.data!.totalIncome, chart.data!.totalExpenses]).toEqual([chart.totals.cameIn, chart.totals.wentOut])
    }
  })

  it("isn't rebuilt when the page renders again with the same rows and answers", () => {
    const taxResults: TaxResult[] = [{ id: 'shop', taxArea: 'schedule-c', ambiguous: false }]
    const taxOverrides = {}
    const overrides = {}
    const hidden = new Set<string>()
    for (const lens of ['spending', 'essentials', 'tax-us'] as const) {
      // A new tax object each render, as useTaxLens returns, holding the same answers and picks
      const { result, rerender } = renderHook(() =>
        useChart({ loaded: true, rows, overrides, lens, hidden, tax: { taxResults, taxOverrides } }),
      )
      const first = result.current
      rerender()
      expect(result.current.data).toBe(first.data)
      expect(result.current.spendingCategories).toBe(first.spendingCategories)
      expect(result.current.totals).toBe(first.totals)
    }
  })

  describe('opening a category', () => {
    const NO_TAX = { taxResults: null, taxOverrides: {} }
    const overrides = {}
    const hidden = new Set<string>()
    const parts = (chart: { data: { nodes: { id: string; kind?: string }[] } | null }) =>
      chart.data!.nodes.filter((n) => n.kind === 'part').map((n) => n.id)
    // Each category of two parts, so each opens
    const rows = [
      tx('pay', 'ZQX PAYROLL', 3000, 'credit', 'Income', 'Payroll'),
      tx('groc', 'CORNER GROCER', 200, 'debit', 'Groceries', 'Supermarket'),
      tx('deli', 'CORNER DELI', 20, 'debit', 'Groceries', 'Specialty Food'),
      tx('shop', 'QWZX GADGET HUT', 120, 'debit', 'Shopping', 'Electronics'),
      tx('shirt', 'SHIRT SHED', 40, 'debit', 'Shopping', 'Clothing'),
    ]

    function renderOpenable(initial: { lens: LensId; rows: Transaction[] }) {
      return renderHook(({ lens, rows: shown }) => useChart({ loaded: true, rows: shown, overrides, lens, hidden, tax: NO_TAX }), {
        initialProps: initial,
      })
    }

    it('opens one node at a time into its parts, and closes it again', () => {
      const { result } = renderOpenable({ lens: 'spending', rows })
      expect(result.current.expanded).toBeNull()
      const toggle = result.current.toggle
      act(() => toggle('cat:Shopping'))
      expect(result.current.expanded).toBe('cat:Shopping')
      expect(parts(result.current)).toEqual(['sub:Shopping/Electronics', 'sub:Shopping/Clothing'])
      act(() => result.current.toggle('cat:Groceries'))
      expect(result.current.expanded).toBe('cat:Groceries')
      expect(parts(result.current)).toEqual(['sub:Groceries/Supermarket', 'sub:Groceries/Specialty Food'])
      act(() => result.current.toggle('cat:Groceries'))
      expect(result.current.expanded).toBeNull()
      expect(parts(result.current)).toEqual([])
      // The same toggle throughout, so the chart isn't redrawn for a new one
      expect(result.current.toggle).toBe(toggle)
    })

    it('closes it when the view changes, and keeps it closed on coming back', () => {
      const { result, rerender } = renderOpenable({ lens: 'spending', rows })
      act(() => result.current.toggle('cat:Groceries'))
      rerender({ lens: 'essentials', rows })
      expect(result.current.expanded).toBeNull()
      expect(parts(result.current)).toEqual([])
      rerender({ lens: 'spending', rows })
      expect(result.current.expanded).toBeNull()
    })

    it('gives Where it went with every category opened, the same as one opens and closes, and the chart picks are found in', () => {
      const { result } = renderOpenable({ lens: 'spending', rows })
      const split = result.current.split!
      expect(split.nodes.filter((n) => n.kind === 'part').map((n) => n.id)).toEqual([
        'sub:Groceries/Supermarket', 'sub:Groceries/Specialty Food', 'sub:Shopping/Electronics', 'sub:Shopping/Clothing',
      ])
      expect(result.current.drawn).toBe(split)
      act(() => result.current.toggle('cat:Shopping'))
      expect(result.current.split).toBe(split)
      // None in the other views, where the picks are found in the chart drawn
      const { result: grouped } = renderOpenable({ lens: 'essentials', rows })
      expect(grouped.current.split).toBeNull()
      expect(grouped.current.drawn).toBe(grouped.current.data)
    })

    it("closes it once the chart doesn't have it, or it has only one part, and keeps it closed when it's back", () => {
      for (const gone of [['shop', 'shirt'], ['shop']]) {
        const { result, rerender } = renderOpenable({ lens: 'spending', rows })
        act(() => result.current.toggle('cat:Shopping'))
        rerender({ lens: 'spending', rows: rows.filter((tx) => !gone.includes(tx.id)) })
        expect(result.current.expanded).toBeNull()
        expect(parts(result.current)).toEqual([])
        rerender({ lens: 'spending', rows })
        expect(result.current.expanded).toBeNull()
        expect(parts(result.current)).toEqual([])
      }
    })
  })

  it('has no chart with no rows loaded, and an empty one with none in view', () => {
    const none = renderChart({ loaded: false, rows: [] })
    expect(none).toMatchObject({ data: null, split: null, drawn: null, empty: false, spendingCategories: [], expanded: null })
    const empty = renderChart({ rows: [] })
    expect(empty.empty).toBe(true)
    expect(empty.spendingCategories).toEqual([])
  })
})
