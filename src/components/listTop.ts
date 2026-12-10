import type { MouseEvent } from 'react'

/**
 * After a change made in the transaction table's filters or column headers while the page is
 * scrolled past the table's top: brings that top back into view, just under the pinned filters, so
 * the first rows of the new listing show. `above` is what sits over the filters and doesn't pin, the
 * count line: its bottom is where the filters rest unpinned. While it's in the window, the table's
 * top is too, and the page stays where it is.
 *
 * Done once the new listing is drawn, the next frame: scrolled any sooner, the page would then
 * follow a row the browser keeps in view as the rows move, wherever it went in the new order.
 */
export function showListTop(above: Element) {
  requestAnimationFrame(() => {
    const rest = above.getBoundingClientRect().bottom
    if (rest >= 0) return
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false
    // To where the filters rest, not by how far: a second change while the page moves goes to the same place
    window.scrollTo({ top: window.scrollY + rest, behavior: still ? 'auto' : 'smooth' })
  })
}

/** Whether a click in the filters or column headers was on a button, each of which changes what's listed */
export function onButton(event: MouseEvent): boolean {
  return event.target instanceof Element && event.target.closest('button') !== null
}
