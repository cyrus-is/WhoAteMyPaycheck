/** A laid-out chart node, as d3-sankey leaves it: its left and right edges */
export interface ColumnNode {
  x0?: number
  x1?: number
}

/** Room left between columns whose labels run up their nodes rather than across the gap */
export const MIDDLE_GAP = 28

/** Room a label takes beyond its text: 6px from its node, 4px clear of the next column */
export const LABEL_PADDING = 10

/**
 * Moves a narrow chart's columns sideways so the labels in the gaps beside the first and last
 * columns get the room they need. The first column's labels sit in the gap after it and the last
 * column's in the gap before it. When both fit, each gap gets its labels' width and the rest is
 * shared. Otherwise the side that needs less gets what it needs, up to 60%, and the other side the
 * rest, so one long name on one side can't take the room from all the names on the other. Gaps
 * between middle columns get {@link MIDDLE_GAP}. Fewer than three columns, or too little room for
 * those gaps, are left alone.
 *
 * @param labelWidth how wide a node's label is, in the units of the layout
 */
export function spreadColumns<T extends ColumnNode>(nodes: T[], innerWidth: number, labelWidth: (node: T) => number): void {
  const columns = [...new Set(nodes.map((d) => d.x0 ?? 0))].sort((a, b) => a - b)
  if (columns.length < 3) return
  const nodeWidth = (nodes[0].x1 ?? 0) - (nodes[0].x0 ?? 0)
  const need = (x: number) => Math.max(0, ...nodes.filter((d) => (d.x0 ?? 0) === x).map(labelWidth)) + LABEL_PADDING
  const left = need(columns[0])
  const right = need(columns[columns.length - 1])
  const room = innerWidth - columns.length * nodeWidth - (columns.length - 3) * MIDDLE_GAP
  if (room <= 0) return
  const firstGap = left + right <= room ? left + (room - left - right) / 2 : shareRoom(left, right, room)
  const last = columns.length - 1
  const xs = columns.map((_, i) =>
    i === 0 ? 0 : i === last ? innerWidth - nodeWidth : nodeWidth + firstGap + (i - 1) * (nodeWidth + MIDDLE_GAP),
  )
  for (const d of nodes) {
    const x = xs[columns.indexOf(d.x0 ?? 0)]
    d.x0 = x
    d.x1 = x + nodeWidth
  }
}

/** The first gap's share of room too small for both sides' labels */
function shareRoom(left: number, right: number, room: number): number {
  const most = room * 0.6
  return left <= right ? Math.min(left, most) : room - Math.min(right, most)
}
