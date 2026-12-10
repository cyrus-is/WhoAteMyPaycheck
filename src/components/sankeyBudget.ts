import type { Selection } from 'd3-selection'

/** What the budget overlay needs of a node, once d3-sankey has laid it out */
interface BudgetNode {
  id: string
  value?: number
  x0?: number
  x1?: number
  y0?: number
  y1?: number
}

/**
 * Draws each category's budget as a dashed outline over its node, as tall as the budget would be
 * drawn: a part of a category isn't marked. The height per dollar is a weighted average (pixels
 * over dollars) across the categories. d3-sankey floors a node's height at 1px, so a node that
 * short gives a false pixels-per-dollar and is left out of it. With no scale there's no overlay, and
 * the nodes and labels are drawn all the same.
 *
 * @param budget the monthly budget, by category name
 */
export function drawBudgetOverlay(g: Selection<SVGGElement, unknown, null, undefined>, nodes: BudgetNode[], budget: Record<string, number>): void {
  const expenseNodes = nodes.filter((d) => d.id.startsWith('cat:') && (d.value ?? 0) > 0)
  if (expenseNodes.length === 0) return
  const reliableNodes = expenseNodes.filter((d) => ((d.y1 ?? 0) - (d.y0 ?? 0)) > 1)
  const scaleNodes = reliableNodes.length > 0 ? reliableNodes : expenseNodes
  const totalPx = scaleNodes.reduce((s, d) => s + ((d.y1 ?? 0) - (d.y0 ?? 0)), 0)
  const totalVal = scaleNodes.reduce((s, d) => s + (d.value ?? 0), 0)
  const globalScale = totalVal > 0 ? totalPx / totalVal : 0

  const overlayGroup = g.append('g').attr('class', 'budget-overlay')
  if (globalScale <= 0) return
  for (const d of expenseNodes) {
    const budgeted = budget[d.id.slice(4)]
    if (budgeted === undefined || budgeted <= 0) continue
    overlayGroup
      .append('rect')
      .attr('x', d.x0 ?? 0)
      .attr('y', d.y0 ?? 0)
      .attr('width', (d.x1 ?? 0) - (d.x0 ?? 0))
      .attr('height', Math.max(1, budgeted * globalScale))
      .attr('fill', 'none')
      .attr('stroke', '#e2e8f0')
      .attr('stroke-width', 1.5)
      .attr('stroke-dasharray', '4,3')
      .attr('rx', 2)
      .attr('opacity', 0.7)
  }
}
