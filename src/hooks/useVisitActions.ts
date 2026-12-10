import type { LensId } from '../lib/lenses/types'
import { fetchDemoFile } from '../lib/demoData'
import { notCsvMessage, splitDropped } from '../lib/droppedFiles'
import { clearCache } from '../lib/categorizationCache'
import { clearTaxCache } from '../lib/lenses/taxCache'
import type { CategorizationState } from './useCategorization'
import type { TaxLensState } from './useTaxLens'

interface VisitActionsInput {
  cat: CategorizationState
  tax: TaxLensState
  /** Forgets the visit kept for next time (useSaveVisit); rejects if the browser refuses */
  forgetKept: () => Promise<void>
  apiKey: string
  isDemoMode: boolean
  setIsDemoMode: (on: boolean) => void
  setDemoLoading: (on: boolean) => void
  setActiveLens: (lens: LensId) => void
  clearDateRange: () => void
}

export interface VisitActions {
  /** Files dropped anywhere on the page or chosen: the text files load, and the rest are named */
  handleDroppedFiles: (files: File[]) => void
  /** Files dropped while others are read or Claude works: they aren't taken, and the user is told so */
  handleDropWhileBusy: () => void
  handleTryDemo: () => Promise<void>
  handleDismissDemo: () => void
  handleForgetVisit: () => void
  /** Shows a view; the tax lens's first one asks Claude, and the spending view comes back if that fails */
  handleLensChange: (lens: LensId) => Promise<void>
}

export const STILL_WORKING = "Still working on your files. Drop these again when it's done."

/** What the user does to the visit as a whole: add files, try or dismiss the sample, forget it, change the view */
export function useVisitActions({
  cat, tax, forgetKept, apiKey, isDemoMode, setIsDemoMode, setDemoLoading, setActiveLens, clearDateRange,
}: VisitActionsInput): VisitActions {
  // Wipes the sample data and everything derived from it (date range, demo flag) so it can never
  // linger mixed into a later real import: used by a drop and by the explicit Dismiss
  function resetDemoState() {
    cat.handleClearAll()
    // The sample rows' tax answers would stand in for the user's own, and be kept with them
    tax.reset()
    setIsDemoMode(false)
    clearDateRange()
  }

  // The same handleFiles as the sample data's. Sample data showing is cleared first, or it would
  // merge unlabeled into the user's own. The refused files are named after the load starts, as it
  // clears the last message
  function handleDroppedFiles(files: File[]) {
    const { csv, refused } = splitDropped(files)
    if (csv.length > 0) {
      if (isDemoMode) resetDemoState()
      cat.handleFiles(csv)
    }
    if (refused.length > 0) cat.setError(notCsvMessage(refused))
  }

  function handleDropWhileBusy() {
    cat.setError(STILL_WORKING)
  }

  async function handleTryDemo() {
    setDemoLoading(true)
    cat.setError(null)
    try {
      const file = await fetchDemoFile()
      await cat.handleFiles([file])
      setIsDemoMode(true)
    } catch (e) {
      cat.setError(e instanceof Error ? e.message : 'Failed to load sample data')
    } finally {
      setDemoLoading(false)
    }
  }

  function handleDismissDemo() {
    cat.handleCancel()
    resetDemoState()
    setActiveLens('spending')
  }

  // Names are dropped with the files they were given for (usePeople); corrections and the budget
  // are kept apart from the visit, and stay. Claude's answers for this tab go too: their keys hold
  // the rows' descriptions and amounts
  function handleForgetVisit() {
    cat.handleCancel()
    cat.handleClearAll()
    tax.reset()
    clearCache()
    clearTaxCache()
    clearDateRange()
    setActiveLens('spending')
    forgetKept().catch(() => cat.setError("This browser couldn't forget the saved visit. Try again, or clear this site's data."))
  }

  async function handleLensChange(lens: LensId) {
    setActiveLens(lens)
    if (lens === 'tax-us') {
      const ok = await tax.fetchTaxResults(cat.allTransactions, apiKey, cat.abortRef, cat.setError, cat.setAppState)
      if (!ok) setActiveLens('spending')
    }
  }

  return { handleDroppedFiles, handleDropWhileBusy, handleTryDemo, handleDismissDemo, handleForgetVisit, handleLensChange }
}
