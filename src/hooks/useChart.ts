import { useMemo } from 'react'
import type { Transaction } from '../lib/types'
import { EXPENSE_CATEGORIES } from '../lib/types'
import type { LensId } from '../lib/lenses/types'
import { ESSENTIALS_BUCKETS } from '../lib/lenses/types'
import { essentialsGroupName } from '../lib/lenses/essentials'
import { taxAreaName } from '../lib/lenses/taxAreas'
import { buildSankeyData } from '../lib/sankey'
import { spendingByCategory } from '../lib/spending'
import { displayCategory, isUnclassifiedDefault } from '../lib/classification'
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
  tax: Pick<TaxLensState, 'taxResults' | 'taxColors' | 'filteredTaxCategoryMap'>
  mode: CategorizationMode
  mergeThreshold: number
}

/** Each Essentials group's color, by the name the chart shows */
const ESSENTIALS_COLORS = Object.fromEntries(ESSENTIALS_BUCKETS.map((b) => [b.label, b.color]))

/** The tax areas whose spending is deductible, by the names the chart's nodes go by */
const DEDUCTIBLE = new Set((['schedule-a', 'schedule-c', 'form-2441', 'hsa-medical'] as const).map(taxAreaName))

/**
 * The Sankey for the rows in view under the chosen lens, and the spending categories the category
 * filter lists. `data` is null while no rows are loaded; `empty` says it has nothing to draw.
 */
export function useChart({ loaded, rows, overrides, lens, hidden, tax, mode, mergeThreshold }: ChartInput) {
  // Categories present in the current filtered view (for the visibility toggle), with the totals
  // the Sankey draws them with: net of refunds, by the same displayCategory relabel, so
  // "Uncategorized" spend is listed (and hideable) as its own entry instead of hiding under "Other".
  // From every row in view, not the Sankey's: a hidden category is still listed, to be shown again,
  // even when its refunds bring it to $0 or less. A shown category whose refunds cancel its
  // spending isn't drawn, so isn't listed.
  const spendingCategories = useMemo(() => {
    if (!loaded || lens !== 'spending') return []
    return [...spendingByCategory(rows, overrides)]
      .filter(([name, amount]) => (amount > 0 || hidden.has(name)) && (name === 'Uncategorized' || EXPENSE_CATEGORIES.has(name)))
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount)
  }, [loaded, lens, rows, overrides, hidden])

  // Transactions passed to Sankey — excludes hidden categories (spending lens only)
  const sankeyTransactions = useMemo(() => {
    if (hidden.size === 0 || lens !== 'spending') return rows
    return rows.filter((tx) => !hidden.has(displayCategory(tx, overrides)))
  }, [rows, hidden, lens, overrides])

  // Essentials lens: remap each tx to its group, by the name the chart shows
  const essentialsOverrides = useMemo(() => {
    if (lens !== 'essentials') return {}
    const result: Record<string, string> = {}
    for (const tx of rows) {
      const spendingCategory = overrides[tx.id] ?? tx.category
      if (spendingCategory === 'Transfer') continue
      // Leave still-unclassified transactions unmapped so buildSankeyData's own
      // isUnclassifiedDefault check routes them to the Uncategorized sink instead of
      // Other silently inflating the discretionary bucket.
      if (overrides[tx.id] === undefined && isUnclassifiedDefault(tx)) continue
      result[tx.id] = essentialsGroupName(spendingCategory)
    }
    return result
  }, [lens, rows, overrides])

  // Keyed on `tax` as a whole, as App had it. useTaxLens returns a new object each render, so this
  // map, and the chart after it, are rebuilt on every render
  const taxCategoryMap = useMemo(
    () => tax.filteredTaxCategoryMap(rows, overrides, lens),
    [tax, rows, overrides, lens],
  )

  const data = useMemo(() => {
    // Gated on data existing, not on any offline hit — the Uncategorized sink node absorbs
    // whatever the offline layers didn't catch, so even a 0%-offline-hit CSV still renders.
    if (!loaded) return null
    if (lens === 'essentials') {
      return buildSankeyData(sankeyTransactions, essentialsOverrides, mergeThreshold, ESSENTIALS_COLORS)
    }
    if (lens === 'tax-us' && tax.taxResults) {
      const built = buildSankeyData(sankeyTransactions, taxCategoryMap, mergeThreshold, tax.taxColors)
      // The chart's nodes go by the areas' names, not their ids
      let totalDeductible = 0
      let totalNonDeductible = 0
      for (const node of built.nodes) {
        if (node.id.startsWith('cat:')) {
          const area = node.id.slice(4)
          if (DEDUCTIBLE.has(area)) totalDeductible += node.value
          else if (area === taxAreaName('non-deductible')) totalNonDeductible += node.value
        }
      }
      return { ...built, totalDeductible, totalNonDeductible }
    }
    return buildSankeyData(sankeyTransactions, overrides, mergeThreshold, {}, mode)
  }, [
    loaded, lens, sankeyTransactions, overrides, essentialsOverrides, tax.taxResults, taxCategoryMap,
    tax.taxColors, mergeThreshold, mode,
  ])

  return { data, empty: data !== null && data.nodes.length <= 1, spendingCategories }
}
