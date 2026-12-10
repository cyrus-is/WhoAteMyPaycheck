import { useMemo, useState } from 'react'
import type { ChartPick, SankeyData } from '../lib/sankey'
import { hasParts, partsOnly, withoutParts } from '../lib/sankey'
import { useCompact } from '../hooks/useElementWidth'
import { SankeyChart } from './SankeyChart'
import { ChartPager } from './ChartPager'

interface ResultsViewProps {
  /** The chart of the view, with the category or group opened in it, if one is (useChart's data) */
  data: SankeyData
  /** Where it went with every category opened at once (useChart's split): null in the other views */
  split: SankeyData | null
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
export function ResultsView({ data, split, onSelect, onToggle, onSort, budgetOverlay }: ResultsViewProps) {
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  const compact = useCompact(el)
  // Not kept: each visit starts with a category opened only when clicked
  const [all, setAll] = useState(false)
  // Built once for each chart, not on every render: a chart given new data is drawn anew
  const pages = useMemo(() => split && { inAndOut: withoutParts(split), inEach: partsOnly(split) }, [split])
  const lists = { onSelect, onSort, budgetOverlay }

  if (compact && pages) {
    return (
      <div ref={setEl}>
        {pages.inEach.nodes.length === 0 ? <SankeyChart data={pages.inAndOut} {...lists} /> : (
          <ChartPager pages={[
            { name: 'In and out', chart: <SankeyChart data={pages.inAndOut} {...lists} /> },
            { name: "What's in each", chart: <SankeyChart data={pages.inEach} {...lists} /> },
          ]} />
        )}
      </div>
    )
  }
  return (
    <div ref={setEl}>
      {split && hasParts(split) && (
        <div className="results-view__bar">
          <button type="button" className="results-view__expand" aria-pressed={all} onClick={() => setAll(!all)}>Expand all</button>
        </div>
      )}
      {split && all ? <SankeyChart data={split} {...lists} /> : <SankeyChart data={data} {...lists} onToggle={onToggle} />}
    </div>
  )
}
