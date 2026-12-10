import { useEffect, useEffectEvent, useState } from 'react'
import { carriesFiles } from '../lib/droppedFiles'

/**
 * How long with no dragover before the drag counts as gone. A browser sends one every 350ms
 * (±200ms) at least while the pointer is still, as the HTML spec asks, so this outlasts the gap
 */
export const QUIET_MS = 700

/**
 * Files dragged anywhere on the page: `dragging` while they're over it, and `onFiles` with the ones
 * dropped. Every file drop is kept from the browser, which would otherwise open the file in the tab
 * and leave the app. While not `accepting` (files being read, Claude working) the cursor says no,
 * and a drop the browser makes anyway goes to `onBusy`. Drags of text or a link, and drags that
 * start on the page (an image in it), keep the browser's own handling, and a drop that something
 * inside the page already took (`preventDefault`) is left to it.
 */
export function usePageDrop(
  onFiles: (files: File[]) => void,
  accepting: boolean,
  onBusy: () => void,
): { dragging: boolean } {
  const [over, setOver] = useState(false)
  const take = useEffectEvent((files: File[]) => {
    if (files.length === 0) return
    if (accepting) onFiles(files)
    else onBusy()
  })
  const isAccepting = useEffectEvent(() => accepting)

  useEffect(() => {
    // Elements entered less those left: a drag enters the next element before it leaves the last,
    // so this stays above 0 from one to the next, and the overlay doesn't flicker
    let depth = 0
    // Some browsers miss the last leave when a drag is flicked off the window: the overlay also
    // goes once dragovers stop coming
    let quiet: ReturnType<typeof setTimeout> | undefined
    // A drag that started on the page, which Chrome says carries files when it's an image
    let fromPage = false

    const reset = () => {
      depth = 0
      clearTimeout(quiet)
      setOver(false)
    }
    const stillOver = () => {
      clearTimeout(quiet)
      quiet = setTimeout(reset, QUIET_MS)
    }
    const filesFromOutside = (e: DragEvent) => !fromPage && carriesFiles(e.dataTransfer)

    const onStart = () => {
      fromPage = true
    }
    const onEnd = () => {
      fromPage = false
      reset()
    }
    const onEnter = (e: DragEvent) => {
      if (!filesFromOutside(e)) return
      // Taken, as a drop target's is: the HTML spec otherwise enters the body as well, with no leave to match
      e.preventDefault()
      depth++
      setOver(true)
      stillOver()
    }
    const onLeave = (e: DragEvent) => {
      if (!filesFromOutside(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) reset()
    }
    // Taken, the page is where the files drop: not taken, the browser opens them
    const onOver = (e: DragEvent) => {
      if (!filesFromOutside(e)) return
      stillOver()
      if (e.defaultPrevented) return
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = isAccepting() ? 'copy' : 'none'
    }
    const onDrop = (e: DragEvent) => {
      if (fromPage) {
        fromPage = false
        return
      }
      if (!carriesFiles(e.dataTransfer)) return
      reset()
      if (e.defaultPrevented) return
      e.preventDefault()
      take(Array.from(e.dataTransfer?.files ?? []))
    }

    window.addEventListener('dragstart', onStart)
    window.addEventListener('dragend', onEnd)
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('dragover', onOver)
    window.addEventListener('drop', onDrop)
    window.addEventListener('blur', reset)
    return () => {
      clearTimeout(quiet)
      window.removeEventListener('dragstart', onStart)
      window.removeEventListener('dragend', onEnd)
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('drop', onDrop)
      window.removeEventListener('blur', reset)
    }
  }, [])

  return { dragging: over && accepting }
}
