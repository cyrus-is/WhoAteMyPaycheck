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
 * The viewed range for per-month rates: its start moved up to the data's first day (minDate), so
 * a preset reaching back past the data ("Last year" over three months) doesn't dilute them; all of
 * the data when no range is set. The end stays as chosen: presets never end past the data, and
 * clipping a typed end, or one left after a file is removed, would scale its last few days up to
 * a month. Null when the range holds no data.
 */
export function dataRange(
  range: { start: string; end: string },
  minDate: string,
  maxDate: string,
): { start: string; end: string } | null {
  if (!minDate || !maxDate) return null
  const start = range.start && range.start > minDate ? range.start : minDate
  const end = range.end || maxDate
  return start <= end && start <= maxDate ? { start, end } : null
}
