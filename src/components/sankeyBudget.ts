import type { Selection } from 'd3-selection'
import type { LaidOutNode } from '../lib/budgetOutlines'
import { budgetOutlines } from '../lib/budgetOutlines'

/**
 * Draws each category's budget as a dashed outline over its node (budgetOutlines). With none to
 * draw there's no overlay, and the nodes and labels are drawn all the same.
 *
 * @param budget the monthly budget, by category name
 */
export function drawBudgetOverlay(g: Selection<SVGGElement, unknown, null, undefined>, nodes: LaidOutNode[], budget: Record<string, number>): void {
  const outlines = budgetOutlines(nodes, budget)
  if (outlines.length === 0) return
  const overlayGroup = g.append('g').attr('class', 'budget-overlay')
  for (const { x, y, width, height } of outlines) {
    overlayGroup
      .append('rect')
      .attr('x', x)
      .attr('y', y)
      .attr('width', width)
      .attr('height', height)
      .attr('fill', 'none')
      .attr('stroke', '#e2e8f0')
      .attr('stroke-width', 1.5)
      .attr('stroke-dasharray', '4,3')
      .attr('rx', 2)
      .attr('opacity', 0.7)
  }
}
