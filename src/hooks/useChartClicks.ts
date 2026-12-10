import { useCallback, useRef } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type { ChartPick } from '../lib/sankey'
import { pickWithin } from '../lib/sankey'

/**
 * What a click on the chart does. A flow, or a node that doesn't open, lists its rows in the table,
 * which is scrolled into view. A category or group that opens lists its rows as it opens, with no
 * scroll, so its parts stay in view; closing it drops the list if it is still of that node or of one
 * of its parts.
 *
 * @param expanded the node opened, from useChart
 * @param toggle opens a node, or closes it, from useChart
 * @param pick sets the node or flow the table lists, from useTableFilters
 */
export function useChartClicks(expanded: string | null, toggle: (id: string) => void, pick: Dispatch<SetStateAction<ChartPick | null>>) {
  const tableRef = useRef<HTMLDivElement>(null)

  // Kept the same between renders: the chart is drawn anew whenever its onSelect changes
  const select = useCallback((chosen: ChartPick) => {
    pick(chosen)
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false
    tableRef.current?.scrollIntoView?.({ behavior: still ? 'auto' : 'smooth', block: 'start' })
  }, [pick])

  // Changes only as the node opened does, when the chart is drawn anew in any case
  const open = useCallback((id: string) => {
    if (id !== expanded) pick({ source: id })
    else pick((now) => (now !== null && pickWithin(now, id) ? null : now))
    toggle(id)
  }, [expanded, toggle, pick])

  return { tableRef, select, open }
}
