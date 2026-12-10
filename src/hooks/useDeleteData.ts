import { useCallback, useEffect } from 'react'
import { clearSessionStorage, clearStorage, reloadPage, watchDeletes } from '../lib/deleteData'

/**
 * Delete my data, from this tab, and from another of the app's open tabs: everything the app keeps
 * in this browser goes, and each tab reloads with nothing in memory, so nothing it held is written
 * back. `endKept` forgets the visit kept and stops this page's saves (useSaveVisit); `cancel` stops
 * Claude's calls, whose answers would be kept for the tab. Returns Delete my data for this tab.
 * `reload` is the page's unless a test gives its own.
 */
export function useDeleteData(
  endKept: () => Promise<void>,
  cancel: () => void,
  onFailed: (message: string) => void,
  reload: () => void = reloadPage,
): () => Promise<void> {
  // Another tab deleted everything: this one ends its own part, its visit's saves and its session
  // storage, and reloads. Its forgetting the visit again also deletes a save it made just before it
  // heard, which follows that save on its connection
  useEffect(() => watchDeletes(() => {
    cancel()
    clearSessionStorage()
    endKept().catch(() => {}).finally(reload)
  }), [endKept, cancel, reload])

  return useCallback(async () => {
    cancel()
    const ending = endKept()
    clearStorage()
    try {
      await ending
    } catch {
      onFailed("This browser couldn't delete your saved files. Reload the page and try again, or clear this site's data.")
      return
    }
    reload()
  }, [endKept, cancel, onFailed, reload])
}
