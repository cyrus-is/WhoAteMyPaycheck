import { useCallback, useEffect, useRef, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type { ChartPick } from '../lib/sankey'
import { pickWithin } from '../lib/sankey'

/**
 * What a click on the chart does. A flow, or a node that doesn't open, lists its rows in the table:
 * the Transactions tab opens, and is scrolled into view once it shows. A category or group that
 * opens lists its rows as it opens, with no scroll and the tab left as it is, so its parts stay in
 * view; closing it drops the list if it is still of that node or of one of its parts.
 *
 * @param expanded the node opened, from useChart
 * @param toggle opens a node, or closes it, from useChart
 * @param pick sets the node or flow the table lists, from useTableFilters
 * @param showTab opens a tab under the chart: a state setter, so it's the same between renders
 */
export function useChartClicks(
  expanded: string | null,
  toggle: (id: string) => void,
  pick: Dispatch<SetStateAction<ChartPick | null>>,
  showTab: (tab: 'transactions') => void,
) {
  // The tabs, scrolled to
  const listRef = useRef<HTMLElement>(null)
  // Counts the lists asked for, so each scrolls, once the tab it opened shows
  const [listed, setListed] = useState(0)

  useEffect(() => {
    if (listed === 0) return
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false
    listRef.current?.scrollIntoView?.({ behavior: still ? 'auto' : 'smooth', block: 'start' })
  }, [listed])

  // Kept the same between renders: the chart is drawn anew whenever its onSelect changes
  const select = useCallback((chosen: ChartPick) => {
    pick(chosen)
    showTab('transactions')
    setListed((n) => n + 1)
  }, [pick, showTab])

  // Changes only as the node opened does, when the chart is drawn anew in any case
  const open = useCallback((id: string) => {
    if (id !== expanded) pick({ source: id })
    else pick((now) => (now !== null && pickWithin(now, id) ? null : now))
    toggle(id)
  }, [expanded, toggle, pick])

  return { listRef, select, open }
}
