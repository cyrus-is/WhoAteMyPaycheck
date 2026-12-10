import type { Transaction } from './types'

/** The category parser.ts gives a row before any classification layer runs. */
export function defaultCategory(type: Transaction['type']): string {
  return type === 'credit' ? 'Income' : 'Other'
}

/**
 * categorize.ts's stand-in for a row Claude left out of its reply: "Other" with no subcategory.
 * Not an answer: it isn't cached, and the row is left unanswered so it is retried.
 */
export function isSkippedPlaceholder(answer: { category: string; subcategory: string }): boolean {
  return answer.category === 'Other' && answer.subcategory === ''
}

/**
 * A transaction still sitting at parser.ts's type-based default (Income for credit / Other
 * for debit) with no subcategory has not been touched by any classification layer yet. This
 * also covers the categorize.ts Claude-failure fallback, which writes {category: 'Other',
 * subcategory: ''} for any transaction (debit or credit) missing from a batch response.
 */
export function isUnclassifiedDefault(tx: Transaction): boolean {
  return (
    tx.subcategory === '' &&
    (tx.category === 'Other' || (tx.type === 'credit' && tx.category === 'Income'))
  )
}

/**
 * The category of rows no classifier has sorted yet. The key stays "Uncategorized", as stored
 * hidden-category sets hold it; on screen it goes by "Not sorted yet" (categoryLabel).
 */
export const UNSORTED = 'Uncategorized'

/**
 * The category a transaction should display as: the user's override if present, otherwise
 * UNSORTED for still-unclassified transactions instead of silently blending them into
 * a real category. Shared by the Sankey, visibility toggle, and transaction table so they
 * agree on the same name (docs/product-review-fable.md §5 PR-2's "Uncategorized" sink node).
 */
export function displayCategory(tx: Transaction, overrides: Record<string, string>): string {
  const overrideCategory = overrides[tx.id]
  if (overrideCategory !== undefined) return overrideCategory
  return isUnclassifiedDefault(tx) ? UNSORTED : tx.category
}

/** The name a category goes by on screen: "Not sorted yet" for UNSORTED, any other as it is */
export function categoryLabel(category: string): string {
  return category === UNSORTED ? 'Not sorted yet' : category
}
