import { useCallback, useMemo, useRef, useState } from 'react'
import type { Transaction } from '../lib/types'
import type { TaxResult, TaxArea } from '../lib/lenses/types'
import { TAX_AREAS } from '../lib/lenses/types'
import { taxAreaName } from '../lib/lenses/taxAreas'
import { declinedNotice } from '../lib/claudeRequest'
import type { SavedVisit } from '../lib/savedVisit'

export interface TaxLensState {
  taxResults: TaxResult[] | null
  taxOverrides: Record<string, TaxArea>
  taxProgress: { done: number; total: number } | null
  taxColors: Record<string, string>
  taxCategoryMap: Record<string, string>
  handleTaxOverride: (id: string, taxArea: TaxArea) => void
  /** Drops the answers and picks, for a visit forgotten or sample data put away */
  reset: () => void
  /** Call when switching to tax-us lens to trigger fetch if needed. Returns true if fetch succeeded. */
  fetchTaxResults: (
    allTransactions: Transaction[],
    apiKey: string,
    abortRef: React.MutableRefObject<AbortController | null>,
    setError: (e: string | null) => void,
    setAppState: (s: 'idle' | 'loading' | 'categorizing' | 'done') => void,
  ) => Promise<boolean>
  filteredTaxCategoryMap: (
    filteredTransactions: Transaction[],
    overrides: Record<string, string>,
    activeLens: string,
  ) => Record<string, string>
}

/** `saved` is the visit the page loaded with, whose answers and picks it starts from */
export function useTaxLens(saved: Pick<SavedVisit, 'taxResults' | 'taxOverrides'> | null = null): TaxLensState {
  const [taxResults, setTaxResults] = useState<TaxResult[] | null>(saved?.taxResults ?? null)
  const [taxOverrides, setTaxOverrides] = useState<Record<string, TaxArea>>(saved?.taxOverrides ?? {})
  const [taxProgress, setTaxProgress] = useState<{ done: number; total: number } | null>(null)
  // Counts resets, so answers to a run started before one are dropped
  const resets = useRef(0)

  // Keyed by each area's name, as the chart's nodes are
  const taxColors = useMemo(
    () => Object.fromEntries(TAX_AREAS.map((a) => [taxAreaName(a.id), a.color])),
    [],
  )

  // Stable reference for building the tax category map from filtered transactions: each row's
  // area, by the name the chart shows
  const filteredTaxCategoryMap = useCallback(
    (
      filteredTransactions: Transaction[],
      overrides: Record<string, string>,
      activeLens: string,
    ): Record<string, string> => {
      if (activeLens !== 'tax-us' || !taxResults) return {}
      const resultMap = new Map(taxResults.map((r) => [r.id, r]))
      const result: Record<string, string> = {}
      for (const tx of filteredTransactions) {
        const spendingCategory = overrides[tx.id] ?? tx.category
        if (spendingCategory === 'Transfer') continue
        if (taxOverrides[tx.id]) {
          result[tx.id] = taxAreaName(taxOverrides[tx.id])
        } else {
          const taxResult = resultMap.get(tx.id)
          if (taxResult) result[tx.id] = taxAreaName(taxResult.taxArea)
        }
      }
      return result
    },
    [taxResults, taxOverrides],
  )

  // Memoized empty map — not actually used directly (App computes via filteredTaxCategoryMap)
  const taxCategoryMap: Record<string, string> = {}

  const handleTaxOverride = useCallback((id: string, taxArea: TaxArea) => {
    setTaxOverrides((prev) => ({ ...prev, [id]: taxArea }))
  }, [])

  const reset = useCallback(() => {
    resets.current++
    setTaxResults(null)
    setTaxOverrides({})
  }, [])

  const fetchTaxResults = useCallback(async (
    allTransactions: Transaction[],
    apiKey: string,
    abortRef: React.MutableRefObject<AbortController | null>,
    setError: (e: string | null) => void,
    setAppState: (s: 'idle' | 'loading' | 'categorizing' | 'done') => void,
  ): Promise<boolean> => {
    if (taxResults || !apiKey || allTransactions.length === 0) return true
    setError(null)
    setAppState('categorizing')
    setTaxProgress({ done: 0, total: allTransactions.length })
    const controller = new AbortController()
    abortRef.current = controller
    const resetsAtStart = resets.current
    try {
      // Lazy, as in useCategorization: the tax lens and the Anthropic SDK it imports load on
      // first use, not with the page
      const { taxCategorize } = await import('../lib/lenses/tax-us').catch(() => {
        // A tab opened before a redeploy asks for a chunk the host no longer serves
        throw new Error("The tax lens couldn't load. Reload the page and try again.")
      })
      const results = await taxCategorize(
        allTransactions,
        apiKey,
        (done, total) => setTaxProgress({ done, total }),
        controller.signal,
      )
      // A run cancelled during its last batches still answers: not for a visit forgotten meanwhile
      if (resets.current !== resetsAtStart) return false
      setTaxResults(results)
      const declined = results.filter((r) => r.declined).length
      if (declined > 0) setError(declinedNotice(declined, 'tax'))
      return true
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(e instanceof Error ? e.message : 'Tax categorization failed')
      }
      return false
    } finally {
      setTaxProgress(null)
      setAppState('done')
      abortRef.current = null
    }
  }, [taxResults])

  return {
    taxResults,
    taxOverrides,
    taxProgress,
    taxColors,
    taxCategoryMap,
    handleTaxOverride,
    reset,
    fetchTaxResults,
    filteredTaxCategoryMap,
  }
}
