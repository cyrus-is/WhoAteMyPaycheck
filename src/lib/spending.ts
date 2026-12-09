import type { Transaction } from './types'
import { EXPENSE_CATEGORIES } from './types'

/**
 * What a transaction adds to spending in `category`, the category it shows as (displayCategory):
 * a debit adds its amount; a refund, a credit with an expense category, takes its amount away,
 * as the Sankey nets it; income and transfers add nothing.
 */
export function spendingAmount(tx: Transaction, category: string): number {
  if (category === 'Transfer') return 0
  if (tx.type === 'debit') return tx.amount
  return EXPENSE_CATEGORIES.has(category) ? -tx.amount : 0
}

/** "YYYY-MM" for a date, in local time. */
export function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** "YYYY-MM-DD" for a date, in local time. */
export function localIso(d: Date): string {
  return `${monthKey(d)}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * The part of `range` the loaded data covers: clipped to [minDate, maxDate], or all of the data
 * when no range is set. Null when there is no data in it. Per-month rates divide by this range's
 * months, so a preset that reaches past the data doesn't dilute them.
 */
export function dataRange(
  range: { start: string; end: string },
  minDate: string,
  maxDate: string,
): { start: string; end: string } | null {
  if (!minDate || !maxDate) return null
  const start = range.start && range.start > minDate ? range.start : minDate
  const end = range.end && range.end < maxDate ? range.end : maxDate
  return start <= end ? { start, end } : null
}
