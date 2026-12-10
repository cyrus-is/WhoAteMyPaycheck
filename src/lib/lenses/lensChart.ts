import type { Transaction } from '../types'
import { buildSankeyData } from '../sankey'
import type { SankeyData, SankeyOptions } from '../sankey'
import { displayCategory } from '../classification'
import { isIncome } from '../spending'
import { ESSENTIALS_COLORS, essentialsGroups } from './essentials'
import { TAX_COLORS, deductibleTotals, taxGroups } from './taxAreas'
import type { LensId, TaxArea, TaxResult } from './types'

/** The tax view's answers: Claude's, null until it has run, and the user's own picks */
export interface TaxAnswers {
  results: TaxResult[] | null
  picks: Record<string, TaxArea>
}

/**
 * The chart of the rows in a view: the spending categories, less those hidden; the Essentials
 * groups; or the tax areas, with what's deductible totalled. Hiding categories is the spending
 * view's: the others keep every row. Hiding takes away spending only, so what came in is the same
 * in every view, though the rows not sorted yet hold money in as well as spending. Until the tax
 * view has answers it draws the categories. Every view counts what came in and went out the same
 * way (see buildSankeyData). The node whose id is `open.expand` is drawn opened into its parts, or
 * with `open.split` every one is: a category into its subcategories, the user's picks among them
 * (`subcategories`, by row id).
 */
export function lensChart(
  lens: LensId,
  rows: Transaction[],
  overrides: Record<string, string>,
  hidden: ReadonlySet<string>,
  tax: TaxAnswers,
  open: Pick<SankeyOptions, 'expand' | 'split'> = {},
  subcategories: Record<string, string> = {},
): SankeyData {
  if (lens === 'essentials') {
    return buildSankeyData(rows, overrides, { groups: essentialsGroups(rows, overrides), colors: ESSENTIALS_COLORS, ...open, subcategories })
  }
  if (lens === 'tax-us' && tax.results) {
    const groups = taxGroups(rows, overrides, tax.results, tax.picks)
    const chart = buildSankeyData(rows, overrides, { groups, colors: TAX_COLORS, ...open, subcategories })
    return { ...chart, ...deductibleTotals(chart.nodes) }
  }
  const shown = lens !== 'spending' || hidden.size === 0 ? rows : rows.filter((tx) => {
    const category = displayCategory(tx, overrides)
    return !hidden.has(category) || isIncome(tx, category)
  })
  return buildSankeyData(shown, overrides, { ...open, subcategories })
}
