import { describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { act, renderHook } from '@testing-library/react'
import { useChartClicks } from './useChartClicks'
import type { ChartPick } from '../lib/sankey'

/** The clicks, with the pick they set, a table to scroll to, and the node open given */
function renderClicks(expanded: string | null, first: ChartPick | null = null) {
  const toggle = vi.fn()
  const scrolled = vi.fn()
  const hook = renderHook(({ open }) => {
    const [picked, pick] = useState<ChartPick | null>(first)
    return { picked, ...useChartClicks(open, toggle, pick) }
  }, { initialProps: { open: expanded } })
  // The table the list is shown in
  Object.defineProperty(hook.result.current.tableRef, 'current', { value: { scrollIntoView: scrolled } })
  return { ...hook, toggle, scrolled }
}

describe('useChartClicks', () => {
  it('lists a flow or node clicked, and scrolls to the table', () => {
    const { result, scrolled, toggle } = renderClicks(null)
    act(() => result.current.select({ source: 'hub:income', target: 'cat:Dining' }))
    expect(result.current.picked).toEqual({ source: 'hub:income', target: 'cat:Dining' })
    expect(scrolled).toHaveBeenCalledTimes(1)
    expect(toggle).not.toHaveBeenCalled()
  })

  it('lists a category as it opens it, with no scroll, so its parts stay in view', () => {
    const { result, scrolled, toggle } = renderClicks(null, { source: 'income:Salary', target: 'hub:income' })
    act(() => result.current.open('cat:Dining'))
    expect(toggle).toHaveBeenLastCalledWith('cat:Dining')
    expect(result.current.picked).toEqual({ source: 'cat:Dining' })
    expect(scrolled).not.toHaveBeenCalled()
  })

  it("drops the list as it closes the category, if it is still the category's or a part's", () => {
    for (const pick of [{ source: 'cat:Dining' }, { source: 'sub:Dining/Coffee Shop' }, { source: 'cat:Dining', target: 'sub:Dining/Coffee Shop' }]) {
      const { result, toggle } = renderClicks('cat:Dining', pick)
      act(() => result.current.open('cat:Dining'))
      expect(toggle).toHaveBeenLastCalledWith('cat:Dining')
      expect(result.current.picked).toBeNull()
    }
    // Another's is kept
    const { result } = renderClicks('cat:Dining', { source: 'income:Salary', target: 'hub:income' })
    act(() => result.current.open('cat:Dining'))
    expect(result.current.picked).toEqual({ source: 'income:Salary', target: 'hub:income' })
  })

  it('lists another category as it opens it in place of the one open', () => {
    const { result } = renderClicks('cat:Dining', { source: 'sub:Dining/Coffee Shop' })
    act(() => result.current.open('cat:Housing'))
    expect(result.current.picked).toEqual({ source: 'cat:Housing' })
  })
})
