import { useEffect, useEffectEvent, useState } from 'react'
import { carriesFiles } from '../lib/droppedFiles'

/**
 * Files dragged anywhere on the page: `dragging` while they're over it, and `onFiles` with the ones
 * dropped. Every file drop is kept from the browser, which would otherwise open the file in the tab
 * and leave the app; while not `accepting` (files being read, Claude working) it is ignored. Drags
 * of text or a link keep the browser's own handling, and a drop that something inside the page
 * already took (`preventDefault`) is left to it.
 */
export function usePageDrop(onFiles: (files: File[]) => void, accepting: boolean): { dragging: boolean } {
  const [over, setOver] = useState(false)
  const take = useEffectEvent((files: File[]) => {
    if (accepting && files.length > 0) onFiles(files)
  })

  useEffect(() => {
    // Elements entered less those left: a drag enters the next element before it leaves the last,
    // so this stays above 0 from one to the next, and the overlay doesn't flicker
    let depth = 0
    const reset = () => {
      depth = 0
      setOver(false)
    }
    const onEnter = (e: DragEvent) => {
      if (!carriesFiles(e.dataTransfer)) return
      // Taken, as a drop target's is: the HTML spec otherwise enters the body as well, with no leave to match
      e.preventDefault()
      depth++
      setOver(true)
    }
    const onLeave = (e: DragEvent) => {
      if (!carriesFiles(e.dataTransfer)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setOver(false)
    }
    // Taken, the page is where the files drop: not taken, the browser opens them
    const onOver = (e: DragEvent) => {
      if (!carriesFiles(e.dataTransfer) || e.defaultPrevented) return
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    }
    const onDrop = (e: DragEvent) => {
      if (!carriesFiles(e.dataTransfer)) return
      reset()
      if (e.defaultPrevented) return
      e.preventDefault()
      take(Array.from(e.dataTransfer?.files ?? []))
    }
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('dragover', onOver)
    window.addEventListener('drop', onDrop)
    window.addEventListener('dragend', reset)
    window.addEventListener('blur', reset)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('drop', onDrop)
      window.removeEventListener('dragend', reset)
      window.removeEventListener('blur', reset)
    }
  }, [])

  return { dragging: over && accepting }
}
