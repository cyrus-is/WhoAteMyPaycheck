import { describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { act, renderHook } from '@testing-library/react'
import { useChartClicks } from './useChartClicks'
import type { ChartPick } from '../lib/sankey'

type Tab = 'transactions' | 'bills' | 'budget'

/** The clicks, with the pick they set, the tab open, tabs to scroll to, and the node open given */
function renderClicks(expanded: string | null, first: ChartPick | null = null) {
  const toggle = vi.fn()
  const scrolled = vi.fn()
  // Which tab shows when the tabs are scrolled to
  const shownWhenScrolled: Tab[] = []
  let shown: Tab = 'budget'
  const hook = renderHook(({ open }) => {
    const [picked, pick] = useState<ChartPick | null>(first)
    const [tab, setTab] = useState<Tab>('budget')
    shown = tab
    return { picked, tab, ...useChartClicks(open, toggle, pick, setTab) }
  }, { initialProps: { open: expanded } })
  // The tabs the list is shown in
  Object.defineProperty(hook.result.current.listRef, 'current', {
    value: { scrollIntoView: (...args: unknown[]) => { shownWhenScrolled.push(shown); scrolled(...args) } },
  })
  return { ...hook, toggle, scrolled, shownWhenScrolled }
}

describe('useChartClicks', () => {
  it('lists a flow or node clicked, opens the Transactions tab, and scrolls to it once it shows', () => {
    const { result, scrolled, toggle, shownWhenScrolled } = renderClicks(null)
    act(() => result.current.select({ source: 'hub:income', target: 'cat:Dining' }))
    expect(result.current.picked).toEqual({ source: 'hub:income', target: 'cat:Dining' })
    expect(result.current.tab).toBe('transactions')
    expect(scrolled).toHaveBeenCalledTimes(1)
    expect(shownWhenScrolled).toEqual(['transactions'])
    expect(toggle).not.toHaveBeenCalled()

    // Each click scrolls, with the tab already open too
    act(() => result.current.select({ source: 'cat:Dining' }))
    expect(scrolled).toHaveBeenCalledTimes(2)
  })

  it('scrolls at once, not smoothly, for someone who asks for less motion', () => {
    for (const still of [false, true]) {
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: still && query === '(prefers-reduced-motion: reduce)' }))
      const { result, scrolled } = renderClicks(null)
      act(() => result.current.select({ source: 'cat:Dining' }))
      expect(scrolled).toHaveBeenLastCalledWith({ behavior: still ? 'auto' : 'smooth', block: 'start' })
      vi.unstubAllGlobals()
    }
  })

  it("doesn't scroll before anything is listed", () => {
    const { scrolled } = renderClicks(null)
    expect(scrolled).not.toHaveBeenCalled()
  })

  it('lists a category as it opens it, with no scroll and the tab left as it is, so its parts stay in view', () => {
    const { result, scrolled, toggle } = renderClicks(null, { source: 'income:Salary', target: 'hub:income' })
    act(() => result.current.open('cat:Dining'))
    expect(toggle).toHaveBeenLastCalledWith('cat:Dining')
    expect(result.current.picked).toEqual({ source: 'cat:Dining' })
    expect(result.current.tab).toBe('budget')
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
