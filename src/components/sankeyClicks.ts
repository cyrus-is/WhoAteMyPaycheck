import type { ChartPick } from '../lib/sankey'
import { UNSORTED } from '../lib/classification'

/** The node of everything not sorted yet, which onSort sorts */
const SORTABLE = `cat:${UNSORTED}`

/** What the chart's clicks call */
export interface ChartHandlers {
  /** Lists a node's or a flow's rows */
  onSelect?: (pick: ChartPick) => void
  /** Opens a category or group into its parts, or closes it */
  onToggle?: (nodeId: string) => void
  /** Opens the Sort screen */
  onSort?: () => void
}

/** What a click needs of a node */
export interface ClickNode {
  id: string
  label: string
  opens?: boolean
  transactionIds?: string[]
}

/** What a click on a node does, and the name the keyboard reaches it by */
export interface NodeAction {
  act: () => void
  name: string
  /** Set on a node that opens: whether it is opened */
  expanded?: boolean
}

/**
 * What a click on a node does, or null when it does nothing. A category or group that opens opens,
 * or closes; Not sorted yet as a whole opens the Sort screen, where it can; any other lists its
 * rows, a part named with what it is part of (`within`), as a part may share its category's name.
 */
export function nodeAction(d: ClickNode, { onSelect, onToggle, onSort }: ChartHandlers, opened: boolean, within?: string): NodeAction | null {
  if (onToggle && d.opens) return { act: () => onToggle(d.id), name: `${opened ? 'Hide' : 'Show'} what's in ${d.label}`, expanded: opened }
  const count = d.transactionIds?.length ?? 0
  if (onSort && d.id === SORTABLE && count > 0) {
    return { act: onSort, name: `Sort the ${count} ${count === 1 ? 'transaction' : 'transactions'} not sorted yet` }
  }
  if (!onSelect || count === 0) return null
  const name = within === undefined ? d.label : `${within}: ${d.label}`
  return { act: () => onSelect({ source: d.id }), name: `List the ${count} ${count === 1 ? 'transaction' : 'transactions'} in ${name}` }
}

/**
 * What a click on a flow does, or null when it does nothing. The flow into a category or group is
 * its stream, and does what a click on it does. Any other lists the rows it carries.
 *
 * @param opened the id of the category or group drawn opened, if one is
 */
export function flowAction(source: ClickNode, target: ClickNode, ids: string[] | undefined, handlers: ChartHandlers, opened?: string): (() => void) | null {
  if (target.id.startsWith('cat:')) return nodeAction(target, handlers, target.id === opened)?.act ?? null
  const { onSelect } = handlers
  if (!onSelect || !ids?.length) return null
  return () => onSelect({ source: source.id, target: target.id })
}
