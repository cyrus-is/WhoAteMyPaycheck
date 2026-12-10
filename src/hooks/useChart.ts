import { useCallback, useMemo, useState } from 'react'
import type { Transaction } from '../lib/types'
import type { LensId } from '../lib/lenses/types'
import { lensChart } from '../lib/lenses/lensChart'
import { categoryChips, flowTotals } from '../lib/spending'
import { taxAnswers } from '../lib/lenses/taxAreas'
import type { TaxLensState } from './useTaxLens'

interface ChartInput {
  /** Whether any rows are loaded: with none there is no chart, rather than an empty one */
  loaded: boolean
  /** The rows in view: the chosen person's, in the date range */
  rows: Transaction[]
  overrides: Record<string, string>
  /** The subcategories picked with corrections, by row id: what an opened category splits by */
  subcategories?: Record<string, string>
  lens: LensId
  /** The categories hidden from the spending chart */
  hidden: Set<string>
  tax: Pick<TaxLensState, 'taxResults' | 'taxOverrides'>
}

/** Where it went takes no tax answers */
const NO_TAX = { results: null, picks: {} }

/** No subcategories picked: the same each time, as with NO_CATEGORIES */
const NO_SUBCATEGORIES: Record<string, string> = {}

/** Listed off the spending view: the same list each time, so nothing redraws for a new empty one */
const NO_CATEGORIES: { name: string; amount: number }[] = []

/** The node opened into its parts, and the view it was opened in */
interface Opened {
  lens: LensId
  id: string
}

/**
 * The Sankey for the rows in view under the chosen lens, the spending categories the category
 * filter lists, and what came in and went out (`totals`). The totals are the rows in view's, as
 * flowTotals counts them, whatever the view and before any category is hidden, so they're the
 * same in every view. `data` is null while no rows are loaded; `empty` says it has nothing to draw.
 * Each is rebuilt only when what it's built from changes, not on every render, so the chart isn't
 * redrawn when something else on the page changes.
 *
 * One category or group at a time is opened into its parts (`toggle`). It isn't kept: it's
 * closed when the view changes, or once the chart no longer opens it. In Where it went, `split` is
 * the chart with every category opened at once, for Expand all and the phone's second page: it has
 * every node and flow `data` has, so it's what a pick from either is found in (`drawn`). Null in
 * the other views, where `drawn` is `data`.
 *
 * `taxResults` are the tax view's answers for the rows in view, as the chart, the tax panel and the
 * CPA export all take them: Claude's, with a donation's or gift's area given by its category
 * (taxAnswers). Null until there are answers.
 */
export function useChart({ loaded, rows, overrides, subcategories = NO_SUBCATEGORIES, lens, hidden, tax }: ChartInput) {
  const { taxResults, taxOverrides } = tax
  const [opened, setOpened] = useState<Opened | null>(null)
  const expanded = opened?.lens === lens ? opened.id : null

  const spendingCategories = useMemo(
    () => (loaded && lens === 'spending' ? categoryChips(rows, overrides, hidden) : NO_CATEGORIES),
    [loaded, lens, rows, overrides, hidden],
  )

  // Gated on data existing, not on any offline hit: the Not sorted yet node takes whatever the
  // offline layers didn't sort, so even a CSV none of whose rows they know still renders. The tax
  // view's answers are worked out with it, so the chart and what's given the panel are the same
  const { data, answers } = useMemo(() => {
    const answers = taxResults ? taxAnswers(rows, taxResults, overrides, subcategories) : null
    const data = loaded ? lensChart(lens, rows, overrides, hidden, { results: answers, picks: taxOverrides }, { expand: expanded }, subcategories) : null
    return { data, answers }
  }, [loaded, lens, rows, overrides, hidden, taxResults, taxOverrides, expanded, subcategories])

  // Not rebuilt as a category opens or closes
  const split = useMemo(
    () => (loaded && lens === 'spending' ? lensChart(lens, rows, overrides, hidden, NO_TAX, { split: true }, subcategories) : null),
    [loaded, lens, rows, overrides, hidden, subcategories],
  )

  const totals = useMemo(() => flowTotals(rows, overrides), [rows, overrides])

  // Closed, not hidden, so it doesn't open again with a view or a chart that has it again
  if (opened !== null && data?.opened !== expanded) setOpened(null)

  // Kept the same between renders in a view, as the chart's onToggle is built from it: the chart
  // is drawn anew whenever that changes, which would otherwise be on every render of the page
  const toggle = useCallback(
    (id: string) => setOpened((now) => (now?.lens === lens && now.id === id ? null : { lens, id })),
    [lens],
  )

  return {
    data, split, drawn: split ?? data, empty: data !== null && data.nodes.length <= 1, spendingCategories, expanded, toggle, totals,
    taxResults: answers,
  }
}
