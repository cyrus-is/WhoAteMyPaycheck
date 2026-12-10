import { useEffect, useState } from 'react'

/**
 * An element's content height in pixels, kept current as it resizes, as useElementWidth keeps its
 * width. Null until it has been measured, and in a browser without ResizeObserver. Pass the element
 * itself, kept in state by a callback ref, so an element that mounts again is watched again.
 */
export function useElementHeight(el: HTMLElement | null): number | null {
  const [height, setHeight] = useState<number | null>(null)
  useEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => setHeight(entry.contentRect.height))
    observer.observe(el)
    return () => observer.disconnect()
  }, [el])
  return height
}
