import type { Transaction } from './types'
import { EXPENSE_CATEGORIES } from './types'
import type { DateRange } from '../components/DateFilter'
import { displayCategory } from './classification'
import { monthKey, spendingAmount } from './spending'

export interface AnomalyResult {
  category: string
  direction: 'above' | 'below'
  /** Absolute percent change vs historical average, rounded to nearest integer */
  percentChange: number
  currentPerMonth: number
  historicalAvg: number
}

/**
 * Number of calendar months (fractional) spanned by a date range, both ends included: January
 * 1–31 is 31 days. Used to normalize a period total to a per-month rate.
 */
export function monthsInRange(start: string, end: string): number {
  const [sy, sm, sd] = start.split('-').map(Number)
  const [ey, em, ed] = end.split('-').map(Number)
  const days = (Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / 86_400_000 + 1
  return Math.max(days, 1) / 30.44
}

/**
 * Detect spending anomalies by comparing the current filtered period
 * (per-month normalized) against the historical monthly average across all
 * loaded transactions.
 *
 * Spending is counted as the Sankey counts it: categories as the user sees them (overrides first,
 * still-unclassified rows apart), debits added and refunds taken away. A category's historical
 * average is over every month of loaded history, so its quiet months count as zero.
 *
 * Requirements before a category is flagged:
 * - Spending in at least minHistoryMonths distinct months of history
 * - Change of at least threshold vs average
 * - Expense category only (no income, transfers)
 */
export function detectAnomalies(
  allTransactions: Transaction[],
  filteredTransactions: Transaction[],
  dateRange: DateRange,
  overrides: Record<string, string>,
  threshold = 0.15,
  minHistoryMonths = 2,
): AnomalyResult[] {
  if (!dateRange.start || !dateRange.end) return []

  // --- Historical averages from ALL transactions ---
  // monthlyTotals[category][YYYY-MM] = net spending in that month
  const monthlyTotals: Record<string, Record<string, number>> = {}
  const historyMonths = new Set<string>()

  for (const tx of allTransactions) {
    historyMonths.add(monthKey(tx.date))
    const cat = displayCategory(tx, overrides)
    if (!EXPENSE_CATEGORIES.has(cat)) continue
    const amount = spendingAmount(tx, cat)
    const mk = monthKey(tx.date)
    if (!monthlyTotals[cat]) monthlyTotals[cat] = {}
    monthlyTotals[cat][mk] = (monthlyTotals[cat][mk] ?? 0) + amount
  }

  // Mean monthly spend per category over every month of history, months without any counting as 0
  const historicalAvg: Record<string, number> = {}
  const historicalMonthCount: Record<string, number> = {}
  for (const [cat, byMonth] of Object.entries(monthlyTotals)) {
    const months = Object.values(byMonth)
    historicalMonthCount[cat] = months.filter((v) => v > 0).length
    historicalAvg[cat] = months.reduce((a, b) => a + b, 0) / historyMonths.size
  }

  // --- Current period totals from FILTERED transactions ---
  const currentTotal: Record<string, number> = {}
  for (const tx of filteredTransactions) {
    const cat = displayCategory(tx, overrides)
    if (!EXPENSE_CATEGORIES.has(cat)) continue
    currentTotal[cat] = (currentTotal[cat] ?? 0) + spendingAmount(tx, cat)
  }

  const months = monthsInRange(dateRange.start, dateRange.end)

  // --- Compare and flag anomalies ---
  const results: AnomalyResult[] = []
  const categories = new Set([...Object.keys(historicalAvg), ...Object.keys(currentTotal)])

  for (const cat of categories) {
    const avg = historicalAvg[cat] ?? 0
    const histMonths = historicalMonthCount[cat] ?? 0
    if (histMonths < minHistoryMonths) continue
    if (avg <= 0) continue

    // Refunds larger than the period's spending leave nothing spent, not a negative amount
    const current = Math.max(0, currentTotal[cat] ?? 0) / months
    const ratio = (current - avg) / avg

    if (Math.abs(ratio) < threshold) continue

    results.push({
      category: cat,
      direction: ratio > 0 ? 'above' : 'below',
      percentChange: Math.round(Math.abs(ratio) * 100),
      currentPerMonth: current,
      historicalAvg: avg,
    })
  }

  // Sort by magnitude descending
  return results.sort((a, b) => b.percentChange - a.percentChange)
}
