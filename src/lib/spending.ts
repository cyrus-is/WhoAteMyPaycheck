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
