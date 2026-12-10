import { useEffect, useState } from 'react'
import type { RefObject } from 'react'

/**
 * An element's content width in whole pixels, kept current as it resizes. Null until it has been
 * measured, and in a browser without ResizeObserver.
 */
export function useElementWidth(ref: RefObject<HTMLElement | null>): number | null {
  const [width, setWidth] = useState<number | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)))
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref])
  return width
}
