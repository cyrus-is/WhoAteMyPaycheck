import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useTableFilters } from './useTableFilters'
import { buildSankeyData } from '../lib/sankey'
import { unsortedSummary } from '../lib/unsorted'
import type { Transaction } from '../lib/types'

function tx(id: string, description: string, category: string): Transaction {
  return { id, date: new Date(2024, 0, 1), description, amount: 10, type: 'debit', category, subcategory: 'Misc', sourceFile: 'a.csv' }
}

const rows = [tx('a', 'CORNER BAKERY', 'Dining'), tx('b', 'FUEL STOP', 'Transport')]
const ids = (found: Transaction[]) => found.map((t) => t.id)

function renderFilters(initial: Transaction[]) {
  return renderHook(({ rows }) => useTableFilters(rows, {}, buildSankeyData(rows, {})), { initialProps: { rows: initial } })
}

describe('useTableFilters', () => {
  it('lists what the chart now draws for the node clicked, and drops it once the chart no longer has it', () => {
    const more = [...rows, tx('c', 'NOODLE BAR', 'Dining')]
    const { result, rerender } = renderFilters(rows)
    act(() => result.current.pick({ source: 'cat:Dining' }))
    expect(result.current.flow?.label).toBe('Dining')
    expect(ids(result.current.shown)).toEqual(['a'])

    rerender({ rows: more })
    expect(ids(result.current.shown)).toEqual(['a', 'c'])

    // Dropped, not hidden: a chart with Dining again doesn't bring it back
    rerender({ rows: [rows[1]] })
    expect(result.current.flow).toBeNull()
    rerender({ rows: more })
    expect(result.current.flow).toBeNull()
    expect(result.current.shown).toHaveLength(3)
  })

  it('applies the search and category with a clicked flow, and clears all three', () => {
    const { result } = renderFilters(rows)
    // Nothing came in: the middle node is what went out
    act(() => result.current.pick({ source: 'hub:out', target: 'cat:Dining' }))
    expect(result.current.flow?.label).toBe('Dining')
    act(() => result.current.setSearch('fuel'))
    expect(result.current.shown).toEqual([])

    act(() => result.current.clear())
    expect(result.current.search).toBe('')
    expect(result.current.flow).toBeNull()
    expect(result.current.shown).toBe(rows)
  })

  it('drops a pick of the middle node once a correction turns it from what came in to what went out', () => {
    const pay: Transaction = { ...tx('p', 'PAYROLL', 'Income'), type: 'credit', amount: 50 }
    const shown = [pay, ...rows]
    const { result, rerender } = renderHook(
      ({ overrides }) => useTableFilters(shown, overrides, buildSankeyData(shown, overrides)),
      { initialProps: { overrides: {} as Record<string, string> } },
    )
    act(() => result.current.pick({ source: 'hub:income' }))
    expect(result.current.flow).toEqual({ label: 'Income', transactionIds: ['p'] })
    rerender({ overrides: { p: 'Transfer' } })
    expect(result.current.flow).toBeNull()
    expect(result.current.shown).toBe(shown)
  })

  it('still offers the chosen category when no row shows under it any more', () => {
    const { result, rerender } = renderHook(({ overrides }) => useTableFilters(rows, overrides, null), {
      initialProps: { overrides: {} as Record<string, string> },
    })
    act(() => result.current.setCategory('Dining'))
    rerender({ overrides: { a: 'Shopping' } })
    expect(result.current.categories).toEqual(['Shopping', 'Transport', 'Dining'])
    expect(result.current.shown).toEqual([])
  })

  it("lists only the purchases not sorted yet, counted as the Not sorted yet line counts them, and clears it", () => {
    const unsorted = [...rows, { ...tx('u', 'QWZX PET SPA', 'Other'), subcategory: '' }, { ...tx('v', 'QWZX KIOSK', 'Other'), subcategory: '' }]
    const { result, rerender } = renderHook(({ overrides }) => useTableFilters(unsorted, overrides, null), {
      initialProps: { overrides: {} as Record<string, string> },
    })
    expect(result.current.unsortedCount).toBe(unsortedSummary(unsorted, {}).count)
    expect(result.current.unsortedCount).toBe(2)
    act(() => result.current.setUnsorted(true))
    expect(ids(result.current.shown)).toEqual(['u', 'v'])

    // A row sorted from the list leaves the count, but stays listed, with its Undo, until a filter changes
    rerender({ overrides: { u: 'Health' } })
    expect(ids(result.current.shown)).toEqual(['u', 'v'])
    expect(result.current.unsortedCount).toBe(1)
    act(() => result.current.setSearch('qwzx'))
    expect(ids(result.current.shown)).toEqual(['v'])

    act(() => result.current.clear())
    expect(result.current.unsorted).toBe(false)
    expect(result.current.shown).toBe(unsorted)
  })

  it("holds a row sorted while the category Not sorted yet is listed, but not one turned out of another category", () => {
    const unsorted = [...rows, { ...tx('u', 'QWZX PET SPA', 'Other'), subcategory: '' }]
    const { result, rerender } = renderHook(({ overrides }) => useTableFilters(unsorted, overrides, null), {
      initialProps: { overrides: {} as Record<string, string> },
    })
    act(() => result.current.setCategory('Uncategorized'))
    rerender({ overrides: { u: 'Health' } })
    expect(ids(result.current.shown)).toEqual(['u'])
    // Turned off and on again, the filter lists afresh
    act(() => result.current.setCategory(''))
    act(() => result.current.setCategory('Uncategorized'))
    expect(result.current.shown).toEqual([])

    act(() => result.current.setCategory('Dining'))
    rerender({ overrides: { u: 'Health', a: 'Shopping' } })
    expect(result.current.shown).toEqual([])
  })

  it('counts and lists no rows of $0.00, which move no money to sort, nor offers Not sorted yet for them', () => {
    const holds = [...rows, { ...tx('y', 'QWZX HOLD', 'Other'), subcategory: '', amount: 0 }, { ...tx('z', 'QWZX FEE', 'Other'), subcategory: '', amount: 0 }]
    const { result } = renderFilters(holds)
    expect(result.current.unsortedCount).toBe(0)
    expect(unsortedSummary(holds, {}).count).toBe(0)
    expect(result.current.categories).not.toContain('Uncategorized')
    act(() => result.current.setUnsorted(true))
    expect(result.current.shown).toEqual([])
    // Listed under the app's category instead
    act(() => result.current.setUnsorted(false))
    act(() => result.current.setCategory('Other'))
    expect(ids(result.current.shown)).toEqual(['y', 'z'])
  })
})
