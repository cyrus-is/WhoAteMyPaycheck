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

/** The least room between the first two columns of a chart labelled at the side, which only flows cross */
export const FLOW_GAP = 40

/**
 * Moves the columns of a chart labelled at the side of its nodes: the first column's labels before
 * it, every other column's after it. The first column moves right by what its labels need, and the
 * last left by what its own need; each gap after a middle column is as wide as its labels need, and
 * every gap between columns, which flows cross, at least {@link FLOW_GAP}. Room over is shared
 * equally between the gaps. Short of room, the widest labels give way first: every column's labels
 * get the same most room, as much as there is, and those that need more are to be shortened to it.
 *
 * @param labelWidth how wide a node's label is, in the units of the layout
 * @returns the room each column's labels have, past the 6px from their node, left to right
 */
export function spreadSideColumns<T extends ColumnNode>(nodes: T[], innerWidth: number, labelWidth: (node: T) => number): number[] {
  const columns = [...new Set(nodes.map((d) => d.x0 ?? 0))].sort((a, b) => a - b)
  if (columns.length === 0) return []
  const nodeWidth = (nodes[0].x1 ?? 0) - (nodes[0].x0 ?? 0)
  const need = columns.map((x) => Math.max(0, ...nodes.filter((d) => (d.x0 ?? 0) === x).map(labelWidth)) + LABEL_PADDING)
  const last = columns.length - 1
  // The spaces before the first column, between each two, and after the last: the labels each
  // holds, and the least it can be. The first gap holds none: the first column's labels are before it
  const labels = [need[0], ...columns.slice(0, last).map((_, i) => (i === 0 ? 0 : need[i])), last > 0 ? need[last] : 0]
  const least = labels.map((_, k) => (k > 0 && k <= last ? FLOW_GAP : 0))
  const sized = (most: number) => labels.map((label, k) => Math.max(Math.min(label, most), least[k]))
  const sum = (spaces: number[]) => spaces.reduce((total, space) => total + space, 0)
  const free = Math.max(0, innerWidth - columns.length * nodeWidth)
  let spaces = sized(Infinity)
  if (sum(spaces) <= free) {
    const extra = (free - sum(spaces)) / Math.max(1, last)
    spaces = spaces.map((space, k) => (k > 0 && k <= last ? space + extra : space))
  } else if (sum(least) >= free) {
    spaces = least.map((space) => (sum(least) > 0 ? (space * free) / sum(least) : 0))
  } else {
    // The most room any column's labels get, found by halving: the spaces grow with it
    let [low, high] = [0, Math.max(...labels)]
    for (let i = 0; i < 40; i++) {
      const mid = (low + high) / 2
      if (sum(sized(mid)) > free) high = mid
      else low = mid
    }
    spaces = sized(low)
  }
  const xs: number[] = []
  let x = spaces[0]
  for (let i = 0; i <= last; i++) {
    xs.push(x)
    x += nodeWidth + spaces[i + 1]
  }
  for (const d of nodes) {
    const at = xs[columns.indexOf(d.x0 ?? 0)]
    d.x0 = at
    d.x1 = at + nodeWidth
  }
  // The first column's labels are before it; every other's after it
  return columns.map((_, i) => (i === 0 ? spaces[0] : spaces[i + 1]) - LABEL_PADDING)
}
