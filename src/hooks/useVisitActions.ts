import type { LensId } from '../lib/lenses/types'
import { fetchExample } from '../lib/demoData'
import { notCsvMessage, splitDropped } from '../lib/droppedFiles'
import { clearCache } from '../lib/categorizationCache'
import { clearTaxCache } from '../lib/lenses/taxCache'
import { taxRuled } from '../lib/lenses/taxAreas'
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
  /** Removes a file. With the last one gone, the tax lens's answers go too: they were for its rows */
  handleRemove: (id: string) => void
  /** Loads the example, with its answers: it shows sorted, and its tax view needs no key */
  handleTryDemo: () => Promise<void>
  handleDismissDemo: () => void
  handleForgetVisit: () => void
  /**
   * Shows a view. The tax view's first showing asks Claude when there's a key and Claude isn't
   * busy sorting; otherwise it waits (handleTaxRun). It stays shown if Claude fails
   */
  handleLensChange: (lens: LensId) => Promise<void>
  /** Asks Claude for the tax view's answers with this key, unless Claude is busy already */
  handleTaxRun: (key: string) => Promise<void>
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

  function handleRemove(id: string) {
    cat.handleRemove(id)
    if (cat.files.every((f) => f.id === id || f.transactions.length === 0)) tax.reset()
  }

  async function handleTryDemo() {
    setDemoLoading(true)
    cat.setError(null)
    try {
      // The answers' code loads with them, not with the page
      const [{ file, answers: json }, example] = await Promise.all([
        fetchExample(),
        import('../lib/exampleAnswers').catch(() => {
          // A tab opened before a redeploy asks for a chunk the host no longer serves
          throw new Error("The example couldn't load. Reload the page and try again.")
        }),
      ])
      const answers = example.readExampleAnswers(json)
      const rows = await cat.handleFiles([file])
      // Queued after the rows the load just queued, as Claude's answers would be
      cat.applyAnswers((loaded) => example.exampleCategorization(loaded, answers))
      // Taken now, whatever the view: the tax view may be the one showing
      if (rows.length > 0) tax.adopt(example.exampleTaxResults(rows, answers))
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

  // One run of Claude's at a time: sorting's shares the abort ref and the state. A donation's or
  // gift's area is its category's (taxRuled), so Claude isn't asked about it
  async function handleTaxRun(key: string) {
    if (cat.appState === 'categorizing') return
    const asked = cat.allTransactions.filter((tx) => !taxRuled(tx, cat.overrides, cat.subcategories))
    if (asked.length === 0) tax.adopt([])
    else await tax.fetchTaxResults(asked, key, cat.abortRef, cat.setError, cat.setAppState)
  }

  async function handleLensChange(lens: LensId) {
    setActiveLens(lens)
    if (lens === 'tax-us' && !tax.taxResults && apiKey) await handleTaxRun(apiKey)
  }

  return {
    handleDroppedFiles, handleDropWhileBusy, handleRemove, handleTryDemo, handleDismissDemo, handleForgetVisit, handleLensChange,
    handleTaxRun,
  }
}
