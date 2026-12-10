import type { Category, Transaction } from '../types'
import { displayCategory, UNSORTED } from '../classification'
import { isIncome } from '../spending'
import { ESSENTIALS_BUCKETS } from './types'
import type { EssentialsBucket } from './types'

const BUCKET_MAP: Record<Category, EssentialsBucket> = {
  // Hard to reduce — locked-in recurring costs
  Housing:       'fixed-essential',
  Childcare:     'fixed-essential',
  Education:     'fixed-essential',
  Health:        'fixed-essential',
  // Necessary but amount varies month to month
  Groceries:     'variable-essential',
  Transport:     'variable-essential',
  // Recurring discretionary — easy to cancel or reduce
  Subscriptions: 'easy-cut',
  Dining:        'easy-cut',
  Entertainment: 'easy-cut',
  // One-off optional spending
  Shopping:      'discretionary',
  Travel:        'discretionary',
  Other:         'discretionary',
  // Non-expense categories — should not appear on expense side but map safely
  Income:        'discretionary',
  Transfer:      'discretionary',
}

export function mapToEssentialsBucket(category: string): EssentialsBucket {
  return BUCKET_MAP[category as Category] ?? 'discretionary'
}

const GROUP_NAMES = Object.fromEntries(ESSENTIALS_BUCKETS.map((b) => [b.id, b.label])) as Record<EssentialsBucket, string>

/** The name of a category's Essentials group, as the chart shows it: "Easy Cut" for Dining */
export function essentialsGroupName(category: string): string {
  return GROUP_NAMES[mapToEssentialsBucket(category)]
}

/** Each Essentials group's color, by the name the chart shows */
export const ESSENTIALS_COLORS: Record<string, string> = Object.fromEntries(ESSENTIALS_BUCKETS.map((b) => [b.label, b.color]))

/**
 * The Essentials group each row's spending is drawn under, by row id, from the category the row
 * shows as. Rows not sorted yet are left out, so the chart draws them as such rather than inflate
 * Discretionary; so are money in and transfers, which aren't spending.
 */
export function essentialsGroups(rows: Transaction[], overrides: Record<string, string>): Record<string, string> {
  const groups: Record<string, string> = {}
  for (const tx of rows) {
    const category = displayCategory(tx, overrides)
    if (category === 'Transfer' || category === UNSORTED || isIncome(tx, category)) continue
    groups[tx.id] = essentialsGroupName(category)
  }
  return groups
}
