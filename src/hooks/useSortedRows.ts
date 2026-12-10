import { useState } from 'react'
import type { TableRow } from '../lib/tableRows'
import type { SortKeys, TableSort } from '../lib/tableSort'
import { sortKeys, sortRows } from '../lib/tableSort'

const NONE: ReadonlyMap<string, SortKeys> = new Map()

/**
 * The table's rows in the order chosen. A row the table itself changes (`hold` it first, as its
 * category is picked or undone) keeps its place, with its Undo, until the order or a filter changes
 * (`listing`, which names both), so it doesn't jump away mid-click. Every other row takes its place
 * as it is now, whatever changed it: the Sort screen, Claude's answers, Forget all.
 */
export function useSortedRows(rows: TableRow[], sort: TableSort, listing: string) {
  // The places held, by row id, and the listing they were held in
  const [held, setHeld] = useState<{ listing: string; keys: ReadonlyMap<string, SortKeys> }>({ listing, keys: NONE })
  if (held.listing !== listing) setHeld({ listing, keys: NONE })
  const keys = held.listing === listing ? held.keys : NONE

  /** Keeps a row where it's listed now: called before the table changes it */
  const hold = (id: string) => {
    const row = rows.find((r) => r.tx.id === id)
    if (row === undefined) return
    const place = keys.get(id) ?? sortKeys(row)
    setHeld((now) => (now.listing !== listing || now.keys.has(id) ? now : { listing, keys: new Map(now.keys).set(id, place) }))
  }
  return { rows: sortRows(rows, sort, keys), hold }
}
