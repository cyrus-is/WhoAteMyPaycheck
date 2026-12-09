import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useTableFilters } from './useTableFilters'
import type { Transaction } from '../lib/types'

function tx(id: string, description: string, category: string): Transaction {
  return { id, date: new Date(2024, 0, 1), description, amount: 10, type: 'debit', category, subcategory: 'Misc', sourceFile: 'a.csv' }
}

const rows = [tx('a', 'CORNER BAKERY', 'Dining'), tx('b', 'FUEL STOP', 'Transport')]

describe('useTableFilters', () => {
  it('drops a clicked flow once the chart shows another view, and keeps the search', () => {
    const { result, rerender } = renderHook(({ view }) => useTableFilters(rows, {}, view), {
      initialProps: { view: 'all time' },
    })
    act(() => result.current.pick({ label: 'Dining', transactionIds: ['a'] }))
    expect(result.current.flow?.label).toBe('Dining')
    expect(result.current.shown.map((t) => t.id)).toEqual(['a'])

    act(() => result.current.setSearch('fuel'))
    expect(result.current.shown).toEqual([])

    rerender({ view: 'last month' })
    expect(result.current.flow).toBeNull()
    expect(result.current.shown.map((t) => t.id)).toEqual(['b'])

    act(() => result.current.clear())
    expect(result.current.search).toBe('')
    expect(result.current.shown).toBe(rows)
  })

  it('still offers the chosen category when no row shows under it any more', () => {
    const { result, rerender } = renderHook(({ overrides }) => useTableFilters(rows, overrides, 'v'), {
      initialProps: { overrides: {} as Record<string, string> },
    })
    act(() => result.current.setCategory('Dining'))
    rerender({ overrides: { a: 'Shopping' } })
    expect(result.current.categories).toEqual(['Shopping', 'Transport', 'Dining'])
    expect(result.current.shown).toEqual([])
  })
})
