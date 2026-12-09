import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { Transaction } from '../lib/types'
import { usePeople } from './usePeople'

function tx(id: string, sourceFile: string, holder?: string): Transaction {
  return {
    id, date: new Date(2024, 0, 5), description: 'CORNER GROCER', amount: 10, type: 'debit', category: 'Groceries',
    subcategory: '', sourceFile, ...(holder ? { holder } : {}),
  }
}

describe('usePeople', () => {
  const rows = [tx('tx-1', 'card.csv', 'JANE DOE'), tx('tx-2', 'card.csv', 'JOHN DOE'), tx('tx-3', 'checking.csv')]
  const ids = (shown: Transaction[]) => shown.map((r) => r.id)

  it("shows the person chosen, or the rows with no one named, and everyone's when the choice names no one", () => {
    const { result } = renderHook(() => usePeople(rows))
    expect(result.current.people).toEqual(['JANE DOE', 'JOHN DOE'])
    act(() => result.current.choose('john doe'))
    expect(result.current.person).toBe('JOHN DOE')
    expect(ids(result.current.shown)).toEqual(['tx-2'])
    act(() => result.current.choose(''))
    expect(ids(result.current.shown)).toEqual(['tx-3'])

    // Naming the checking account leaves no rows without a name: the choice falls back to everyone
    act(() => result.current.name(result.current.holders[2], 'Shared'))
    expect(result.current.person).toBeNull()
    expect(ids(result.current.shown)).toEqual(['tx-1', 'tx-2', 'tx-3'])

    act(() => result.current.choose('JOHN DOE'))
    act(() => result.current.name(result.current.holders[1], 'Johnny'))
    expect(result.current.person).toBeNull()
  })

  it('applies no choice while fewer than two people are named', () => {
    const { result } = renderHook(() => usePeople(rows))
    act(() => result.current.choose('JANE DOE'))
    act(() => result.current.name(result.current.holders[1], ''))
    expect(result.current.people).toEqual(['JANE DOE'])
    expect(result.current.person).toBeNull()
    expect(result.current.shown).toBe(rows)
  })
})
