import type { TableRow } from './tableRows'
import { categoryLabel } from './classification'

/** An order the transaction table can list its rows in */
export type TableSort =
  | 'newest'
  | 'oldest'
  | 'largest'
  | 'smallest'
  | 'store-az'
  | 'store-za'
  | 'category-az'
  | 'category-za'

/** What each order is called on screen */
export const SORT_LABELS: Record<TableSort, string> = {
  newest: 'Newest first',
  oldest: 'Oldest first',
  largest: 'Largest amount',
  smallest: 'Smallest amount',
  'store-az': 'Store A–Z',
  'store-za': 'Store Z–A',
  'category-az': 'Category A–Z',
  'category-za': 'Category Z–A',
}

/** The orders the Order menu offers. The others are a column header's second click */
export const SORT_MENU: TableSort[] = ['newest', 'oldest', 'largest', 'smallest', 'store-az', 'category-az']

/** A column of the table whose header sets the order */
export type SortColumn = 'date' | 'store' | 'category' | 'amount'

// Each column's two orders: the one a first click sets, then the one a second click turns it to
const COLUMN_ORDERS: Record<SortColumn, [TableSort, TableSort]> = {
  date: ['newest', 'oldest'],
  store: ['store-az', 'store-za'],
  category: ['category-az', 'category-za'],
  amount: ['largest', 'smallest'],
}

/**
 * The order a click on a column's header sets: the column's first order, as Newest first or
 * Store A–Z, or the other way round when the rows are already listed by that column
 */
export function sortByColumn(column: SortColumn, sort: TableSort): TableSort {
  const [first, second] = COLUMN_ORDERS[column]
  return sort === first ? second : first
}

// The orders that run from the latest, largest or last in the alphabet down
const DESCENDING: ReadonlySet<TableSort> = new Set<TableSort>(['newest', 'largest', 'store-za', 'category-za'])

/** Which way a column's header says the rows run (aria-sort); undefined for a column they aren't listed by */
export function columnDirection(column: SortColumn, sort: TableSort): 'ascending' | 'descending' | undefined {
  if (!COLUMN_ORDERS[column].includes(sort)) return undefined
  return DESCENDING.has(sort) ? 'descending' : 'ascending'
}

/** What a row is ordered by */
export interface SortKeys {
  time: number
  /** The amount, whichever way the money moved */
  size: number
  store: string
  /** Its category as the table names it: "Not sorted yet" for one not sorted */
  category: string
  /** Its part of the category as the table shows it: '' for none */
  part: string
}

export function sortKeys(row: TableRow): SortKeys {
  return {
    time: row.tx.date.getTime(),
    size: row.tx.amount,
    store: row.store,
    category: categoryLabel(row.category),
    part: row.part,
  }
}

// Names as the reader's language orders them, case aside, and "Store 9" before "Store 10"
const names = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })

const byCategory = (a: SortKeys, b: SortKeys) => names.compare(a.category, b.category) || names.compare(a.part, b.part)

const ORDERS: Record<TableSort, (a: SortKeys, b: SortKeys) => number> = {
  newest: (a, b) => b.time - a.time,
  oldest: (a, b) => a.time - b.time,
  largest: (a, b) => b.size - a.size,
  smallest: (a, b) => a.size - b.size,
  'store-az': (a, b) => names.compare(a.store, b.store),
  'store-za': (a, b) => names.compare(b.store, a.store),
  'category-az': byCategory,
  'category-za': (a, b) => byCategory(b, a),
}

/** Compares two rows' keys in an order: rows alike in it go newest first */
export function compareRows(sort: TableSort): (a: SortKeys, b: SortKeys) => number {
  const order = ORDERS[sort]
  return (a, b) => order(a, b) || b.time - a.time
}

/**
 * The rows in an order. Rows alike in it, and of one day, stay in the order given. A row in `held`
 * is placed by the keys held for it rather than its own: where it was before its category changed.
 */
export function sortRows(rows: TableRow[], sort: TableSort, held?: ReadonlyMap<string, SortKeys>): TableRow[] {
  const compare = compareRows(sort)
  return rows
    .map((row) => ({ row, keys: held?.get(row.tx.id) ?? sortKeys(row) }))
    .sort((a, b) => compare(a.keys, b.keys))
    .map(({ row }) => row)
}
