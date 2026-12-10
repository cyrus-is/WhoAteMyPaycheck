/**
 * Delete my data: everything the app keeps in this browser but the visit (lib/savedVisit.ts, whose
 * forgetting stops other tabs saving theirs over it). That is all of this site's local storage
 * (corrections, the budget and the types picked for its stores, hidden categories, a remembered API
 * key) and this tab's session storage (Claude's answers for the tab, the tab's API key). The site is
 * the app's own, so clearing both whole can't miss a key.
 */

/** Set just before local storage is cleared, so the clear always has something to clear and tells the other tabs */
const DELETING = 'whoatemypaycheck:deleting'

/**
 * Clears this site's local storage and this tab's session storage. Clearing local storage tells the
 * app's other open tabs (a storage event with no key: watchDeletes), which then clear their own
 * session storage. A browser that blocks storage holds none of it.
 */
export function clearStorage(): void {
  try {
    localStorage.setItem(DELETING, '1')
  } catch { /* full, or blocked: the clear has something to clear, or nothing is kept there */ }
  try {
    localStorage.clear()
  } catch { /* blocked: nothing kept there */ }
  clearSessionStorage()
}

/**
 * Whether the app keeps anything in this browser's local storage or this tab's session storage:
 * corrections, a budget, hidden categories, an API key, Claude's answers. The welcome screen offers
 * Delete my data while it does, as after Forget this visit
 */
export function hasKeptData(): boolean {
  try {
    return localStorage.length > 0 || sessionStorage.length > 0
  } catch {
    // Blocked: nothing is kept there
    return false
  }
}

/** Clears this tab's session storage: Claude's answers for the tab, and the tab's API key */
export function clearSessionStorage(): void {
  try {
    sessionStorage.clear()
  } catch { /* blocked: nothing kept there */ }
}

/** Calls `onDeleted` when another tab of the app deletes everything it keeps (clearStorage). Returns the unsubscribe */
export function watchDeletes(onDeleted: () => void): () => void {
  const listener = (event: StorageEvent) => {
    if (event.key === null) onDeleted()
  }
  window.addEventListener('storage', listener)
  return () => window.removeEventListener('storage', listener)
}

/** Loads the page again, with nothing in memory: after deleting, so nothing the page held is written back */
export function reloadPage(): void {
  window.location.reload()
}
