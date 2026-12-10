import { afterEach, describe, it, expect, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { ChartPager } from './ChartPager'

const pages = [
  { name: 'In and out', chart: <p>The first chart</p> },
  { name: "What's in each", chart: <p>The second chart</p> },
]

/** The strip, 360px wide, scrolled to `left` as a swipe leaves it */
function swipeTo(left: number) {
  const strip = screen.getByText('The first chart').closest('.chart-pager__strip')!
  Object.defineProperty(strip, 'clientWidth', { configurable: true, value: 360 })
  Object.defineProperty(strip, 'scrollLeft', { configurable: true, value: left })
  fireEvent.scroll(strip)
  return strip
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('ChartPager', () => {
  it('shows the first page first, each page named, with a button for each saying which is in view', () => {
    render(<ChartPager pages={pages} />)
    expect(screen.getByRole('group', { name: 'In and out' })).toHaveTextContent('The first chart')
    expect(screen.getByRole('group', { name: "What's in each" })).toHaveTextContent('The second chart')
    expect(screen.getByRole('button', { name: 'In and out' })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('button', { name: "What's in each" })).not.toHaveAttribute('aria-current')
  })

  it("goes to a page from its button, scrolling only the strip, at once for someone who asks for less motion", () => {
    for (const still of [false, true]) {
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: still && query === '(prefers-reduced-motion: reduce)' }))
      render(<ChartPager pages={pages} />)
      const strip = swipeTo(0)
      const scrollTo = vi.fn()
      Object.defineProperty(strip, 'scrollTo', { configurable: true, value: scrollTo })
      fireEvent.click(screen.getByRole('button', { name: "What's in each" }))
      expect(scrollTo).toHaveBeenLastCalledWith({ left: 360, behavior: still ? 'auto' : 'smooth' })
      expect(screen.getByRole('button', { name: "What's in each" })).toHaveAttribute('aria-current', 'true')
      expect(screen.getByRole('button', { name: 'In and out' })).not.toHaveAttribute('aria-current')
      fireEvent.click(screen.getByRole('button', { name: 'In and out' }))
      expect(scrollTo).toHaveBeenLastCalledWith({ left: 0, behavior: still ? 'auto' : 'smooth' })
      expect(screen.getByRole('button', { name: 'In and out' })).toHaveAttribute('aria-current', 'true')
      cleanup()
      vi.unstubAllGlobals()
    }
  })

  it('follows a swipe once the strip comes to rest on a page, not as it passes between them', () => {
    render(<ChartPager pages={pages} />)
    swipeTo(250)
    expect(screen.getByRole('button', { name: 'In and out' })).toHaveAttribute('aria-current', 'true')
    swipeTo(360)
    expect(screen.getByRole('button', { name: "What's in each" })).toHaveAttribute('aria-current', 'true')
    swipeTo(0)
    expect(screen.getByRole('button', { name: 'In and out' })).toHaveAttribute('aria-current', 'true')
  })

  it('is as tall as the page in view', () => {
    const observers: (() => void)[] = []
    vi.stubGlobal('ResizeObserver', class {
      constructor(report: () => void) {
        observers.push(report)
      }
      observe() {}
      disconnect() {}
    })
    render(<ChartPager pages={pages} />)
    const [first, second] = [screen.getByRole('group', { name: 'In and out' }), screen.getByRole('group', { name: "What's in each" })]
    Object.defineProperty(first, 'offsetHeight', { configurable: true, value: 420 })
    Object.defineProperty(second, 'offsetHeight', { configurable: true, value: 900 })
    act(() => observers.forEach((report) => report()))
    const strip = swipeTo(0) as HTMLElement
    expect(strip.style.height).toBe('420px')
    swipeTo(360)
    expect(strip.style.height).toBe('900px')
  })
})
