import type { Transaction } from './types'
import { EXPENSE_CATEGORIES } from './types'
import { displayCategory } from './classification'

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

/**
 * Each category's spending as the Sankey draws it: its debits less its refunds, by the category
 * each transaction shows as (displayCategory under `overrides`). Every category with a debit or a
 * refund is listed, whatever its total; the Sankey draws those above zero. Debits' categories come
 * first, in the order of their first debit, then categories with refunds only: the order the
 * Sankey lists its category nodes in. Each total is rounded to the cent, so refunds that cancel a
 * purchase leave exactly 0, not float noise a hair above it.
 */
export function spendingByCategory(transactions: Transaction[], overrides: Record<string, string>): Map<string, number> {
  const totals = new Map<string, number>()
  for (const type of ['debit', 'credit'] as const) {
    for (const tx of transactions) {
      if (tx.type !== type) continue
      const category = displayCategory(tx, overrides)
      // Not spending: a transfer, or money coming in that isn't a refund
      if (category === 'Transfer' || (type === 'credit' && !EXPENSE_CATEGORIES.has(category))) continue
      totals.set(category, (totals.get(category) ?? 0) + spendingAmount(tx, category))
    }
  }
  // `|| 0` turns a rounded -0 into 0
  for (const [category, total] of totals) totals.set(category, Math.round(total * 100) / 100 || 0)
  return totals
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
