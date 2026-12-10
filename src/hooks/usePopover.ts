import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

export interface Popover {
  open: boolean
  /** Closes it and gives the focus back to the button, as a choice made in the panel does */
  close: () => void
  /** For the button that opens and closes it */
  button: {
    ref: RefObject<HTMLButtonElement | null>
    onClick: () => void
    'aria-expanded': boolean
    'aria-controls': string | undefined
  }
  /** For the panel, drawn while it's open. Put it right after the button, so Tab goes from one to the other */
  panel: { ref: RefObject<HTMLDivElement | null>; id: string }
}

/** How near an open panel may come to a side of the window */
const EDGE = 8

/**
 * A panel that a button opens over the page, and closes. It stays inside the window: one that would
 * cross a side of it, as a panel under a button near that side does, moves in from it. Escape closes it and gives the focus back
 * to the button. A click outside the button and the panel, or the focus moving outside them, closes
 * it and leaves the focus where it went. `buttonRef` is the button's ref when another hook holds it
 * too; without it, the popover makes its own.
 */
export function usePopover(buttonRef?: RefObject<HTMLButtonElement | null>): Popover {
  const [open, setOpen] = useState(false)
  const ownButton = useRef<HTMLButtonElement>(null)
  const button = buttonRef ?? ownButton
  const panel = useRef<HTMLDivElement>(null)
  const id = useId()

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      setOpen(false)
      button.current?.focus()
    }
    // A click, or the focus, somewhere else on the page
    const onElsewhere = (e: Event) => {
      const target = e.target instanceof Node ? e.target : null
      if (!button.current?.contains(target) && !panel.current?.contains(target)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onElsewhere)
    document.addEventListener('focusin', onElsewhere)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onElsewhere)
      document.removeEventListener('focusin', onElsewhere)
    }
  }, [open, button])

  useLayoutEffect(() => {
    const el = panel.current
    if (!open || !el) return
    const fit = () => {
      el.style.transform = ''
      const { left, right, width } = el.getBoundingClientRect()
      // Not laid out, so not anywhere yet
      if (width === 0) return
      const room = window.innerWidth - EDGE
      const shift = left < EDGE ? EDGE - left : right > room ? room - right : 0
      if (shift !== 0) el.style.transform = `translateX(${shift}px)`
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [open])

  return {
    open,
    close: () => {
      setOpen(false)
      button.current?.focus()
    },
    button: { ref: button, onClick: () => setOpen((was) => !was), 'aria-expanded': open, 'aria-controls': open ? id : undefined },
    panel: { ref: panel, id },
  }
}
