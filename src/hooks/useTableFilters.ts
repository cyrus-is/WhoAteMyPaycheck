import { useState } from 'react'
import type { Transaction } from '../lib/types'
import type { ChartPick, SankeyData } from '../lib/sankey'
import { rowsOf } from '../lib/sankey'
import { categoriesIn, filterTransactions } from '../lib/transactionFilter'

/**
 * What narrows the transaction table: a search, a category, and the chart node or flow last
 * clicked. A clicked one lists what the chart now draws for it, so it follows the dates, files and
 * corrections, and it is dropped once the chart no longer has it.
 */
export function useTableFilters(rows: Transaction[], overrides: Record<string, string>, chart: SankeyData | null) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [picked, setPicked] = useState<ChartPick | null>(null)

  const flow = picked !== null && chart !== null ? rowsOf(chart, picked) : null
  // Dropped, not hidden, so it doesn't come back with a chart that has it again
  if (picked !== null && flow === null) setPicked(null)

  const present = categoriesIn(rows, overrides)
  const categories = category === '' || present.includes(category) ? present : [...present, category]
  const ids = flow === null ? null : new Set(flow.transactionIds)
  const shown = filterTransactions(rows, { search, category, ids }, overrides)

  const clear = () => {
    setSearch('')
    setCategory('')
    setPicked(null)
  }
  return { search, setSearch, category, setCategory, categories, flow, shown, pick: setPicked, clearFlow: () => setPicked(null), clear }
}
