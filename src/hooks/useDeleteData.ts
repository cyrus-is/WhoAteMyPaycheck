import { useCallback, useEffect } from 'react'
import { clearSessionStorage, clearStorage, reloadPage, watchDeletes } from '../lib/deleteData'

/**
 * Delete my data, from this tab, and from another of the app's open tabs: everything the app keeps
 * in this browser goes, and each tab reloads with nothing in memory, so nothing it held is written
 * back. `endKept` deletes the visit kept and stops this page's saves (useSaveVisit); `cancel` stops
 * Claude's calls, whose answers would be kept for the tab. `reload` is the page's unless a test
 * gives its own.
 *
 * Returns Delete my data for this tab. The visit goes first: only once it's deleted are local and
 * session storage cleared, which tells the other tabs, and the page reloaded. If the browser
 * refuses to delete the visit, nothing is cleared, and it resolves false: nothing was deleted.
 */
export function useDeleteData(
  endKept: () => Promise<void>,
  cancel: () => void,
  reload: () => void = reloadPage,
): () => Promise<boolean> {
  // Another tab deleted everything: this one ends its own part, its visit's saves and its session
  // storage, and reloads. Its deleting the visit again also deletes a save it made just before it
  // heard, which follows that save on its connection
  useEffect(() => watchDeletes(() => {
    cancel()
    clearSessionStorage()
    endKept().catch(() => {}).finally(reload)
  }), [endKept, cancel, reload])

  return useCallback(async () => {
    try {
      await endKept()
    } catch {
      return false
    }
    cancel()
    clearStorage()
    reload()
    return true
  }, [endKept, cancel, reload])
}
