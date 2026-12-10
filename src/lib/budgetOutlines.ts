/** What a budget outline needs of a node, once d3-sankey has laid it out */
export interface LaidOutNode {
  id: string
  value?: number
  x0?: number
  x1?: number
  y0?: number
  y1?: number
}

/** A category's budget, as an outline over its node */
export interface BudgetOutline {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Each category's budget as an outline over its node, as tall as the budget would be drawn: a part
 * of a category isn't marked. The height per dollar is a weighted average (pixels over dollars)
 * across the categories. d3-sankey floors a node's height at 1px, so a node that short gives a false
 * pixels-per-dollar and is left out of it. With no scale there are no outlines.
 *
 * @param budget the monthly budget, by category name
 */
export function budgetOutlines(nodes: LaidOutNode[], budget: Record<string, number>): BudgetOutline[] {
  const height = (d: LaidOutNode) => (d.y1 ?? 0) - (d.y0 ?? 0)
  const expenseNodes = nodes.filter((d) => d.id.startsWith('cat:') && (d.value ?? 0) > 0)
  const reliableNodes = expenseNodes.filter((d) => height(d) > 1)
  const scaleNodes = reliableNodes.length > 0 ? reliableNodes : expenseNodes
  const totalPx = scaleNodes.reduce((s, d) => s + height(d), 0)
  const totalVal = scaleNodes.reduce((s, d) => s + (d.value ?? 0), 0)
  const scale = totalVal > 0 ? totalPx / totalVal : 0
  if (scale <= 0) return []

  const outlines: BudgetOutline[] = []
  for (const d of expenseNodes) {
    const budgeted = budget[d.id.slice(4)]
    if (budgeted === undefined || budgeted <= 0) continue
    outlines.push({ x: d.x0 ?? 0, y: d.y0 ?? 0, width: (d.x1 ?? 0) - (d.x0 ?? 0), height: Math.max(1, budgeted * scale) })
  }
  return outlines
}
