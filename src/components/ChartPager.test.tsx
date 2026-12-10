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
  it('shows the first page first, each page named, under a row of buttons, one for each, saying which is in view', () => {
    render(<ChartPager pages={pages} />)
    // Over the pages, so a taller page grows below them and shows from its top
    const buttons = screen.getByRole('group', { name: 'Pages of the chart' })
    expect(buttons.compareDocumentPosition(screen.getByRole('group', { name: 'In and out' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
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

  it('keeps to the page a button goes to while the strip scrolls there, through the pages it starts from and passes', () => {
    const three = [...pages, { name: 'A third', chart: <p>The third chart</p> }]
    render(<ChartPager pages={three} />)
    const strip = swipeTo(0)
    Object.defineProperty(strip, 'scrollTo', { configurable: true, value: vi.fn() })
    const button = (name: string) => screen.getByRole('button', { name })
    fireEvent.click(button('A third'))
    // Still all but resting on the first page, on the second as it passes, then between pages
    for (const left of [4, 360, 500]) {
      swipeTo(left)
      expect(button('A third')).toHaveAttribute('aria-current', 'true')
    }
    swipeTo(720)
    expect(button('A third')).toHaveAttribute('aria-current', 'true')
    // There, a swipe moves it again
    swipeTo(360)
    expect(button("What's in each")).toHaveAttribute('aria-current', 'true')
    // A button for the page in view doesn't scroll, so a swipe after it moves it at once
    fireEvent.click(button("What's in each"))
    swipeTo(0)
    expect(button('In and out')).toHaveAttribute('aria-current', 'true')
  })

  it('follows a swipe that takes over from a button on the way', () => {
    render(<ChartPager pages={pages} />)
    const strip = swipeTo(0)
    Object.defineProperty(strip, 'scrollTo', { configurable: true, value: vi.fn() })
    fireEvent.click(screen.getByRole('button', { name: "What's in each" }))
    swipeTo(120)
    fireEvent.touchStart(strip)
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
