import type { Transaction } from './types'
import { EXPENSE_CATEGORIES } from './types'
import { displayCategory, UNSORTED } from './classification'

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
 * first, in the order of their first debit, then categories with refunds only. Each total is
 * rounded to the cent, so refunds that cancel a purchase leave exactly 0, not float noise a hair
 * above it.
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
  for (const [category, total] of totals) totals.set(category, toCents(total))
  return totals
}

/** An amount rounded to the cent, so float noise can't leave a hair above or below it */
export function toCents(amount: number): number {
  // `|| 0` turns a rounded -0 into 0
  return Math.round(amount * 100) / 100 || 0
}

/**
 * Whether a transaction is money coming in, given the category it shows as (displayCategory): a
 * credit that is neither a transfer nor a refund. A credit not sorted yet counts as money in.
 */
export function isIncome(tx: Transaction, category: string): boolean {
  return tx.type === 'credit' && category !== 'Transfer' && !EXPENSE_CATEGORIES.has(category)
}

/** What came in and what went out over some rows, whichever way the chart groups them */
export interface FlowTotals {
  /** Credits that are neither transfers nor refunds */
  cameIn: number
  /** Each spending category's purchases less its refunds, counted where that is above $0 */
  wentOut: number
  /** The spending categories that make up wentOut, with their totals, as spendingByCategory gives them */
  byCategory: Map<string, number>
}

/**
 * What came in and what went out, by the category each row shows as (displayCategory under
 * `overrides`). Transfers count in neither. A refund takes its amount from its category, and a
 * category its refunds bring to $0 or less counts for nothing, as the chart leaves it out: the
 * refund past $0 isn't money in. What's left over is cameIn less wentOut.
 */
export function flowTotals(transactions: Transaction[], overrides: Record<string, string>): FlowTotals {
  const byCategory = new Map([...spendingByCategory(transactions, overrides)].filter(([, total]) => total > 0))
  let cameIn = 0
  for (const tx of transactions) if (isIncome(tx, displayCategory(tx, overrides))) cameIn += tx.amount
  let wentOut = 0
  for (const total of byCategory.values()) wentOut += total
  return { cameIn: toCents(cameIn), wentOut: toCents(wentOut), byCategory }
}

/**
 * Spending categories in the order the chart draws them, top to bottom: biggest first, then the
 * rows not sorted yet. Equal ones keep their order.
 */
export function inChartOrder<T>(items: T[], name: (item: T) => string, amount: (item: T) => number): T[] {
  return [...items].sort((a, b) => Number(name(a) === UNSORTED) - Number(name(b) === UNSORTED) || amount(b) - amount(a))
}

/**
 * The categories the category filter lists, with the totals the spending chart draws them with,
 * in its order: each spending category it draws, and a hidden one whatever its total, so it can be
 * shown again. A shown one its refunds bring to $0 or less isn't drawn, so isn't listed.
 */
export function categoryChips(
  transactions: Transaction[],
  overrides: Record<string, string>,
  hidden: ReadonlySet<string>,
): { name: string; amount: number }[] {
  const listed = [...spendingByCategory(transactions, overrides)]
    .filter(([name, amount]) => (amount > 0 || hidden.has(name)) && (name === UNSORTED || EXPENSE_CATEGORIES.has(name)))
    .map(([name, amount]) => ({ name, amount }))
  return inChartOrder(listed, (c) => c.name, (c) => c.amount)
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
