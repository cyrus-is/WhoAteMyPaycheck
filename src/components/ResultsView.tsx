import { useState } from 'react'
import type { ReactNode } from 'react'
import type { ChartPick, SankeyData } from '../lib/sankey'
import { categoryRows } from '../lib/categoryRows'
import { useElementWidth } from '../hooks/useElementWidth'
import { COMPACT_BELOW } from './SankeyChart'
import { CategoryList } from './CategoryList'

interface ResultsViewProps {
  data: SankeyData
  /** The view's name, as the view switch says it */
  title: string
  /** The flow chart of `data` */
  chart: ReactNode
  /** What a click on the chart does, which a tap on the list does too */
  onSelect: (pick: ChartPick) => void
  onToggle: (id: string) => void
  onSort: () => void
}

/**
 * Where the money went. On a phone, as narrow as the chart draws itself compact, a list ranked by
 * dollars comes first, with the flow chart a tap away; wider, the chart alone.
 */
export function ResultsView({ data, title, chart, onSelect, onToggle, onSort }: ResultsViewProps) {
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  const width = useElementWidth(el)
  const compact = width !== null && width > 0 && width < COMPACT_BELOW
  // Not kept: each visit starts on the list
  const [asChart, setAsChart] = useState(false)
  return (
    <div ref={setEl}>
      {compact ? (
        <section className="results-view">
          <div className="results-view__head">
            <h2 className="results-view__title">{title}</h2>
            <div className="results-view__modes" role="group" aria-label="Show as">
              <button type="button" className="results-view__mode" aria-pressed={!asChart} onClick={() => setAsChart(false)}>List</button>
              <button type="button" className="results-view__mode" aria-pressed={asChart} onClick={() => setAsChart(true)}>Flow chart</button>
            </div>
          </div>
          {asChart ? chart : (
            <>
              <CategoryList rows={categoryRows(data)} onSelect={onSelect} onToggle={onToggle} onSort={onSort} />
              <p className="results-view__hint">Tap a category to see what's in it.</p>
            </>
          )}
        </section>
      ) : chart}
    </div>
  )
}
