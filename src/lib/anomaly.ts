import type { Transaction } from './types'
import { EXPENSE_CATEGORIES } from './types'
import type { DateRange } from '../components/DateFilter'
import { displayCategory } from './classification'
import { dataRange, localIso, monthKey, spendingAmount } from './spending'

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

/** A month's spending: its net, a month whose refunds exceed its spending counting as nothing spent. */
const spent = (net: number): number => Math.max(0, net)

/**
 * Detect spending anomalies by comparing the current filtered period (per-month normalized)
 * against the category's historical monthly average across all loaded transactions.
 *
 * Spending is counted as the Sankey counts it: categories as the user sees them (overrides first,
 * still-unclassified rows apart), debits added and refunds taken away; a month whose refunds
 * exceed its spending counts as nothing spent. The average is over the months the category had
 * spending in, leaving out the data's part-covered first and last months while enough whole
 * months remain. The current period's rate divides by the selected range, its start moved up to
 * the data's first day, so a preset reaching back past the data doesn't dilute it; a range
 * covering all of the data has nothing to compare with and gives no anomalies.
 *
 * Requirements before a category is flagged:
 * - Spending in at least minHistoryMonths distinct months of history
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
  if (!dateRange.start || !dateRange.end || allTransactions.length === 0) return []

  let first = allTransactions[0].date
  let last = first
  for (const tx of allTransactions) {
    if (tx.date < first) first = tx.date
    if (tx.date > last) last = tx.date
  }
  const minDate = localIso(first)
  const maxDate = localIso(last)
  const range = dataRange(dateRange, minDate, maxDate)
  if (!range || (range.start === minDate && range.end >= maxDate)) return []
  const months = monthsInRange(range.start, range.end)

  // The data's first and last months, when it covers only part of them: their spending is a
  // part-month's, so the average leaves them out while enough whole months remain
  const partial = new Set<string>()
  if (first.getDate() !== 1) partial.add(monthKey(first))
  if (new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1).getDate() !== 1) partial.add(monthKey(last))

  const history = netByMonth(allTransactions, overrides)
  const current = netByMonth(filteredTransactions, overrides)

  const results: AnomalyResult[] = []
  for (const [cat, byMonth] of history) {
    const spentIn = [...byMonth].map(([mk, net]): [string, number] => [mk, spent(net)]).filter(([, v]) => v > 0)
    if (spentIn.length < minHistoryMonths) continue
    const whole = spentIn.filter(([mk]) => !partial.has(mk))
    const used = (whole.length >= minHistoryMonths ? whole : spentIn).map(([, v]) => v)
    const avg = used.reduce((a, b) => a + b, 0) / used.length

    const currentTotal = [...(current.get(cat)?.values() ?? [])].reduce((a, net) => a + spent(net), 0)
    const currentPerMonth = currentTotal / months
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
