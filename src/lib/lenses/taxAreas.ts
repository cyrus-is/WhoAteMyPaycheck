import type { Transaction } from '../types'
import type { SankeyNode } from '../sankey'
import { displayCategory, displaySubcategory } from '../classification'
import { normalizeSubcategory } from '../taxonomy'
import { isIncome, toCents } from '../spending'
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
 *
 * A refund goes where its category's purchases are, so it nets against them: to the area holding
 * the most of that category's purchases in the rows, less the refunds already placed there, or to
 * the category itself when most of them have no area. Only a refund whose category has no
 * purchases in the rows keeps its own area.
 */
export function taxGroups(
  rows: Transaction[],
  overrides: Record<string, string>,
  results: TaxResult[],
  picks: Record<string, TaxArea>,
): Record<string, string> {
  const answers = new Map(results.map((r) => [r.id, r.taxArea]))
  const groups: Record<string, string> = {}
  // Each category's purchases, by the node they're drawn under: an area's name, or the category's
  const purchases = new Map<string, Map<string, number>>()
  const refunds: { tx: Transaction; category: string }[] = []
  for (const tx of rows) {
    const category = displayCategory(tx, overrides)
    if (category === 'Transfer') continue
    const area = picks[tx.id] ?? answers.get(tx.id)
    if (area) groups[tx.id] = taxAreaName(area)
    if (tx.type === 'credit') {
      if (!isIncome(tx, category)) refunds.push({ tx, category })
      continue
    }
    const byNode = purchases.get(category) ?? new Map<string, number>()
    const node = groups[tx.id] ?? category
    byNode.set(node, (byNode.get(node) ?? 0) + tx.amount)
    purchases.set(category, byNode)
  }
  for (const { tx, category } of refunds) {
    const byNode = purchases.get(category)
    if (!byNode) continue
    let node = ''
    for (const [name, left] of byNode) if (node === '' || left > byNode.get(node)!) node = name
    byNode.set(node, byNode.get(node)! - tx.amount)
    // Area names are apart from the categories' (taxAreaName), so the category's own node has no area
    if (node === category) delete groups[tx.id]
    else groups[tx.id] = node
  }
  return groups
}

/**
 * The tax area a row's category gives it, whoever gave the category (a correction, Claude, the
 * offline lookup): a donation (Other › Donation) is an itemized deduction, flagged for review, as
 * only a gift to a qualifying 501(c)(3) organization counts; a personal gift (Other › Gifts) is
 * not deductible. None for any other row, which Claude answers
 */
function taxRule(tx: Transaction, overrides: Record<string, string>, subcategories: Record<string, string>): Omit<TaxResult, 'id'> | undefined {
  const category = displayCategory(tx, overrides)
  if (category !== 'Other') return undefined
  const part = normalizeSubcategory(category, displaySubcategory(tx, category, subcategories) || category)
  if (part === 'Donation') return { taxArea: 'schedule-a', ambiguous: true, donation: true }
  if (part === 'Gifts') return { taxArea: 'non-deductible', ambiguous: false }
  return undefined
}

/** Whether the row's category gives its tax area (taxRule), so Claude isn't asked for it */
export function taxRuled(tx: Transaction, overrides: Record<string, string>, subcategories: Record<string, string>): boolean {
  return taxRule(tx, overrides, subcategories) !== undefined
}

/**
 * The tax view's answers for the rows: for a donation or a personal gift, its category's
 * (taxRule), as its category is now; for any other row, Claude's or the example's. The user's own
 * picks go over these wherever they're used (taxGroups, the flagged list, the CPA export), so the
 * chart, the panel and the export agree
 */
export function taxAnswers(
  rows: Transaction[], results: TaxResult[], overrides: Record<string, string>, subcategories: Record<string, string>,
): TaxResult[] {
  const ruled = new Map<string, TaxResult>()
  for (const tx of rows) {
    const rule = taxRule(tx, overrides, subcategories)
    if (rule) ruled.set(tx.id, { id: tx.id, ...rule })
  }
  if (ruled.size === 0) return results
  return [...results.filter((result) => !ruled.has(result.id)), ...ruled.values()]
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
