import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

/** A page of the pager: what its button says, and what it shows */
export interface ChartPage {
  name: string
  chart: ReactNode
}

interface ChartPagerProps {
  /** The pages, left to right: the first is shown first */
  pages: ChartPage[]
}

/**
 * Charts side by side, one in view at a time, swiped between: a strip that scrolls sideways inside
 * itself, not the page, and comes to rest on a page. A row of buttons over it, one for each page,
 * says which is in view and goes to it. The strip is as tall as the page in view, and grows or
 * shrinks below the buttons, so a page gone to shows from its top without the page scrolling.
 */
export function ChartPager({ pages }: ChartPagerProps) {
  const [strip, setStrip] = useState<HTMLDivElement | null>(null)
  const [current, setCurrent] = useState(0)
  const [heights, setHeights] = useState<number[]>([])

  useEffect(() => {
    if (!strip || typeof ResizeObserver === 'undefined') return
    const shown = [...strip.children].filter((child): child is HTMLElement => child instanceof HTMLElement)
    const observer = new ResizeObserver(() => setHeights(shown.map((page) => page.offsetHeight)))
    for (const page of shown) observer.observe(page)
    return () => observer.disconnect()
  }, [strip])

  // The page a button went to, while the strip scrolls there: until it comes to rest on it, the
  // pages it starts from and passes aren't the page in view. A swipe or a key takes over from it
  const going = useRef<number | null>(null)

  // The page in view once the strip rests on it, not each one it passes on the way
  const onScroll = () => {
    if (!strip || strip.clientWidth === 0) return
    const at = strip.scrollLeft / strip.clientWidth
    const page = Math.round(at)
    if (Math.abs(at - page) >= 0.05) return
    if (going.current !== null) {
      if (page === going.current) going.current = null
      return
    }
    if (page !== current) setCurrent(page)
  }

  const go = (page: number) => {
    setCurrent(page)
    if (!strip?.scrollTo) return
    const left = page * strip.clientWidth
    // Already there, it doesn't scroll, so there's nothing to wait for
    going.current = Math.abs(strip.scrollLeft - left) < 1 ? null : page
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false
    strip.scrollTo({ left, behavior: still ? 'auto' : 'smooth' })
  }
  const takeOver = () => {
    going.current = null
  }

  return (
    <div className="chart-pager">
      <div className="chart-pager__buttons" role="group" aria-label="Pages of the chart">
        {pages.map((page, i) => (
          <button key={page.name} type="button" className="chart-pager__button" aria-current={i === current ? 'true' : undefined}
            onClick={() => go(i)}>
            {page.name}
          </button>
        ))}
      </div>
      <div className="chart-pager__strip" ref={setStrip} onScroll={onScroll} onTouchStart={takeOver} onWheel={takeOver} onKeyDown={takeOver}
        style={{ height: heights[current] || undefined }}>
        {pages.map((page) => (
          <div key={page.name} className="chart-pager__page" role="group" aria-label={page.name}>{page.chart}</div>
        ))}
      </div>
    </div>
  )
}
