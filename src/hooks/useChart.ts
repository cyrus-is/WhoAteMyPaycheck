import { useMemo } from 'react'
import type { Transaction } from '../lib/types'
import type { LensId } from '../lib/lenses/types'
import { lensChart } from '../lib/lenses/lensChart'
import { categoryChips } from '../lib/spending'
import type { CategorizationMode } from '../components/CategorizationModeSelector'
import type { TaxLensState } from './useTaxLens'

interface ChartInput {
  /** Whether any rows are loaded: with none there is no chart, rather than an empty one */
  loaded: boolean
  /** The rows in view: the chosen person's, in the date range */
  rows: Transaction[]
  overrides: Record<string, string>
  lens: LensId
  /** The categories hidden from the spending chart */
  hidden: Set<string>
  tax: Pick<TaxLensState, 'taxResults' | 'taxOverrides'>
  mode: CategorizationMode
}

/** Listed off the spending view: the same list each time, so nothing redraws for a new empty one */
const NO_CATEGORIES: { name: string; amount: number }[] = []

/**
 * The Sankey for the rows in view under the chosen lens, and the spending categories the category
 * filter lists. `data` is null while no rows are loaded; `empty` says it has nothing to draw.
 * Each is rebuilt only when what it's built from changes, not on every render, so the chart isn't
 * redrawn (and a focused node doesn't lose focus) when something else on the page changes.
 */
export function useChart({ loaded, rows, overrides, lens, hidden, tax, mode }: ChartInput) {
  const { taxResults, taxOverrides } = tax

  const spendingCategories = useMemo(
    () => (loaded && lens === 'spending' ? categoryChips(rows, overrides, hidden) : NO_CATEGORIES),
    [loaded, lens, rows, overrides, hidden],
  )

  // Gated on data existing, not on any offline hit: the Not sorted yet node takes whatever the
  // offline layers didn't sort, so even a CSV none of whose rows they know still renders
  const data = useMemo(
    () => (loaded ? lensChart(lens, rows, overrides, hidden, { results: taxResults, picks: taxOverrides }, mode) : null),
    [loaded, lens, rows, overrides, hidden, taxResults, taxOverrides, mode],
  )

  return { data, empty: data !== null && data.nodes.length <= 1, spendingCategories }
}
