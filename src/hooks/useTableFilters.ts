import { useCallback, useMemo, useState } from 'react'
import type { Transaction } from '../lib/types'
import type { FlowSelection } from '../lib/sankey'
import { categoriesIn, filterTransactions } from '../lib/transactionFilter'

interface Picked {
  flow: FlowSelection
  ids: ReadonlySet<string>
  /** The view the chart showed when the flow was clicked */
  view: string
}

/**
 * What narrows the transaction table: a search, a category, and the chart flow last clicked.
 * `view` names what the chart shows (dates, person, lens): a flow clicked in another view is
 * dropped, since its rows were that view's.
 */
export function useTableFilters(rows: Transaction[], overrides: Record<string, string>, view: string) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [picked, setPicked] = useState<Picked | null>(null)

  const current = picked !== null && picked.view === view ? picked : null
  const categories = useMemo(() => {
    const present = categoriesIn(rows, overrides)
    return category === '' || present.includes(category) ? present : [...present, category]
  }, [rows, overrides, category])
  const shown = useMemo(
    () => filterTransactions(rows, { search, category, ids: current?.ids ?? null }, overrides),
    [rows, search, category, current, overrides],
  )

  const pick = useCallback(
    (flow: FlowSelection) => setPicked({ flow, ids: new Set(flow.transactionIds), view }),
    [view],
  )
  const clearFlow = useCallback(() => setPicked(null), [])
  const clear = useCallback(() => {
    setSearch('')
    setCategory('')
    setPicked(null)
  }, [])

  return { search, setSearch, category, setCategory, categories, flow: current?.flow ?? null, shown, pick, clearFlow, clear }
}
