import type { Transaction } from '../types'
import type { SankeyNode } from '../sankey'
import { displayCategory } from '../classification'
import { toCents } from '../spending'
import { TAX_AREAS } from './types'
import type { TaxArea, TaxResult } from './types'

const AREA_NAMES: Partial<Record<string, string>> = Object.fromEntries(TAX_AREAS.map((a) => [a.id, a.label]))

/**
 * A tax area's name, as the chart shows it: "Business Expenses" for schedule-c. An area it
 * doesn't know, as a saved visit could hold, keeps its id, so its rows still get a node of their own
 */
export function taxAreaName(area: TaxArea): string {
  return AREA_NAMES[area] ?? area
}

/** Each tax area's color, by the name the chart shows */
export const TAX_COLORS: Record<string, string> = Object.fromEntries(TAX_AREAS.map((a) => [taxAreaName(a.id), a.color]))

/** The tax areas whose spending is deductible, by the names the chart's nodes go by */
const DEDUCTIBLE = new Set((['schedule-a', 'schedule-c', 'form-2441', 'hsa-medical'] as const).map(taxAreaName))

/**
 * The tax area each row is drawn under, by row id, named as the chart shows it: the user's pick,
 * else Claude's answer. A row with neither keeps its spending category; transfers aren't drawn.
 */
export function taxGroups(
  rows: Transaction[],
  overrides: Record<string, string>,
  results: TaxResult[],
  picks: Record<string, TaxArea>,
): Record<string, string> {
  const answers = new Map(results.map((r) => [r.id, r.taxArea]))
  const groups: Record<string, string> = {}
  for (const tx of rows) {
    if (displayCategory(tx, overrides) === 'Transfer') continue
    const area = picks[tx.id] ?? answers.get(tx.id)
    if (area) groups[tx.id] = taxAreaName(area)
  }
  return groups
}

/** What a tax chart draws as deductible, and as spending with no tax benefit */
export function deductibleTotals(nodes: SankeyNode[]): { totalDeductible: number; totalNonDeductible: number } {
  let totalDeductible = 0
  let totalNonDeductible = 0
  for (const node of nodes) {
    // A spending node's id is its name: the area's, as taxGroups gives it
    if (!node.id.startsWith('cat:')) continue
    const area = node.id.slice(4)
    if (DEDUCTIBLE.has(area)) totalDeductible += node.value
    else if (area === taxAreaName('non-deductible')) totalNonDeductible += node.value
  }
  return { totalDeductible: toCents(totalDeductible), totalNonDeductible: toCents(totalNonDeductible) }
}
