import { useEffect, useState } from 'react'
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
 * itself, not the page, and comes to rest on a page. A button for each page under it says which is
 * in view and goes to it. The strip is as tall as the page in view, so the buttons sit under it.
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

  // The page in view once the strip rests on it, not each one it passes on the way
  const onScroll = () => {
    if (!strip || strip.clientWidth === 0) return
    const at = strip.scrollLeft / strip.clientWidth
    const page = Math.round(at)
    if (Math.abs(at - page) < 0.05 && page !== current) setCurrent(page)
  }

  const go = (page: number) => {
    setCurrent(page)
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false
    strip?.scrollTo?.({ left: page * strip.clientWidth, behavior: still ? 'auto' : 'smooth' })
  }

  return (
    <div className="chart-pager">
      <div className="chart-pager__strip" ref={setStrip} onScroll={onScroll} style={{ height: heights[current] || undefined }}>
        {pages.map((page) => (
          <div key={page.name} className="chart-pager__page" role="group" aria-label={page.name}>{page.chart}</div>
        ))}
      </div>
      <div className="chart-pager__buttons" role="group" aria-label="Pages of the chart">
        {pages.map((page, i) => (
          <button key={page.name} type="button" className="chart-pager__button" aria-current={i === current ? 'true' : undefined}
            onClick={() => go(i)}>
            {page.name}
          </button>
        ))}
      </div>
    </div>
  )
}
