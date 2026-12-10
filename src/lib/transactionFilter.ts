import type { Transaction } from './types'
import { categoryLabel, displayCategory } from './classification'
import { decodeEntities } from './htmlEntities'
import { isUnsortedPurchase, storeName } from './unsorted'

/** What the transaction table is narrowed to. Each part that is set must match. */
export interface TransactionQuery {
  /** Words to find in a row's store name, description, category, subcategory, source file or amount */
  search: string
  /** A category as the table shows it, or '' for every category */
  category: string
  /** The rows of the chart flow or node the user clicked, or null for no such limit */
  ids: ReadonlySet<string> | null
  /** Only the purchases not sorted yet: the rows the Not sorted yet line counts (unsorted.ts) */
  unsorted: boolean
}

/** The rows that match every part of the query that is set, in their order. */
export function filterTransactions(
  rows: Transaction[],
  query: TransactionQuery,
  overrides: Record<string, string>,
): Transaction[] {
  const words = query.search
    .toLowerCase()
    .split(/\s+/)
    // An amount as the table shows it, −$1,234.50 (a minus sign, or a typed hyphen), is found as 1234.50
    .map((w) => w.replace(/^[+\-−](?=\$?\d)/, '').replace(/[$,]/g, ''))
    .filter(Boolean)
  if (words.length === 0 && query.category === '' && query.ids === null && !query.unsorted) return rows
  return rows.filter((tx) => {
    if (query.ids !== null && !query.ids.has(tx.id)) return false
    if (query.unsorted && !isUnsortedPurchase(tx, overrides)) return false
    const category = displayCategory(tx, overrides)
    if (query.category !== '' && category !== query.category) return false
    const text = searchText(tx, category, overrides)
    return words.every((w) => text.includes(w))
  })
}

/** The categories the rows show under, in the alphabetical order of their names on screen (categoryLabel). */
export function categoriesIn(rows: Transaction[], overrides: Record<string, string>): string[] {
  return [...new Set(rows.map((tx) => displayCategory(tx, overrides)))]
    .sort((a, b) => categoryLabel(a).localeCompare(categoryLabel(b)))
}

function searchText(tx: Transaction, category: string, overrides: Record<string, string>): string {
  // A corrected row loses the app's subcategory with the app's category, as CategoryCell shows it
  const override = overrides[tx.id]
  const subcategory = override === undefined || override === tx.category ? tx.subcategory : ''
  // The store's name and the description as the table shows them, HTML entities decoded, and the
  // category by its name on screen
  return [storeName(tx), decodeEntities(tx.description), categoryLabel(category), subcategory, tx.sourceFile, tx.amount.toFixed(2)]
    .join(' ').toLowerCase()
}
