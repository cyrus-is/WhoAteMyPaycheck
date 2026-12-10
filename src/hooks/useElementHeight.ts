import { useEffect, useState } from 'react'

/**
 * An element's content height in pixels, kept current as it resizes, as useElementWidth keeps its
 * width. Null until it has been measured, once it has gone, and in a browser without ResizeObserver.
 * Pass the element itself, kept in state by a callback ref, so an element that mounts again is
 * watched again.
 */
export function useElementHeight(el: HTMLElement | null): number | null {
  // Each height with the element it was measured on, so one gone or replaced leaves no height behind
  const [measured, setMeasured] = useState<{ el: HTMLElement; height: number } | null>(null)
  useEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      const { height } = entry.contentRect
      setMeasured((now) => (now?.el === el && now.height === height ? now : { el, height }))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [el])
  return measured?.el === el ? measured.height : null
}
