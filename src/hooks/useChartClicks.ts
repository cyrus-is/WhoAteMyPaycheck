import { useCallback } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type { ChartPick } from '../lib/sankey'
import { pickWithin } from '../lib/sankey'

/**
 * What a click on the chart does. A flow, or a node that doesn't open, lists its rows in the
 * Transactions tab, which opens. A category or group that opens, or the flow into it, opens it and
 * lists its rows the same way; closing it drops the list if it is still of that node or of one of
 * its parts. None scrolls the page: the chart stays where it is, and the list waits below it.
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
  // Kept the same between renders: the chart is drawn anew whenever its onSelect changes
  const select = useCallback((chosen: ChartPick) => {
    pick(chosen)
    showTab('transactions')
  }, [pick, showTab])

  // Changes only as the node opened does, when the chart is drawn anew in any case
  const open = useCallback((id: string) => {
    if (id !== expanded) select({ source: id })
    else pick((now) => (now !== null && pickWithin(now, id) ? null : now))
    toggle(id)
  }, [expanded, toggle, pick, select])

  return { select, open }
}
