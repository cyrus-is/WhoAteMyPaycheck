import { useMemo, useState } from 'react'
import type { Transaction } from '../lib/types'
import type { ChartPick, SankeyData } from '../lib/sankey'
import { rowsOf } from '../lib/sankey'
import { categoriesIn, filterTransactions } from '../lib/transactionFilter'
import { isUnsortedPurchase } from '../lib/unsorted'
import { UNSORTED } from '../lib/classification'
import type { TableSort } from '../lib/tableSort'

const NONE: ReadonlySet<string> = new Set()

/**
 * What narrows the transaction table: a search, a category, the purchases not sorted yet, and the
 * chart node or flow last clicked. A clicked one lists what the chart now draws for it, so it
 * follows the dates, files and corrections, and it is dropped once the chart no longer has it.
 * Listing only what's not sorted yet, a row picked a category stays listed, with its Undo, until a
 * filter changes. A search finds a row's subcategory as the table shows it (`subcategories`, the
 * ones picked with corrections).
 */
export function useTableFilters(
  rows: Transaction[], overrides: Record<string, string>, chart: SankeyData | null, subcategories: Record<string, string> = {},
) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [picked, setPicked] = useState<ChartPick | null>(null)
  const [unsorted, setUnsorted] = useState(false)
  // The order the table lists the rows in: no filter, so Show all keeps it
  const [sort, setSort] = useState<TableSort>('newest')
  // The rows the filters listed as last changed, and those filters
  const [held, setHeld] = useState<{ filters: string; ids: ReadonlySet<string> } | null>(null)

  const flow = picked !== null && chart !== null ? rowsOf(chart, picked) : null
  // Dropped, not hidden, so it doesn't come back with a chart that has it again
  if (picked !== null && flow === null) setPicked(null)

  const present = categoriesIn(rows, overrides)
  const categories = category === '' || present.includes(category) ? present : [...present, category]
  const ids = flow === null ? null : new Set(flow.transactionIds)
  // By the Not sorted yet button or the category of that name: the same rows
  const listingUnsorted = unsorted || category === UNSORTED
  const filters = JSON.stringify([search, category, picked, unsorted])
  const kept = listingUnsorted && held?.filters === filters ? held.ids : NONE
  const shown = filterTransactions(rows, { search, category, ids, unsorted, held: kept }, overrides, subcategories)
  if (held?.filters !== filters) setHeld({ filters, ids: listingUnsorted ? new Set(shown.map((tx) => tx.id)) : NONE })
  // The rows that filter lists, as the Not sorted yet line counts them (unsortedSummary)
  const unsortedCount = useMemo(() => rows.filter((tx) => isUnsortedPurchase(tx, overrides)).length, [rows, overrides])

  const clear = () => {
    setSearch('')
    setCategory('')
    setPicked(null)
    setUnsorted(false)
  }
  return {
    search, setSearch, category, setCategory, categories, unsorted, setUnsorted, unsortedCount, flow, shown,
    pick: setPicked, clearFlow: () => setPicked(null), clear,
    sort, setSort,
    /** What's listed, and in what order: while it's unchanged, a row changed in the table keeps its place (useSortedRows) */
    listing: `${filters}${sort}`,
  }
}
