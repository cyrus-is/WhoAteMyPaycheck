import { useCallback, useMemo, useState } from 'react'
import type { Transaction } from '../lib/types'
import type { LensId } from '../lib/lenses/types'
import { lensChart } from '../lib/lenses/lensChart'
import type { SankeyData } from '../lib/sankey'
import { partsOnly, withoutParts } from '../lib/sankey'
import { categoryChips, flowTotals } from '../lib/spending'
import { taxAnswers } from '../lib/lenses/taxAreas'
import type { TaxLensState } from './useTaxLens'
import { useCompact } from './useElementWidth'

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

/** Where it went with every category opened into its parts at once, whole and as a phone's two pages */
export interface SplitChart {
  /** Every category opened, as Expand all draws it */
  whole: SankeyData
  /** What came in and went out, by category: a phone's first page */
  inAndOut: SankeyData
  /** Each category that has parts, with its parts: a phone's second page. Empty when none has */
  inEach: SankeyData
}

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
 * the chart with every category opened at once, for Expand all and a phone's two pages; null in the
 * other views. `results` is what ResultsView draws by: `split`, Expand all, and whether the place
 * it's given (`place`, a callback ref) is as narrow as a phone. `drawn` is the chart on screen, what a
 * pick is found in: a part's pick is dropped once no part of it is drawn.
 *
 * `taxResults` are the tax view's answers for the rows in view, as the chart, the tax panel and the
 * CPA export all take them: Claude's, with a donation's or gift's area given by its category
 * (taxAnswers). Null until there are answers.
 */
export function useChart({ loaded, rows, overrides, subcategories = NO_SUBCATEGORIES, lens, hidden, tax }: ChartInput) {
  const { taxResults, taxOverrides } = tax
  const [opened, setOpened] = useState<Opened | null>(null)
  const expanded = opened?.lens === lens ? opened.id : null
  // Not kept: each visit starts with a category opened only when clicked
  const [expandAll, setExpandAll] = useState(false)
  const [place, setPlace] = useState<HTMLElement | null>(null)
  const compact = useCompact(place)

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

  // Not rebuilt as a category opens or closes, nor its pages
  const split = useMemo((): SplitChart | null => {
    if (!loaded || lens !== 'spending') return null
    const whole = lensChart(lens, rows, overrides, hidden, NO_TAX, { split: true }, subcategories)
    return { whole, inAndOut: withoutParts(whole), inEach: partsOnly(whole) }
  }, [loaded, lens, rows, overrides, hidden, subcategories])
  // A phone draws both pages, which between them are the whole
  const drawn = split && (compact || expandAll) ? split.whole : data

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
    data, drawn, empty: data !== null && data.nodes.length <= 1, spendingCategories, expanded, toggle, totals, taxResults: answers,
    results: { split, expandAll, onExpandAll: () => setExpandAll((on) => !on), compact, place: setPlace },
  }
}
