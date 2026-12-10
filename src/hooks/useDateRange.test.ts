import { describe, it, expect } from 'vitest'
import { useState } from 'react'
import { act, renderHook } from '@testing-library/react'
import { useDateRange } from './useDateRange'
import type { Transaction } from '../lib/types'

function tx(id: string, date: Date): Transaction {
  return { id, date, description: 'CORNER GROCER', amount: 10, type: 'debit', category: 'Groceries', subcategory: 'Supermarket', sourceFile: 'a.csv' }
}

const amex = [tx('a1', new Date(2024, 0, 4)), tx('a2', new Date(2024, 11, 27))]
const checking = [tx('c1', new Date(2024, 0, 1)), tx('c2', new Date(2024, 11, 31))]

function renderRange(initial: Transaction[]) {
  return renderHook(({ all }) => useDateRange(all), { initialProps: { all: initial } })
}

describe('useDateRange', () => {
  it('has no range and no days until there are rows, then shows all of them', () => {
    const { result, rerender } = renderRange([])
    expect(result.current).toMatchObject({ range: { start: '', end: '' }, minDate: '', maxDate: '' })

    rerender({ all: amex })
    expect(result.current).toMatchObject({ range: { start: '2024-01-04', end: '2024-12-27' }, minDate: '2024-01-04', maxDate: '2024-12-27' })
  })

  it('keeps All time following the data as files are added and removed', () => {
    const { result, rerender } = renderRange(amex)
    rerender({ all: [...amex, ...checking] })
    expect(result.current.range).toEqual({ start: '2024-01-01', end: '2024-12-31' })
    rerender({ all: amex })
    expect(result.current.range).toEqual({ start: '2024-01-04', end: '2024-12-27' })
  })

  it('keeps a range the user chose as files are added', () => {
    const { result, rerender } = renderRange(amex)
    act(() => result.current.setRange({ start: '2024-03-01', end: '2024-03-31' }))
    rerender({ all: [...amex, ...checking] })
    expect(result.current.range).toEqual({ start: '2024-03-01', end: '2024-03-31' })
    expect(result.current.maxDate).toBe('2024-12-31')
  })

  it('puts days typed the wrong way round in order, keeping them as typed for the fields', () => {
    const { result } = renderRange(amex)
    act(() => result.current.setRange({ start: '2024-06-30', end: '2024-03-01' }))
    expect(result.current.range).toEqual({ start: '2024-03-01', end: '2024-06-30' })
    expect(result.current.typed).toEqual({ start: '2024-06-30', end: '2024-03-01' })

    act(() => result.current.setRange({ start: '2024-03-01', end: '2024-06-30' }))
    expect(result.current.range).toBe(result.current.typed)
  })

  it('clears the range with the data, and starts from the full span of the next', () => {
    // As App clears both at once, for a visit forgotten or the sample put away
    const { result } = renderHook(() => {
      const [all, setAll] = useState(amex)
      return { ...useDateRange(all), setAll }
    })
    act(() => result.current.setRange({ start: '2024-03-01', end: '2024-03-31' }))
    act(() => {
      result.current.clear()
      result.current.setAll([])
    })
    expect(result.current).toMatchObject({ range: { start: '', end: '' }, minDate: '', maxDate: '' })

    act(() => result.current.setAll(checking))
    expect(result.current.range).toEqual({ start: '2024-01-01', end: '2024-12-31' })
  })

  it('goes back to all of the data when cleared while it is still loaded', () => {
    const { result } = renderRange(amex)
    act(() => result.current.setRange({ start: '2024-03-01', end: '2024-03-31' }))
    act(() => result.current.clear())
    expect(result.current.range).toEqual({ start: '2024-01-04', end: '2024-12-27' })
  })
})
