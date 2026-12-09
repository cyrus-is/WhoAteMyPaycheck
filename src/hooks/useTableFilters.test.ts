import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useTableFilters } from './useTableFilters'
import { buildSankeyData } from '../lib/sankey'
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
    act(() => result.current.pick({ source: 'spending', target: 'cat:Dining' }))
    expect(result.current.flow?.label).toBe('Dining')
    act(() => result.current.setSearch('fuel'))
    expect(result.current.shown).toEqual([])

    act(() => result.current.clear())
    expect(result.current.search).toBe('')
    expect(result.current.flow).toBeNull()
    expect(result.current.shown).toBe(rows)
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
})
