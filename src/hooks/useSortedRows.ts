import { useState } from 'react'
import type { TableRow } from '../lib/tableRows'
import type { SortKeys, TableSort } from '../lib/tableSort'
import { sortKeys, sortRows } from '../lib/tableSort'

/**
 * The table's rows in the order chosen. Each keeps its place while the order and what's listed
 * stay as they are (`listing`, which names both): a row picked a category with the rows listed
 * by category stays put, with its Undo, as the Not sorted yet list keeps a row it sorted
 * (useTableFilters). A row new to the list since takes its place by its own keys.
 */
export function useSortedRows(rows: TableRow[], sort: TableSort, listing: string): TableRow[] {
  const [held, setHeld] = useState<{ listing: string; keys: ReadonlyMap<string, SortKeys> } | null>(null)
  if (held?.listing !== listing) setHeld({ listing, keys: new Map(rows.map((row) => [row.tx.id, sortKeys(row)])) })
  return sortRows(rows, sort, held?.listing === listing ? held.keys : undefined)
}
