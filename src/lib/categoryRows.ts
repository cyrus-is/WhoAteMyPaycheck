import type { SankeyData, SankeyNode } from './sankey'
import { decodeEntities } from './htmlEntities'
import { UNSORTED } from './classification'

/** What a tap on a row does, as a click on its node in the chart does */
export type RowAction =
  /** Opens it into its parts, or closes it, listing its rows as it opens */
  | 'open'
  /** Opens the Sort screen: it's Not sorted yet */
  | 'sort'
  /** Lists its rows in the table */
  | 'list'

/** A category of spending (or a view's group, or the part of one opened) as the phone's list shows it */
export interface CategoryRow {
  /** Its node's id in the chart */
  id: string
  label: string
  amount: number
  /** Its share of what went out, 0 to 1 */
  share: number
  /** How long its bar is, 0 to 1: its amount against the biggest row's */
  bar: number
  /** Its node's color in the chart */
  color: string
  /** Not sorted yet, which the chart draws as an outline */
  unsorted: boolean
  action: RowAction
  /** The parts it's opened into, biggest first, while it is the one opened */
  parts?: CategoryRow[]
}

const SORTABLE = `cat:${UNSORTED}`

/**
 * The chart's spending nodes as a list, ranked by dollars: each category (or a view's group), Not
 * sorted yet among them, and not Left over or what went out past what came in. The one opened in
 * the chart holds its parts. A share is of the spending the list holds, so the shares add up to 100%.
 */
export function categoryRows(data: SankeyData): CategoryRow[] {
  const top = data.nodes.filter((node) => node.id.startsWith('cat:') && (node.kind === 'category' || node.kind === 'unsorted'))
  const total = top.reduce((sum, node) => sum + node.value, 0)
  const largest = Math.max(0, ...top.map((node) => node.value))
  const row = (node: SankeyNode, action: RowAction): CategoryRow => ({
    id: node.id,
    label: decodeEntities(node.label),
    amount: node.value,
    share: total > 0 ? node.value / total : 0,
    bar: largest > 0 ? node.value / largest : 0,
    color: node.color,
    unsorted: node.kind === 'unsorted',
    action,
  })
  return byAmount(top).map((node) => {
    if (node.id === SORTABLE) return row(node, 'sort')
    if (!node.opens) return row(node, 'list')
    if (node.id !== data.opened) return row(node, 'open')
    const partIds = new Set(data.links.filter((link) => link.source === node.id).map((link) => link.target))
    const parts = byAmount(data.nodes.filter((part) => partIds.has(part.id))).map((part) => row(part, 'list'))
    return { ...row(node, 'open'), parts }
  })
}

/** Biggest first; equal ones keep their order */
function byAmount(nodes: SankeyNode[]): SankeyNode[] {
  return [...nodes].sort((a, b) => b.value - a.value)
}
