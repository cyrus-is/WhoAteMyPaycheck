import { afterEach, describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { act, renderHook } from '@testing-library/react'
import { useChartClicks } from './useChartClicks'
import type { ChartPick } from '../lib/sankey'

type Tab = 'transactions' | 'bills' | 'budget'

/** The clicks, with the pick they set, the tab open, and the node open given */
function renderClicks(expanded: string | null, first: ChartPick | null = null) {
  const toggle = vi.fn()
  const hook = renderHook(({ open }) => {
    const [picked, pick] = useState<ChartPick | null>(first)
    const [tab, setTab] = useState<Tab>('budget')
    return { picked, tab, ...useChartClicks(open, toggle, pick, setTab) }
  }, { initialProps: { open: expanded } })
  return { ...hook, toggle }
}

const SCROLLS = ['scrollIntoView', 'scrollTo', 'scrollBy'] as const

/** Every scroll asked of the page or an element, as jsdom has none of its own */
function noteScrolls() {
  const scrolled = vi.fn()
  for (const method of SCROLLS) Object.defineProperty(Element.prototype, method, { configurable: true, value: scrolled })
  vi.spyOn(window, 'scrollTo').mockImplementation(scrolled)
  vi.spyOn(window, 'scrollBy').mockImplementation(scrolled)
  return scrolled
}

afterEach(() => {
  vi.restoreAllMocks()
  for (const method of SCROLLS) Reflect.deleteProperty(Element.prototype, method)
})

describe('useChartClicks', () => {
  it('lists a flow or node clicked and opens the Transactions tab', () => {
    const { result, toggle } = renderClicks(null)
    act(() => result.current.select({ source: 'income:Salary', target: 'hub:income' }))
    expect(result.current.picked).toEqual({ source: 'income:Salary', target: 'hub:income' })
    expect(result.current.tab).toBe('transactions')
    expect(toggle).not.toHaveBeenCalled()
  })

  it('lists a category as it opens it, in the Transactions tab', () => {
    const { result, toggle } = renderClicks(null, { source: 'income:Salary', target: 'hub:income' })
    act(() => result.current.open('cat:Dining'))
    expect(toggle).toHaveBeenLastCalledWith('cat:Dining')
    expect(result.current.picked).toEqual({ source: 'cat:Dining' })
    expect(result.current.tab).toBe('transactions')
  })

  it('never scrolls the page, whatever is clicked', () => {
    const scrolled = noteScrolls()
    const { result, rerender } = renderClicks(null)
    act(() => result.current.select({ source: 'income:Salary', target: 'hub:income' }))
    act(() => result.current.select({ source: 'sub:Dining/Coffee Shop' }))
    act(() => result.current.open('cat:Dining'))
    rerender({ open: 'cat:Dining' })
    act(() => result.current.open('cat:Dining'))
    expect(scrolled).not.toHaveBeenCalled()
  })

  it("drops the list as it closes the category, if it is still the category's or a part's", () => {
    for (const pick of [{ source: 'cat:Dining' }, { source: 'sub:Dining/Coffee Shop' }, { source: 'cat:Dining', target: 'sub:Dining/Coffee Shop' }]) {
      const { result, toggle } = renderClicks('cat:Dining', pick)
      act(() => result.current.open('cat:Dining'))
      expect(toggle).toHaveBeenLastCalledWith('cat:Dining')
      expect(result.current.picked).toBeNull()
      // The tab is left as it is
      expect(result.current.tab).toBe('budget')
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
