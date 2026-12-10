import type { ChartPick, SankeyData } from '../lib/sankey'
import { hasParts } from '../lib/sankey'
import type { SplitChart } from '../hooks/useChart'
import { SankeyChart } from './SankeyChart'
import { ChartPager } from './ChartPager'

interface ResultsViewProps {
  /** The chart of the view, with the category or group opened in it, if one is (useChart's data) */
  data: SankeyData
  /** Where it went with every category opened at once, and as a phone's pages: null in the other views */
  split: SplitChart | null
  /** Whether Where it went is drawn with every category opened */
  expandAll: boolean
  onExpandAll: () => void
  /** Whether the place given is as narrow as a phone */
  compact: boolean
  /** Given the element the results are drawn in, which says whether they're compact */
  place: (el: HTMLElement | null) => void
  onSelect: (pick: ChartPick) => void
  /** Opens a category or group clicked, or closes it */
  onToggle: (id: string) => void
  onSort: () => void
  /** The budget, by category, marked on the category nodes */
  budgetOverlay?: Record<string, number>
}

/**
 * Where the money went, as a flow chart. In Where it went, Expand all draws every category opened
 * into its parts at once, where a click on one lists its rows and closes nothing. On a phone, as
 * narrow as the chart draws itself compact, Where it went is two pages swiped between: what came in
 * and went out, by category, where a tap lists a category's rows rather than opening it; and what's
 * in each category. The other views are their one chart on a phone too.
 */
export function ResultsView({ data, split, expandAll, onExpandAll, compact, place, onSelect, onToggle, onSort, budgetOverlay }: ResultsViewProps) {
  const lists = { onSelect, onSort, budgetOverlay }

  if (compact && split) {
    return (
      <div ref={place}>
        {split.inEach.nodes.length === 0 ? <SankeyChart data={split.inAndOut} {...lists} /> : (
          <ChartPager pages={[
            { name: 'In and out', chart: <SankeyChart data={split.inAndOut} {...lists} /> },
            { name: "What's in each", chart: <SankeyChart data={split.inEach} {...lists} /> },
          ]} />
        )}
      </div>
    )
  }
  return (
    <div ref={place}>
      {split && hasParts(split.whole) && (
        <div className="results-view__bar">
          <button type="button" className="results-view__expand" aria-pressed={expandAll} onClick={onExpandAll}>Expand all</button>
        </div>
      )}
      {split && expandAll ? <SankeyChart data={split.whole} {...lists} /> : <SankeyChart data={data} {...lists} onToggle={onToggle} />}
    </div>
  )
}
