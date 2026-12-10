import { useCallback, useMemo, useState } from 'react'
import type { Transaction } from '../lib/types'
import type { Budget, BudgetComparisonResult, BudgetLineType } from '../lib/budget-types'
import type { DateRange } from '../lib/dateRange'
import { generateBudget, compareBudgetToActual, countMonths, budgetSource, budgetOverlay } from '../lib/budget'
import { budgetStores } from '../lib/budgetStores'
import { retypeLine } from '../lib/retypeLine'
import { dataRange, localIso } from '../lib/spending'
import { saveBudget, loadBudget, clearBudget } from '../lib/budgetStorage'
import { loadStoreTypes, saveStoreTypes } from '../lib/storeTypes'

export interface BudgetState {
  budget: Budget | null
  showBudgetOverlay: boolean
  setShowBudgetOverlay: (v: boolean) => void
  budgetComparison: BudgetComparisonResult | null
  hasEnoughHistory: boolean
  budgetOverlayMap: Record<string, number> | undefined
  handleGenerateBudget: () => void
  handleUpdateBudget: (updated: Budget) => void
  /**
   * Change an expense line's type, as Regenerate Budget would then have it (retypeLine). The type
   * picked for the line's store, or category, is kept in this browser (storeTypes.ts), so that
   * Regenerate Budget keeps it too
   */
  handleRetypeLine: (index: number, type: BudgetLineType) => void
  handleImportBudget: (imported: Budget) => void
  /** Clear the budget, and the types picked for its lines: a budget made after follows its rows alone */
  handleClearBudget: () => void
}

/** The days a budget is made from: the loaded data's, or today with none */
function sourceRangeOf(minDate: string, maxDate: string): { start: string; end: string } {
  return minDate && maxDate
    ? { start: minDate, end: maxDate }
    : { start: localIso(new Date()), end: localIso(new Date()) }
}

export function useBudget(
  allTransactions: Transaction[],
  filteredTransactions: Transaction[],
  hasCategorized: boolean,
  overrides: Record<string, string>,
  minDate: string,
  maxDate: string,
  dateRange: DateRange,
  activeLens: string,
): BudgetState {
  const [budget, setBudget] = useState<Budget | null>(() => loadBudget())
  const [showBudgetOverlay, setShowBudgetOverlay] = useState(false)

  // The viewed range with its start moved up to the loaded data, so a preset reaching back past it
  // doesn't count months with no data (see dataRange)
  const viewRange = useMemo(() => dataRange(dateRange, minDate, maxDate), [dateRange, minDate, maxDate])

  const budgetComparison = useMemo(() => {
    if (!budget || !hasCategorized || filteredTransactions.length === 0) return null
    if (!dateRange.start || !dateRange.end || !viewRange) return null
    return compareBudgetToActual(budget, filteredTransactions, overrides, viewRange, allTransactions)
  }, [budget, hasCategorized, filteredTransactions, overrides, dateRange, viewRange, allTransactions])

  const hasEnoughHistory = useMemo(() => {
    if (!minDate || !maxDate) return false
    return countMonths(minDate, maxDate) >= 3
  }, [minDate, maxDate])

  // Scaled to the viewed range's months of data: the Sankey's nodes are totals over that range
  const budgetOverlayMap = useMemo(() => {
    if (!budget || !showBudgetOverlay || activeLens !== 'spending' || !viewRange) return undefined
    return budgetOverlay(budget, countMonths(viewRange.start, viewRange.end))
  }, [budget, showBudgetOverlay, activeLens, viewRange])

  const handleGenerateBudget = useCallback(() => {
    if (!hasCategorized || allTransactions.length === 0) return
    // The types picked for lines, as kept now: another tab may have picked one
    const generated = generateBudget(budgetSource(allTransactions, overrides), sourceRangeOf(minDate, maxDate), loadStoreTypes())
    setBudget(generated)
    saveBudget(generated)
  }, [hasCategorized, allTransactions, overrides, minDate, maxDate])

  const handleUpdateBudget = useCallback((updated: Budget) => {
    setBudget(updated)
    saveBudget(updated)
  }, [])

  const handleRetypeLine = useCallback((index: number, type: BudgetLineType) => {
    if (!budget || budget.expenses[index]?.type === type) return
    const { start, end } = sourceRangeOf(minDate, maxDate)
    const rows = { stores: budgetStores(budgetSource(allTransactions, overrides)), months: countMonths(start, end) }
    const { budget: updated, picks } = retypeLine(budget, index, type, rows, loadStoreTypes())
    saveStoreTypes(picks)
    setBudget(updated)
    saveBudget(updated)
  }, [budget, allTransactions, overrides, minDate, maxDate])

  const handleImportBudget = useCallback((imported: Budget) => {
    setBudget(imported)
    saveBudget(imported)
  }, [])

  const handleClearBudget = useCallback(() => {
    setBudget(null)
    clearBudget()
    saveStoreTypes({})
  }, [])

  return {
    budget,
    showBudgetOverlay,
    setShowBudgetOverlay,
    budgetComparison,
    hasEnoughHistory,
    budgetOverlayMap,
    handleGenerateBudget,
    handleUpdateBudget,
    handleRetypeLine,
    handleImportBudget,
    handleClearBudget,
  }
}
