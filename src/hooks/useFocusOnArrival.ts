import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'

/**
 * Focuses the element given the ref once, when it comes to be shown: the files loaded and the
 * welcome gave way to them. The control used to add them went with the welcome, which left the
 * focus nowhere. Not when the page opens on it, nor again while it stays shown, nor when the focus
 * is somewhere still on the page. Nor while a dialog is open over it (`covered`): the focus would
 * go behind the dialog
 */
export function useFocusOnArrival<T extends HTMLElement>(shown: boolean, covered = false): RefObject<T | null> {
  const ref = useRef<T>(null)
  const wasShown = useRef(shown)

  useEffect(() => {
    const arrived = shown && !wasShown.current
    wasShown.current = shown
    const lost = document.activeElement === null || document.activeElement === document.body
    if (arrived && lost && !covered) ref.current?.focus()
  }, [shown, covered])

  return ref
}
