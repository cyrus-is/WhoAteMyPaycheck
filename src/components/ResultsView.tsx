import { useState } from 'react'
import type { ReactNode } from 'react'
import type { ChartPick, SankeyData } from '../lib/sankey'
import type { LensId } from '../lib/lenses/types'
import { VIEW_LABELS } from '../lib/lenses/types'
import { categoryRows } from '../lib/categoryRows'
import { useCompact } from '../hooks/useElementWidth'
import { CategoryList } from './CategoryList'

interface ResultsViewProps {
  data: SankeyData
  /** The view `data` is drawn for, which names the list */
  view: LensId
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
export function ResultsView({ data, view, chart, onSelect, onToggle, onSort }: ResultsViewProps) {
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  const compact = useCompact(el)
  // Not kept: each visit starts on the list
  const [asChart, setAsChart] = useState(false)
  return (
    <div ref={setEl}>
      {compact ? (
        <section className="results-view">
          <div className="results-view__head">
            <h2 className="results-view__title">{VIEW_LABELS[view]}</h2>
            <div className="results-view__modes" role="group" aria-label="Show as">
              <button type="button" className="results-view__mode" aria-pressed={!asChart} onClick={() => setAsChart(false)}>List</button>
              <button type="button" className="results-view__mode" aria-pressed={asChart} onClick={() => setAsChart(true)}>Flow chart</button>
            </div>
          </div>
          {asChart ? chart : (
            <>
              {/* Another view's list starts again from its first rows */}
              <CategoryList key={view} rows={categoryRows(data)} onSelect={onSelect} onToggle={onToggle} onSort={onSort} />
              <p className="results-view__hint">Tap a category to see what's in it.</p>
            </>
          )}
        </section>
      ) : chart}
    </div>
  )
}
