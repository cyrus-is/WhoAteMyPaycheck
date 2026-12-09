import type { Transaction } from './types'
import { EXPENSE_CATEGORIES } from './types'
import type { DateRange } from '../components/DateFilter'
import { displayCategory } from './classification'
import { DAYS_PER_MONTH, coveredDays, fileSpans, isoDayNumber, monthKey, spendingAmount } from './spending'

export interface AnomalyResult {
  category: string
  direction: 'above' | 'below'
  /** Absolute percent change vs historical average, rounded to nearest integer */
  percentChange: number
  currentPerMonth: number
  historicalAvg: number
}

/** Net spending per category and calendar month, by the category each transaction shows as. */
function netByMonth(transactions: Transaction[], overrides: Record<string, string>): Map<string, Map<string, number>> {
  const byCategory = new Map<string, Map<string, number>>()
  for (const tx of transactions) {
    const cat = displayCategory(tx, overrides)
    if (!EXPENSE_CATEGORIES.has(cat)) continue
    let months = byCategory.get(cat)
    if (!months) byCategory.set(cat, (months = new Map()))
    const mk = monthKey(tx.date)
    months.set(mk, (months.get(mk) ?? 0) + spendingAmount(tx, cat))
  }
  return byCategory
}

/** Total spending over the months, a month whose refunds exceed its spending counting as nothing spent. */
function spentTotal(months: Map<string, number> | undefined): number {
  let total = 0
  for (const net of months?.values() ?? []) total += Math.max(0, net)
  return total
}

/**
 * Detect spending anomalies by comparing the current filtered period
 * (per-month normalized) against the historical monthly average across all
 * loaded transactions.
 *
 * Spending is counted as the Sankey counts it: categories as the user sees them (overrides first,
 * still-unclassified rows apart), debits added and refunds taken away; a month whose refunds
 * exceed its spending counts as nothing spent. Both rates are per month of data: a category's
 * history is divided by the days covered by the files it appears in, and the current period by
 * the days of the range those files cover, so a partial month at either end of an export, or a
 * card file shorter than the checking file, doesn't dilute the average.
 *
 * Requirements before a category is flagged:
 * - Spending in at least minHistoryMonths distinct months of history
 * - Data from its files in the selected range
 * - Change of at least threshold vs average, and of at least minChange dollars a month
 * - Expense category only (no income, transfers)
 *
 * Sorted by the dollar change, largest first.
 */
export function detectAnomalies(
  allTransactions: Transaction[],
  filteredTransactions: Transaction[],
  dateRange: DateRange,
  overrides: Record<string, string>,
  threshold = 0.15,
  minHistoryMonths = 2,
  minChange = 10,
): AnomalyResult[] {
  if (!dateRange.start || !dateRange.end) return []

  const history = netByMonth(allTransactions, overrides)
  const current = netByMonth(filteredTransactions, overrides)
  const spans = fileSpans(allTransactions)
  const filesByCategory = new Map<string, Set<string>>()
  for (const tx of allTransactions) {
    const cat = displayCategory(tx, overrides)
    if (!EXPENSE_CATEGORIES.has(cat)) continue
    let files = filesByCategory.get(cat)
    if (!files) filesByCategory.set(cat, (files = new Set()))
    files.add(tx.sourceFile)
  }
  const rangeFrom = isoDayNumber(dateRange.start)
  const rangeTo = isoDayNumber(dateRange.end)

  const results: AnomalyResult[] = []
  for (const [cat, months] of history) {
    if ([...months.values()].filter((v) => v > 0).length < minHistoryMonths) continue

    const catSpans = [...(filesByCategory.get(cat) ?? [])].map((f) => spans.get(f)!)
    const historyMonths = coveredDays(catSpans) / DAYS_PER_MONTH
    const currentMonths = coveredDays(catSpans, rangeFrom, rangeTo) / DAYS_PER_MONTH
    if (currentMonths === 0) continue  // none of its files reach into the range

    const avg = spentTotal(months) / historyMonths
    if (avg <= 0) continue
    const currentPerMonth = spentTotal(current.get(cat)) / currentMonths
    const ratio = (currentPerMonth - avg) / avg
    if (Math.abs(ratio) < threshold || Math.abs(currentPerMonth - avg) < minChange) continue

    results.push({
      category: cat,
      direction: ratio > 0 ? 'above' : 'below',
      percentChange: Math.round(Math.abs(ratio) * 100),
      currentPerMonth,
      historicalAvg: avg,
    })
  }

  return results.sort(
    (a, b) => Math.abs(b.currentPerMonth - b.historicalAvg) - Math.abs(a.currentPerMonth - a.historicalAvg),
  )
}
