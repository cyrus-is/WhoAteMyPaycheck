import { useCallback, useEffect, useRef, useState } from 'react'
import type { SaveOutcome, SavedVisit, VisitStore } from '../lib/savedVisit'
import { savedVisits } from '../lib/savedVisit'

/**
 * saved: kept for the next visit; overtaken: another tab changed what's kept, so this one isn't saved;
 * failed: the browser refused the last save; off: this browser can't keep a visit
 */
export type SaveStatus = SaveOutcome | 'failed' | 'off'

/** A change is saved once changes stop for this long, so a name typed is written once, not per key */
const SAVE_DELAY_MS = 300

/**
 * Keeps the visit for the next one (lib/savedVisit.ts) after each change, and at once when the page
 * is hidden or closed. A null visit (sample data) leaves the one kept as it is. The visit the page
 * loaded with isn't written back.
 */
export function useSaveVisit(visit: SavedVisit | null, canSave: boolean, store: VisitStore = savedVisits) {
  const [status, setStatus] = useState<SaveOutcome | 'failed'>('saved')
  // Compared by identity, not a first-run flag: StrictMode runs effects twice on mount
  const loaded = useRef(visit)
  // The save waiting out the delay, to be made at once if the page goes away first
  const pending = useRef<(() => void) | null>(null)
  // Set while everything kept is deleted (Delete my data): this page saves nothing more, as it goes
  const ended = useRef(false)
  // Counted up when deleting failed, so the visit shown now is saved again (end)
  const [resumed, setResumed] = useState(0)

  useEffect(() => {
    if (!canSave || visit === null || visit === loaded.current || ended.current) return
    let current = true
    const write = () => {
      pending.current = null
      clearTimeout(timer)
      if (ended.current) return
      store.save(visit).then(
        (outcome) => current && setStatus(outcome),
        () => current && setStatus('failed'),
      )
    }
    const timer = setTimeout(write, SAVE_DELAY_MS)
    pending.current = write
    return () => {
      current = false
      clearTimeout(timer)
      if (pending.current === write) pending.current = null
    }
  }, [visit, canSave, store, resumed])

  useEffect(() => {
    const flush = () => pending.current?.()
    const onHidden = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', onHidden)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onHidden)
      window.removeEventListener('pagehide', flush)
    }
  }, [])

  /** Forgets the visit kept now, without waiting for the next save: rejects if the browser refuses */
  const forget = useCallback(async () => {
    if (!canSave) {
      // This page couldn't read the store, but a visit may be kept there (IndexedDB too slow to
      // answer on load): deleted if the browser lets it, without waiting on it or failing
      store.forget().catch(() => {})
      return
    }
    await store.forget()
    setStatus('saved')
  }, [canSave, store])

  /**
   * Deletes the visit kept and saves nothing more from this page, not even a save waiting out its
   * delay: everything kept is being deleted, here or in another tab. It waits on the delete even
   * when this page couldn't read the store (a visit may be kept there all the same), so the page
   * isn't reloaded before it's done. A save already under way is made before the delete, which
   * follows it on the one connection. If the browser refuses the delete, this page saves again,
   * the visit it shows now included, and the refusal is passed on
   */
  const end = useCallback(async () => {
    ended.current = true
    pending.current = null
    try {
      await store.forget()
    } catch (error) {
      ended.current = false
      setResumed((count) => count + 1)
      throw error
    }
  }, [store])

  return { status: canSave ? status : ('off' as const), forget, end }
}
