import { useEffect, useState } from 'react'

/**
 * An element's content width in whole pixels, kept current as it resizes. Null until it has been
 * measured, once it has gone, and in a browser without ResizeObserver. Pass the element itself, kept
 * in state by a callback ref, so an element that mounts again is watched again.
 */
export function useElementWidth(el: HTMLElement | null): number | null {
  // Each width with the element it was measured on, so one gone or replaced leaves no width behind
  const [measured, setMeasured] = useState<{ el: HTMLElement; width: number } | null>(null)
  useEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.round(entry.contentRect.width)
      setMeasured((now) => (now?.el === el && now.width === width ? now : { el, width }))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [el])
  return measured?.el === el ? measured.width : null
}

/**
 * How narrow the page's parts lay themselves out as on a phone below: the chart at its real width
 * (SankeyChart.tsx), Where it went as two pages (ResultsView.tsx, measured by useChart), and the
 * table's rows one under another (TransactionTable.tsx)
 */
export const COMPACT_BELOW = 600

/**
 * Whether an element is narrower than COMPACT_BELOW. Until it has been measured, whether the window
 * is, so a phone draws its own layout from the first frame rather than the wide one first
 */
export function useCompact(el: HTMLElement | null): boolean {
  const width = useElementWidth(el)
  if (width !== null && width > 0) return width < COMPACT_BELOW
  return window.matchMedia?.(`(max-width: ${COMPACT_BELOW - 1}px)`)?.matches ?? false
}
