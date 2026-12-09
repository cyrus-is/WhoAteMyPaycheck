import { useCallback, useMemo, useState } from 'react'
import type { Transaction } from '../lib/types'
import type { Budget } from '../lib/budget-types'
import type { DateRange } from '../components/DateFilter'
import { generateBudget, compareBudgetToActual, countMonths, budgetSource, budgetOverlay } from '../lib/budget'
import { dataRange } from '../lib/spending'
import type { BudgetComparisonResult } from '../lib/budget-types'
import { saveBudget, loadBudget, clearBudget } from '../lib/budgetStorage'

function toDateStr(d: Date): string {
  return d.toISOString().substring(0, 10)
}

export interface BudgetState {
  budget: Budget | null
  showBudgetOverlay: boolean
  setShowBudgetOverlay: (v: boolean) => void
  budgetComparison: BudgetComparisonResult | null
  hasEnoughHistory: boolean
  budgetOverlayMap: Record<string, number> | undefined
  handleGenerateBudget: () => void
  handleUpdateBudget: (updated: Budget) => void
  handleImportBudget: (imported: Budget) => void
  handleClearBudget: () => void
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
    const sourceRange = minDate && maxDate
      ? { start: minDate, end: maxDate }
      : { start: toDateStr(new Date()), end: toDateStr(new Date()) }
    const generated = generateBudget(budgetSource(allTransactions, overrides), sourceRange)
    setBudget(generated)
    saveBudget(generated)
  }, [hasCategorized, allTransactions, overrides, minDate, maxDate])

  const handleUpdateBudget = useCallback((updated: Budget) => {
    setBudget(updated)
    saveBudget(updated)
  }, [])

  const handleImportBudget = useCallback((imported: Budget) => {
    setBudget(imported)
    saveBudget(imported)
  }, [])

  const handleClearBudget = useCallback(() => {
    setBudget(null)
    clearBudget()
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
    handleImportBudget,
    handleClearBudget,
  }
}
