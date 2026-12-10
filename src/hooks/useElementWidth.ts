import { useEffect, useState } from 'react'

/**
 * An element's content width in whole pixels, kept current as it resizes. Null until it has been
 * measured, and in a browser without ResizeObserver. Pass the element itself, kept in state by a
 * callback ref, so an element that mounts again is watched again.
 */
export function useElementWidth(el: HTMLElement | null): number | null {
  const [width, setWidth] = useState<number | null>(null)
  useEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)))
    observer.observe(el)
    return () => observer.disconnect()
  }, [el])
  return width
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
