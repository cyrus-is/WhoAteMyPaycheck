import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { LoadedFile, Transaction } from '../lib/types'
import { readCsvFile } from '../lib/readCsv'
import { detectFormat, parseTransactions } from '../lib/parser'
import { continueIdsPast, newFileId } from '../lib/ids'
import { loadMerchantDict } from '../lib/merchantDict'
import { classifyOffline } from '../lib/classifyOffline'
import { sameExport, uniqueName } from '../lib/dedupe'
import { mergeCategorization } from '../lib/mergeCategorization'
import type { CategorizationAnswer } from '../lib/mergeCategorization'
import type { SavedVisit } from '../lib/savedVisit'
import { declinedNotice } from '../lib/claudeRequest'
import type { CorrectionInfo, Corrections } from '../lib/corrections'
import {
  NO_CORRECTIONS, correctedCategories, correctedSubcategories, correctionCount, correctionInfo, loadCorrections, saveCorrections,
  watchCorrections, withMerchantCorrection, withPick, withRemembered, withRowCorrection,
} from '../lib/corrections'

type AppState = 'idle' | 'loading' | 'categorizing' | 'done'

export interface CategorizationState {
  files: LoadedFile[]
  allTransactions: LoadedFile['transactions']
  hasCategorized: boolean
  parseFailedFiles: LoadedFile[]
  error: string | null
  setError: (e: string | null) => void
  appState: AppState
  progress: { done: number; total: number } | null
  /** The user's corrections (lib/corrections.ts) as categories by transaction id */
  overrides: Record<string, string>
  /** The subcategories picked with them, by transaction id ('' for none): only where one was picked */
  subcategories: Record<string, string>
  /** Each counted transaction's merchant, how many others share it, and its correction's source */
  correctionInfo: Record<string, CorrectionInfo>
  /** How many corrections there are */
  correctionCount: number
  /** Whether corrections are kept between visits: not for sample data, nor when the browser refuses storage */
  correctionsKept: boolean
  /** The rows Claude would be asked about, in every file: not sorted yet, not a transfer, not corrected */
  forClaude: Transaction[]
  /** How many of them there are */
  uncategorizedCount: number
  setAppState: (s: AppState) => void
  abortRef: React.MutableRefObject<AbortController | null>
  /** Reads the files and adds them. Gives their rows as read: none if reading failed or a forget cleared them meanwhile */
  handleFiles: (newFiles: File[]) => Promise<Transaction[]>
  handleRemove: (id: string) => void
  handleClearAll: () => void
  /**
   * Correct one transaction's category, and its subcategory with it if one is given ('' for none),
   * kept for that row in later visits; what it shows without the correction undoes it
   */
  handleOverride: (id: string, category: string, subcategory?: string) => void
  /** Give every transaction of this one's merchant its category and subcategory, now and in later visits */
  handleRemember: (id: string) => void
  /** Give every transaction of this one's merchant (its store) `category`, now and in later visits */
  handleSortStore: (id: string, category: string) => void
  /** Drop this transaction's own correction */
  handleUndo: (id: string) => void
  /** Drop the correction for this transaction's merchant */
  handleForget: (id: string) => void
  /** Drop every correction this browser keeps */
  handleForgetAll: () => void
  handleCategorize: () => Promise<void>
  handleCancel: () => void
  /**
   * Answers that come with the rows rather than from Claude, as the example's do: given the rows
   * as they are once the files queued before it have loaded, it answers those it knows
   */
  applyAnswers: (answersFor: (rows: Transaction[]) => CategorizationAnswer[]) => void
}

/**
 * `keepCorrections` false (sample data) applies corrections without keeping them; turning it back
 * on drops those and takes up the kept ones again. `saved` is the visit the page loaded with, whose
 * files it starts from.
 */
export function useCategorization(apiKey: string, keepCorrections = true, saved: SavedVisit | null = null): CategorizationState {
  const [files, setFiles] = useState<LoadedFile[]>(() => {
    // Files dropped later get ids the restored ones don't have
    if (saved) continueIdsPast(saved.files)
    return saved?.files ?? []
  })
  const [error, setError] = useState<string | null>(null)
  const [appState, setAppState] = useState<AppState>('idle')
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [corrections, setCorrections] = useState<Corrections>(() => (keepCorrections ? loadCorrections() : NO_CORRECTIONS))
  const [storageWorks, setStorageWorks] = useState(true)
  // The corrections as of the latest change, for a change made before the state catches up
  const latest = useRef(corrections)
  const abortRef = useRef<AbortController | null>(null)
  // Counts Clear alls, so files still being read when one comes aren't added after it
  const clears = useRef(0)

  // Rows an earlier export of the same account already holds (lib/dedupe.ts) are left out
  const allTransactions = useMemo(
    () => files.flatMap((f) => f.transactions).filter((tx) => !tx.duplicateOf),
    [files],
  )

  // Every row, duplicates included, so a row that counts in place of its removed twin keeps the
  // twin's correction: they share a row hash. The subcategories picked come with the categories
  const { overrides, subcategories } = useMemo(() => {
    const rows = files.flatMap((f) => f.transactions)
    return { overrides: correctedCategories(rows, corrections), subcategories: correctedSubcategories(rows, corrections) }
  }, [files, corrections])
  const info = useMemo(() => correctionInfo(allTransactions, corrections), [allTransactions, corrections])

  const take = useCallback((next: Corrections) => {
    latest.current = next
    setCorrections(next)
  }, [])
  // A change by the user: kept, unless it was made to sample data. Nothing is written otherwise,
  // so loading the page leaves another version's or another tab's entry alone
  const change = useCallback((edit: (prev: Corrections) => Corrections) => {
    const next = edit(latest.current)
    take(next)
    if (keepCorrections) setStorageWorks(saveCorrections(next))
  }, [keepCorrections, take])
  // Sample data starts with no corrections: the kept ones are for the user's own rows, and a
  // Forget all there would seem to drop them while they stay kept. Leaving it drops the corrections
  // made to it and takes up the kept ones again.
  const wasKeeping = useRef(keepCorrections)
  useEffect(() => {
    if (keepCorrections !== wasKeeping.current) take(keepCorrections ? loadCorrections() : NO_CORRECTIONS)
    wasKeeping.current = keepCorrections
  }, [keepCorrections, take])
  // Another tab's change: taken up, so this tab's next change doesn't write over it
  useEffect(() => (keepCorrections ? watchCorrections(take) : undefined), [keepCorrections, take])
  const findTransaction = useCallback(
    (id: string) => files.flatMap((f) => f.transactions).find((tx) => tx.id === id),
    [files],
  )

  // A held Transfer keeps its classification in beforeTransfer, so a categorized row that pairs
  // still counts.
  const hasCategorized = allTransactions.some((tx) => (tx.beforeTransfer ?? tx).subcategory !== '')

  const parseFailedFiles = files.filter(
    (f) => f.parseError !== undefined || ((f.rawRows?.length ?? 0) > 0 && f.transactions.length === 0),
  )

  // What Claude is asked about: a row with no answer yet. One the user has corrected is decided,
  // and one answered in words off the subcategory list (an older visit's) keeps that answer
  const toAsk = useMemo(
    () => allTransactions.filter((tx) => tx.category !== 'Transfer' && overrides[tx.id] === undefined && tx.subcategory === ''),
    [allTransactions, overrides],
  )

  // Reset to idle when files change
  const [fileCount, setFileCount] = useState(files.length)
  if (files.length !== fileCount) {
    setFileCount(files.length)
    if (appState === 'done') setAppState('idle')
  }

  const handleFiles = useCallback(async (newFiles: File[]): Promise<Transaction[]> => {
    setError(null)
    setAppState('loading')
    const clearsAtStart = clears.current
    try {
      const loaded = await Promise.all(
        newFiles.map(async (f): Promise<LoadedFile> => {
          const { headers, rows, noHeaderRow } = await readCsvFile(f)
          const failed = (parseError: string): LoadedFile => ({
            id: newFileId(),
            name: f.name,
            rawHeaders: headers,
            rawRows: rows,
            transactions: [],
            parseError,
          })
          try {
            const mapping = detectFormat(headers, rows)
            const { transactions, skippedRows } = parseTransactions(f.name, rows, mapping)
            if (transactions.length === 0) {
              return failed(
                skippedRows > 0
                  ? `no row could be read: ${skippedRows} had an unreadable date or amount, or no description`
                  : 'no transaction rows',
              )
            }
            return {
              id: newFileId(),
              name: f.name,
              rawHeaders: headers,
              transactions,
              ...(skippedRows > 0 ? { skippedRows } : {}),
            }
          } catch (err) {
            if (noHeaderRow) return failed("no header row naming its columns, and they couldn't be told apart by what they hold")
            return failed(err instanceof Error ? err.message : String(err))
          }
        }),
      )
      // Loads the shipped merchant dictionary's lazy chunk (docs/classification-improvement-
      // fable.md §4 PR-7) once before classifying — a no-op after the first file drop.
      // Best-effort: a failed fetch (offline after page load, stale-deploy hashed-chunk 404)
      // must not fail the whole drop — classifyByDictionary just returns null unconditionally
      // and the regex/bank-category layers below still run.
      try {
        await loadMerchantDict()
      } catch {
        // degrade to the regex/bank-category layers; loadMerchantDict() resets its cached
        // promise on rejection so the next file drop retries the fetch.
      }

      // Cleared while these were read (a visit forgotten): they go with the rest
      if (clears.current !== clearsAtStart) return []
      setFiles((prev) => {
        // The same export dropped again is skipped, whatever name it loaded under. Another file
        // named like one already loaded ("Activity.csv" from another bank) loads under a unique
        // name, which its rows carry as sourceFile; rows another export of the same account
        // already holds are found in classifyOffline (lib/dedupe.ts).
        const kept = [...prev]
        for (const f of loaded) {
          if (kept.some((k) => sameExport(k, f))) continue
          const name = uniqueName(f.name, new Set(kept.map((k) => k.name)))
          kept.push(name === f.name ? f : { ...f, name, transactions: f.transactions.map((tx) => ({ ...tx, sourceFile: name })) })
        }
        return kept.length === prev.length ? prev : classifyOffline(kept)
      })
      return loaded.flatMap((f) => f.transactions)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to read file')
      return []
    } finally {
      setAppState('idle')
    }
  }, [])

  const handleRemove = useCallback((id: string) => {
    // A row that duplicated one in the removed export counts in its place, with its classification
    // (mirrored already: lib/dedupe.ts) and its correction (the same row hash)
    setFiles((prev) => classifyOffline(prev.filter((f) => f.id !== id)))
  }, [])

  // Corrections outlive the files: they are kept for the rows and merchants of later visits
  const handleClearAll = useCallback(() => {
    clears.current++
    setFiles([])
    setError(null)
  }, [])

  // Back to what it would show anyway: the correction is undone, not pinned. A row no classifier
  // has touched shows Uncategorized, so Other (or Income) for it is a choice
  const handleOverride = useCallback((id: string, category: string, subcategory?: string) => {
    const tx = findTransaction(id)
    if (tx) change((prev) => withPick(prev, tx, category, subcategory))
  }, [findTransaction, change])

  // A store's pick (the Sort screen's) is its category alone. Every loaded row is given, so a
  // correction kept for one of the merchant's under its name from before goes (withMerchantCorrection)
  const handleSortStore = useCallback((id: string, category: string) => {
    const tx = findTransaction(id)
    if (tx) change((prev) => withMerchantCorrection(prev, tx, { category }, files.flatMap((f) => f.transactions)))
  }, [findTransaction, change, files])

  const handleRemember = useCallback((id: string) => {
    const tx = findTransaction(id)
    if (tx) change((prev) => withRemembered(prev, tx, files.flatMap((f) => f.transactions)))
  }, [findTransaction, change, files])

  const handleUndo = useCallback((id: string) => {
    const tx = findTransaction(id)
    if (tx) change((prev) => withRowCorrection(prev, tx))
  }, [findTransaction, change])

  const handleForget = useCallback((id: string) => {
    const tx = findTransaction(id)
    if (tx) change((prev) => withMerchantCorrection(prev, tx, undefined, files.flatMap((f) => f.transactions)))
  }, [findTransaction, change, files])

  const handleForgetAll = useCallback(() => change(() => NO_CORRECTIONS), [change])

  const handleCategorize = useCallback(async () => {
    // One run of Claude's at a time: the tax lens's shares the abort ref and the state
    if (!apiKey || toAsk.length === 0 || appState === 'categorizing') return
    setError(null)
    const uncategorized = toAsk

    setAppState('categorizing')
    setProgress({ done: 0, total: uncategorized.length })

    const controller = new AbortController()
    abortRef.current = controller

    try {
      const { categorizeTransactions } = await import('../lib/categorize')
      // A row Claude leaves out takes the offline layers' answer (lib/mergeCategorization.ts), the
      // dictionary's among them: a page opened on a saved visit hasn't loaded it with a file drop
      await loadMerchantDict().catch(() => {})
      const results = await categorizeTransactions(
        uncategorized,
        apiKey,
        (done, total) => setProgress({ done, total }),
        controller.signal,
      )

      setFiles((prev) => mergeCategorization(prev, results))
      setAppState('done')
      // Rows in a batch Claude declined get no answer (lib/categorize.ts)
      const answered = new Set(results.map((r) => r.id))
      const declined = uncategorized.filter((tx) => !answered.has(tx.id)).length
      if (declined > 0) setError(declinedNotice(declined, 'categorize'))
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Categorization failed'
      if (!controller.signal.aborted) setError(msg)
      setAppState('idle')
    } finally {
      setProgress(null)
      abortRef.current = null
    }
  }, [apiKey, toAsk, appState])

  const handleCancel = useCallback(() => {
    abortRef.current?.abort()
  }, [])

  // Queued after the files a load queued, so the updater sees their rows; duplicates take their
  // twins' answers (mergeCategorization)
  const applyAnswers = useCallback((answersFor: (rows: Transaction[]) => CategorizationAnswer[]) => {
    setFiles((prev) => mergeCategorization(prev, answersFor(prev.flatMap((f) => f.transactions).filter((tx) => !tx.duplicateOf))))
  }, [])

  return {
    files,
    allTransactions,
    hasCategorized,
    parseFailedFiles,
    error,
    setError,
    appState,
    progress,
    overrides,
    subcategories,
    correctionInfo: info,
    correctionCount: correctionCount(corrections),
    correctionsKept: keepCorrections && storageWorks,
    forClaude: toAsk,
    uncategorizedCount: toAsk.length,
    setAppState,
    abortRef,
    handleFiles,
    handleRemove,
    handleClearAll,
    handleOverride,
    handleRemember,
    handleSortStore,
    handleUndo,
    handleForget,
    handleForgetAll,
    handleCategorize,
    handleCancel,
    applyAnswers,
  }
}
