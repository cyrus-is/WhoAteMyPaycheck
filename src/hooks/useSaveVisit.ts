import { useCallback, useEffect, useRef, useState } from 'react'
import type { SavedVisit, VisitStore } from '../lib/savedVisit'
import { savedVisits } from '../lib/savedVisit'

/** saved: kept for the next visit; failed: the browser refused the last save; off: it can't keep one */
export type SaveStatus = 'saved' | 'failed' | 'off'

/** A change is saved once changes stop for this long, so a name typed is written once, not per key */
const SAVE_DELAY_MS = 300

/**
 * Keeps the visit for the next one (lib/savedVisit.ts) after each change. A null visit (sample data)
 * leaves the one kept as it is. What the page loaded with isn't written back.
 */
export function useSaveVisit(visit: SavedVisit | null, canSave: boolean, store: VisitStore = savedVisits) {
  const [failed, setFailed] = useState(false)
  const loaded = useRef(true)

  useEffect(() => {
    if (loaded.current) {
      loaded.current = false
      return
    }
    if (!canSave || visit === null) return
    let current = true
    const timer = setTimeout(() => {
      store.save(visit).then(
        () => current && setFailed(false),
        () => current && setFailed(true),
      )
    }, SAVE_DELAY_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [visit, canSave, store])

  /** Forgets the visit kept now, without waiting for the next save: rejects if the browser refuses */
  const forget = useCallback(() => store.forget(), [store])

  const status: SaveStatus = !canSave ? 'off' : failed ? 'failed' : 'saved'
  return { status, forget }
}
