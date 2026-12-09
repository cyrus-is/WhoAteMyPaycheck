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

/** Average days in a month, to turn a span of days into months. */
export const DAYS_PER_MONTH = 30.44

/** A calendar date's day number (days since 1970-01-01), in local time. */
export function dayNumber(d: Date): number {
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000)
}

/** A "YYYY-MM-DD" date's day number. */
export function isoDayNumber(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000)
}

/** Each source file's span, its first to its last transaction's day number. */
export function fileSpans(transactions: Transaction[]): Map<string, [number, number]> {
  const spans = new Map<string, [number, number]>()
  for (const tx of transactions) {
    const day = dayNumber(tx.date)
    const span = spans.get(tx.sourceFile)
    if (!span) spans.set(tx.sourceFile, [day, day])
    else if (day < span[0]) span[0] = day
    else if (day > span[1]) span[1] = day
  }
  return spans
}

/** Days covered by the union of spans (both ends included), counting only days from `from` to `to`. */
export function coveredDays(spans: [number, number][], from = -Infinity, to = Infinity): number {
  const clipped = spans
    .map(([s, e]): [number, number] => [Math.max(s, from), Math.min(e, to)])
    .filter(([s, e]) => s <= e)
    .sort((a, b) => a[0] - b[0])
  let days = 0
  let end = -Infinity
  for (const [s, e] of clipped) {
    if (e <= end) continue
    days += e - Math.max(s, end + 1) + 1
    end = e
  }
  return days
}
