import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { LoadedFile } from '../lib/types'
import type { CategorizationMode } from '../components/CategorizationModeSelector'
import { readCsvFile } from '../lib/readCsv'
import { detectFormat, parseTransactions } from '../lib/parser'
import { loadMerchantDict } from '../lib/merchantDict'
import { classifyOffline } from '../lib/classifyOffline'
import { sameExport, uniqueName } from '../lib/dedupe'
import { mergeCategorization } from '../lib/mergeCategorization'

let fileCounter = 0

type AppState = 'idle' | 'loading' | 'categorizing' | 'done'

export interface CategorizationState {
  files: LoadedFile[]
  allTransactions: LoadedFile['transactions']
  /** Rows left out because an earlier export of the same account already holds them */
  duplicateCount: number
  hasCategorized: boolean
  parseFailedFiles: LoadedFile[]
  error: string | null
  setError: (e: string | null) => void
  appState: AppState
  progress: { done: number; total: number } | null
  overrides: Record<string, string>
  categorizationMode: CategorizationMode
  setCategorizationMode: (m: CategorizationMode) => void
  lastCategorizedMode: CategorizationMode | null
  modeChanged: boolean
  uncategorizedCount: number
  percentCategorized: number
  showCategorizeBtn: boolean
  setAppState: (s: AppState) => void
  abortRef: React.MutableRefObject<AbortController | null>
  handleFiles: (newFiles: File[]) => Promise<void>
  handleRemove: (id: string) => void
  handleClearAll: () => void
  handleOverride: (id: string, category: string) => void
  handleCategorize: () => Promise<void>
  handleCancel: () => void
}

export function useCategorization(apiKey: string): CategorizationState {
  const [files, setFiles] = useState<LoadedFile[]>([])
  const [error, setError] = useState<string | null>(null)
  const [appState, setAppState] = useState<AppState>('idle')
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [overrides, setOverrides] = useState<Record<string, string>>({})
  const [categorizationMode, setCategorizationMode] = useState<CategorizationMode>('simple')
  const [lastCategorizedMode, setLastCategorizedMode] = useState<CategorizationMode | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  // Rows an earlier export of the same account already holds (lib/dedupe.ts) are left out
  const allTransactions = useMemo(
    () => files.flatMap((f) => f.transactions).filter((tx) => !tx.duplicateOf),
    [files],
  )
  const duplicateCount = useMemo(
    () => files.reduce((n, f) => n + f.transactions.filter((tx) => tx.duplicateOf).length, 0),
    [files],
  )

  // A held Transfer keeps its classification in beforeTransfer, so a categorized row that pairs
  // still counts.
  const hasCategorized = allTransactions.some((tx) => (tx.beforeTransfer ?? tx).subcategory !== '')

  const parseFailedFiles = files.filter(
    (f) => f.parseError !== undefined || ((f.rawRows?.length ?? 0) > 0 && f.transactions.length === 0),
  )

  const modeChanged =
    hasCategorized && lastCategorizedMode !== null && lastCategorizedMode !== categorizationMode

  const nonTransferCount = allTransactions.filter((tx) => tx.category !== 'Transfer').length

  const actualUncategorizedCount =
    allTransactions.filter((tx) => tx.subcategory === '' && tx.category !== 'Transfer').length

  const uncategorizedCount = modeChanged ? nonTransferCount : actualUncategorizedCount

  // Based on actualUncategorizedCount (not the modeChanged-inflated uncategorizedCount) and
  // capped below 100 while any transaction remains uncategorized, so the banner never claims
  // full coverage for a mode switch or a rounding-up remainder.
  const percentCategorized = nonTransferCount === 0
    ? 0
    : actualUncategorizedCount === 0
      ? 100
      : Math.min(99, Math.round(((nonTransferCount - actualUncategorizedCount) / nonTransferCount) * 100))

  const showCategorizeBtn =
    (uncategorizedCount > 0 || modeChanged) && !!apiKey && appState !== 'categorizing'

  // Reset to idle when files change
  useEffect(() => {
    if (appState === 'done') setAppState('idle')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files.length])

  const handleFiles = useCallback(async (newFiles: File[]) => {
    setError(null)
    setAppState('loading')
    try {
      const loaded = await Promise.all(
        newFiles.map(async (f): Promise<LoadedFile> => {
          const { headers, rows, noHeaderRow } = await readCsvFile(f)
          const failed = (parseError: string): LoadedFile => ({
            id: `file-${++fileCounter}`,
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
              id: `file-${++fileCounter}`,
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
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to read file')
    } finally {
      setAppState('idle')
    }
  }, [])

  const handleRemove = useCallback((id: string) => {
    // A row that duplicated one in the removed export counts in its place, with its classification
    // (mirrored already: lib/dedupe.ts) and the user's override of it
    const removed = new Set(files.find((f) => f.id === id)?.transactions.map((tx) => tx.id) ?? [])
    const twins = files.flatMap((f) => f.transactions).filter((tx) => tx.duplicateOf && removed.has(tx.duplicateOf))
    setOverrides((prev) => {
      const carried = twins.filter((tx) => prev[tx.duplicateOf!] !== undefined && prev[tx.id] === undefined)
      if (carried.length === 0) return prev
      return { ...prev, ...Object.fromEntries(carried.map((tx) => [tx.id, prev[tx.duplicateOf!]])) }
    })
    setFiles((prev) => classifyOffline(prev.filter((f) => f.id !== id)))
  }, [files])

  const handleClearAll = useCallback(() => {
    setFiles([])
    setOverrides({})
    setError(null)
    setLastCategorizedMode(null)
  }, [])

  const handleOverride = useCallback((id: string, category: string) => {
    setOverrides((prev) => ({ ...prev, [id]: category }))
  }, [])

  const handleCategorize = useCallback(async () => {
    if (!apiKey || allTransactions.length === 0) return
    setError(null)

    const modeChangedRun =
      hasCategorized && lastCategorizedMode !== null && lastCategorizedMode !== categorizationMode
    const uncategorized = allTransactions.filter(
      (tx) => tx.category !== 'Transfer' && (modeChangedRun || tx.subcategory === ''),
    )
    if (uncategorized.length === 0) return
    const heldAtStart = new Set(allTransactions.filter((tx) => tx.category === 'Transfer').map((tx) => tx.id))

    setAppState('categorizing')
    setProgress({ done: 0, total: uncategorized.length })

    const controller = new AbortController()
    abortRef.current = controller

    try {
      const { categorizeTransactions } = await import('../lib/categorize')
      const results = await categorizeTransactions(
        uncategorized,
        apiKey,
        (done, total) => setProgress({ done, total }),
        controller.signal,
        categorizationMode,
      )

      setFiles((prev) => mergeCategorization(prev, results, { modeChangedRun, heldAtStart }))
      setLastCategorizedMode(categorizationMode)
      setAppState('done')
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Categorization failed'
      if (!controller.signal.aborted) setError(msg)
      setAppState('idle')
    } finally {
      setProgress(null)
      abortRef.current = null
    }
  }, [apiKey, allTransactions, categorizationMode, hasCategorized, lastCategorizedMode])

  const handleCancel = useCallback(() => {
    abortRef.current?.abort()
  }, [])

  return {
    files,
    allTransactions,
    duplicateCount,
    hasCategorized,
    parseFailedFiles,
    error,
    setError,
    appState,
    progress,
    overrides,
    categorizationMode,
    setCategorizationMode,
    lastCategorizedMode,
    modeChanged,
    uncategorizedCount,
    percentCategorized,
    showCategorizeBtn,
    setAppState,
    abortRef,
    handleFiles,
    handleRemove,
    handleClearAll,
    handleOverride,
    handleCategorize,
    handleCancel,
  }
}
