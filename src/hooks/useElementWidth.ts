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
