import type { Transaction } from './types'
import { normalizeVendorName, normalizeSource } from './normalize'
import { categoryLabel, displayCategory, displaySubcategory, UNSORTED } from './classification'
import { inChartOrder, isIncome, spendingAmount, spendingByCategory, toCents } from './spending'
import { normalizeSubcategory } from './taxonomy'

export interface VendorTotal {
  name: string
  amount: number
}

/**
 * What a node stands for: a source of income; the middle node every flow passes through; a
 * spending category or group, or the rows not sorted yet; one of the parts an opened category or
 * group is made of; what's left over; or, when more went out than came in, the difference
 */
export type NodeKind = 'source' | 'hub' | 'category' | 'unsorted' | 'part' | 'leftover' | 'shortfall'

export interface SankeyNode {
  id: string
  label: string
  value: number
  color: string
  kind?: NodeKind
  /** Top vendors by spend — populated for expense category nodes only */
  topVendors?: VendorTotal[]
  /** The transactions the node is made of, so clicking it can list them */
  transactionIds?: string[]
  /** Set on a category or group: whether it opens into more than one part, so is worth opening */
  opens?: boolean
}

export interface SankeyLink {
  source: string
  target: string
  value: number
  /** The transactions the flow carries, so clicking it can list them */
  transactionIds?: string[]
}

export interface SankeyData {
  nodes: SankeyNode[]
  links: SankeyLink[]
  /** What came in, as flowTotals counts it */
  totalIncome: number
  /** The spending drawn: what went out, as flowTotals counts it, in every view but one (see buildSankeyData) */
  totalExpenses: number
  /** Set when rendering a Tax lens — sum of deductible nodes (Schedule A, C, 2441, HSA) */
  totalDeductible?: number
  /** Set when rendering a Tax lens — sum of Non-Deductible node */
  totalNonDeductible?: number
  /** The id of the category or group drawn opened into its parts, if one is (not with `split`) */
  opened?: string
}

export interface SankeyOptions {
  /**
   * The node each row's spending is drawn under, by row id, in place of its category: a view's
   * groups, such as the Essentials groups or the tax areas. Its other rows are drawn under their
   * categories. It never decides whether a credit is income or a refund: the category does.
   */
  groups?: Record<string, string>
  /** Node colors by node name, over the categories' own: a view's colors for its groups */
  colors?: Record<string, string>
  /**
   * The id of the category or group to draw opened into its parts, in a column after it: a
   * category's subcategories, or the categories in a view's group. One with a single part isn't
   * opened, as it would only be drawn again.
   */
  expand?: string | null
  /**
   * Every category or group drawn opened into its parts at once, in place of `expand`: Expand all,
   * and the phone's second page. One of a single part isn't, as with `expand`. None is marked as
   * opening (`opens`), as there's nothing left to open, and `opened` isn't set.
   */
  split?: boolean
  /**
   * The subcategory picked with a row's correction, by row id ('' for none), which an opened
   * category splits its rows by in place of the app's (displaySubcategory)
   */
  subcategories?: Record<string, string>
}

/** Income sources under this share of what came in fold into "Other Income", when there are more than 3 */
export const INCOME_MERGE_SHARE = 0.02

/**
 * The middle node every flow passes through, by what it's named for: what came in, or, when more
 * went out than came in, what went out. Its two meanings have their own ids, so a pick of one is
 * dropped when the chart turns into the other, as a pick of a node the chart no longer has is
 */
const HUB_IN = 'hub:income'
const HUB_OUT = 'hub:out'
/** The sources folded into "Other Income": an id no source's own (`income:<name>`) can be */
const OTHER_INCOME = 'income-other'
/** What came in and didn't go out, after the categories */
const LEFT_OVER = 'leftover'
/** When more went out than came in, the difference, beside the sources of income */
const SHORTFALL = 'shortfall'

const CATEGORY_COLORS: Record<string, string> = {
  Income: '#68d391',
  Housing: '#fc8181',
  Childcare: '#f687b3',
  Education: '#d6bcfa',
  Groceries: '#f6ad55',
  Dining: '#f9a74b',
  Transport: '#76e4f7',
  Travel: '#4fd1c7',
  Shopping: '#b794f4',
  Entertainment: '#fbb6ce',
  Health: '#90cdf4',
  Subscriptions: '#fed7aa',
  Other: '#a0aec0',
  // Distinct from Other — this is the offline-classification remainder, not a real category
  // (docs/product-review-fable.md §5 PR-2's "Uncategorized" sink node).
  [UNSORTED]: '#718096',
}

const INCOME_COLOR = '#68d391'
const HUB_COLOR = '#4a5568'
const SHORTFALL_COLOR = '#fc8181'
/** A node whose name has no color of its own */
const OTHER_COLOR = '#a0aec0'

/**
 * The chart of the rows: what came in, by source, on the left; the middle node; and what went out
 * on the right, by category or by the view's groups, biggest first, then the rows not sorted yet,
 * then what's left over. When more went out than came in, the difference joins the left side as
 * "More than came in" and the middle node reads "Went out"; otherwise it reads "Income".
 *
 * Rows count as flowTotals counts them, by the category each shows as (displayCategory): a refund
 * nets against its category, in whatever group the view puts it. Each category's refunds are
 * netted within its group, and a category its refunds bring to $0 or less there isn't drawn. So
 * the spending drawn equals flowTotals' wentOut when the view groups each category's refunds with
 * its purchases (as taxGroups does): a group's refunds past its purchases of that category can't
 * net against the category's purchases in another group.
 */
export function buildSankeyData(
  transactions: Transaction[],
  overrides: Record<string, string>,
  { groups = {}, colors = {}, expand = null, split = false, subcategories = {} }: SankeyOptions = {},
): SankeyData {
  const nodeColors = { ...CATEGORY_COLORS, ...colors }

  // Money in, by its source; spending, by the node it's drawn under. Transfers are neither
  const income: Transaction[] = []
  const byNode = new Map<string, Transaction[]>()
  for (const tx of transactions) {
    const category = displayCategory(tx, overrides)
    if (category === 'Transfer') continue
    if (isIncome(tx, category)) income.push(tx)
    else push(byNode, groups[tx.id] ?? category, tx)
  }

  const cameIn = toCents(income.reduce((sum, tx) => sum + tx.amount, 0))
  const spending = inChartOrder(
    [...byNode].map(([name, rows]) => drawnSpending(name, rows, overrides)).filter((node) => node.amount > 0),
    (node) => node.name,
    (node) => node.amount,
  )
  const wentOut = toCents(spending.reduce((sum, node) => sum + node.amount, 0))
  const short = wentOut > cameIn

  const nodes: SankeyNode[] = []
  const links: SankeyLink[] = []

  // The middle node, named for its bigger side. Clicked, it lists that side's rows
  const hub = short ? HUB_OUT : HUB_IN
  nodes.push({
    id: hub,
    label: short ? 'Went out' : 'Income',
    value: Math.max(cameIn, wentOut),
    color: HUB_COLOR,
    kind: 'hub',
    transactionIds: short ? spending.flatMap((node) => node.ids) : income.map((tx) => tx.id),
  })

  for (const source of incomeSources(income, cameIn)) {
    nodes.push({ id: source.id, label: source.name, value: source.amount, color: INCOME_COLOR, kind: 'source', transactionIds: source.ids })
    links.push({ source: source.id, target: hub, value: source.amount, transactionIds: source.ids })
  }
  if (short) {
    const value = toCents(wentOut - cameIn)
    nodes.push({ id: SHORTFALL, label: 'More than came in', value, color: SHORTFALL_COLOR, kind: 'shortfall' })
    links.push({ source: SHORTFALL, target: hub, value })
  }

  let opened: string | undefined
  for (const node of spending) {
    const id = `cat:${node.name}`
    const unsorted = node.name === UNSORTED
    const color = nodeColors[node.name] ?? OTHER_COLOR
    // A group opens into its categories, in their own colors; a category into its subcategories, in its color
    const grouped = node.rows.some((tx) => groups[tx.id] !== undefined)
    const parts = unsorted ? [] : partsOf(node, grouped, overrides, subcategories)
    nodes.push({
      id, label: categoryLabel(node.name), value: node.amount, color, kind: unsorted ? 'unsorted' : 'category',
      topVendors: topVendors(node.rows, overrides), transactionIds: node.ids, ...(unsorted || split ? {} : { opens: parts.length > 1 }),
    })
    links.push({ source: hub, target: id, value: node.amount, transactionIds: node.ids })
    if (parts.length < 2 || (!split && id !== expand)) continue
    if (!split) opened = id
    for (const part of parts) {
      const partId = partIdOf(id, part.name)
      // A group's rows not sorted yet are drawn as Not sorted yet is
      const kind = part.name === UNSORTED ? 'unsorted' : 'part'
      nodes.push({
        id: partId, label: categoryLabel(part.name), value: part.amount, color: grouped ? nodeColors[part.name] ?? OTHER_COLOR : color,
        kind, topVendors: topVendors(part.rows, overrides), transactionIds: part.ids,
      })
      links.push({ source: id, target: partId, value: part.amount, transactionIds: part.ids })
    }
  }

  if (cameIn > wentOut) {
    const value = toCents(cameIn - wentOut)
    nodes.push({ id: LEFT_OVER, label: 'Left over', value, color: INCOME_COLOR, kind: 'leftover' })
    links.push({ source: hub, target: LEFT_OVER, value })
  }

  return { nodes, links, totalIncome: cameIn, totalExpenses: wentOut, ...(opened === undefined ? {} : { opened }) }
}

/** How each part's id starts */
const PART = 'sub:'

/** A part's id: the opened node's name, then the part's */
function partIdOf(nodeId: string, part: string): string {
  return `${PART}${nodeId.slice('cat:'.length)}/${part}`
}

/** Whether a node is a part of a category or group opened */
export function isPart(id: string): boolean {
  return id.startsWith(PART)
}

/** Whether the chart has a category or group opened, so a column of parts after them */
export function hasParts(data: SankeyData): boolean {
  return data.links.some((link) => isPart(link.target))
}

/** The chart without the parts of any category or group opened, so it ends at them */
export function withoutParts(data: SankeyData): SankeyData {
  return chartOf(data, data.nodes.filter((node) => !isPart(node.id)), data.links.filter((link) => !isPart(link.target)))
}

/**
 * Only the categories or groups opened, each with its parts: the spending half of a chart drawn with
 * `split`, as a chart of its own. Empty when none is opened
 */
export function partsOnly(data: SankeyData): SankeyData {
  const links = data.links.filter((link) => isPart(link.target))
  const shown = new Set(links.flatMap((link) => [link.source, link.target]))
  return chartOf(data, data.nodes.filter((node) => shown.has(node.id)), links)
}

/** Some of a chart's nodes and flows, with its totals, and none of them opened */
function chartOf(data: SankeyData, nodes: SankeyNode[], links: SankeyLink[]): SankeyData {
  const chart = { ...data, nodes, links }
  delete chart.opened
  return chart
}

/** A node of spending: its total, and the rows it's drawn from */
interface DrawnSpending {
  name: string
  amount: number
  rows: Transaction[]
  ids: string[]
}

/**
 * The spending drawn under one node: each of its categories' purchases less their refunds, where
 * that is above $0, as spendingByCategory nets them, and the rows of those categories
 */
function drawnSpending(name: string, rows: Transaction[], overrides: Record<string, string>): DrawnSpending {
  const totals = spendingByCategory(rows, overrides)
  const drawn = rows.filter((tx) => (totals.get(displayCategory(tx, overrides)) ?? 0) > 0)
  let amount = 0
  for (const total of totals.values()) if (total > 0) amount += total
  return { name, amount: toCents(amount), rows: drawn, ids: drawn.map((tx) => tx.id) }
}

/** A source of income, as the chart draws it */
interface IncomeSource {
  id: string
  name: string
  amount: number
  ids: string[]
}

/**
 * What came in, by source, biggest first. With more than 3 sources, those under
 * INCOME_MERGE_SHARE of it fold into "Other Income", last, under an id of its own: a source the
 * bank names "Other Income" stays a node apart.
 */
function incomeSources(income: Transaction[], cameIn: number): IncomeSource[] {
  const bySource = new Map<string, Transaction[]>()
  for (const tx of income) push(bySource, normalizeSource(tx.description), tx)
  const sources = [...bySource].map(([name, rows]) => ({
    id: `income:${name}`,
    name,
    amount: rows.reduce((sum, tx) => sum + tx.amount, 0),
    ids: rows.map((tx) => tx.id),
  }))
  const small = (source: { amount: number }) => sources.length > 3 && source.amount < cameIn * INCOME_MERGE_SHARE
  const kept = sources.filter((source) => !small(source)).sort((a, b) => b.amount - a.amount)
  const folded = sources.filter(small)
  if (folded.length === 0) return kept
  return [...kept, {
    id: OTHER_INCOME,
    name: 'Other Income',
    amount: folded.reduce((sum, source) => sum + source.amount, 0),
    ids: folded.flatMap((source) => source.ids),
  }]
}

/**
 * What an opened node is drawn as, biggest first, adding up to its total. A view's group opens into
 * its categories, each as the node draws it. A category opens into its subcategories, as the fixed
 * list names them, the user's pick where a correction gives one (displaySubcategory): a row with no
 * subcategory, or one the list doesn't have (the removed Simple mode's and older visits' own words),
 * is under the category's own name, and so is a row corrected to this category from another with
 * no part picked. Each part nets its refunds. Refunds past a part's purchases come off the other
 * parts in proportion to their size, as they come off the category's total, and leave that part
 * undrawn: each other part keeps its share of the total, so none is wiped out by another's refunds.
 */
function partsOf(
  node: DrawnSpending, grouped: boolean, overrides: Record<string, string>, subcategories: Record<string, string>,
): DrawnSpending[] {
  const byPart = new Map<string, Transaction[]>()
  for (const tx of node.rows) {
    const category = displayCategory(tx, overrides)
    if (grouped) {
      push(byPart, category, tx)
      continue
    }
    const sub = displaySubcategory(tx, category, subcategories)
    push(byPart, normalizeSubcategory(category, sub || category), tx)
  }
  // In cents, so the parts add up to the cent
  const parts = [...byPart].map(([name, rows]) => ({
    name,
    cents: Math.round(rows.reduce((sum, tx) => sum + spendingAmount(tx, displayCategory(tx, overrides)), 0) * 100),
    rows,
  }))
  const total = parts.reduce((sum, part) => sum + part.cents, 0)
  const drawn = parts.filter((part) => part.cents > 0)
  const owed = drawn.reduce((sum, part) => sum + part.cents, 0)
  // Each part's share of the total, rounded down, and the cents left to the biggest remainders
  const shares = drawn.map((part) => (part.cents * total) / owed)
  const cents = shares.map(Math.floor)
  let left = total - cents.reduce((sum, c) => sum + c, 0)
  for (const i of shares.map((_, i) => i).sort((a, b) => (shares[b] - cents[b]) - (shares[a] - cents[a]))) {
    if (left <= 0) break
    cents[i] += 1
    left -= 1
  }
  const scaled = drawn
    .map((part, i) => ({ name: part.name, amount: cents[i] / 100, rows: part.rows, ids: part.rows.map((tx) => tx.id) }))
    .filter((part) => part.amount > 0)
  return inChartOrder(scaled, (part) => part.name, (part) => part.amount)
}

/**
 * Whether a clicked node or flow is the given category or group, a flow into or out of it, or one
 * of the parts it opened into
 */
export function pickWithin(pick: ChartPick, nodeId: string): boolean {
  const part = partIdOf(nodeId, '')
  return [pick.source, pick.target].some((id) => id !== undefined && (id === nodeId || id.startsWith(part)))
}

/** The five vendors the rows spent most at, net of refunds */
function topVendors(rows: Transaction[], overrides: Record<string, string>): VendorTotal[] {
  const byVendor = new Map<string, number>()
  for (const tx of rows) {
    const name = normalizeVendorName(tx.description)
    byVendor.set(name, (byVendor.get(name) ?? 0) + spendingAmount(tx, displayCategory(tx, overrides)))
  }
  return [...byVendor]
    .filter(([, amount]) => amount > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, amount]) => ({ name, amount }))
}

/** A node of the chart, or the flow between two: a node has no target */
export interface ChartPick {
  source: string
  target?: string
}

/** What a picked node or flow lists: its name, and the transactions it is made of */
export interface ChartRows {
  label: string
  transactionIds: string[]
}

/** The rows of a node or flow as the chart now draws it, or null when the chart has no such node or flow */
export function rowsOf(data: SankeyData, pick: ChartPick): ChartRows | null {
  const source = data.nodes.find((n) => n.id === pick.source)
  if (!source) return null
  if (pick.target === undefined) {
    return source.transactionIds?.length ? { label: source.label, transactionIds: source.transactionIds } : null
  }
  const target = data.nodes.find((n) => n.id === pick.target)
  const link = data.links.find((l) => l.source === pick.source && l.target === pick.target)
  if (!target || !link?.transactionIds?.length) return null
  return { label: flowLabel(source, target), transactionIds: link.transactionIds }
}

/**
 * What a click on a flow lists: the flow between two nodes, named without the
 * middle node every flow passes through ("Salary", "Dining", "Dining → Coffee Shop").
 */
export function flowLabel(source: { id: string; label: string }, target: { id: string; label: string }): string {
  if (source.id === HUB_IN || source.id === HUB_OUT) return target.label
  if (target.id === HUB_IN || target.id === HUB_OUT) return source.label
  return `${source.label} → ${target.label}`
}

function push<T>(map: Map<string, T[]>, key: string, item: T): void {
  const items = map.get(key)
  if (items) items.push(item)
  else map.set(key, [item])
}

/**
 * The most nodes any one column of the chart holds. Columns are placed as
 * d3-sankey's left alignment places them: a node sits one column to the right
 * of the furthest node that flows into it. With `sinksLast`, as its justified
 * alignment places them: a node no flow leaves goes in the last column.
 */
export function largestColumn(data: SankeyData, sinksLast = false): number {
  const targetsOf = new Map<string, string[]>()
  for (const link of data.links) {
    const targets = targetsOf.get(link.source) ?? []
    targets.push(link.target)
    targetsOf.set(link.source, targets)
  }
  const column = new Map<string, number>()
  let current = new Set(data.nodes.map((n) => n.id))
  // Each pass moves every node reached from the last one a column right, so a
  // node ends one column past its furthest source. A path is at most one step
  // per node; a longer one would mean a cycle, which d3-sankey rejects too.
  for (let depth = 0; current.size > 0 && depth <= data.nodes.length; depth++) {
    const next = new Set<string>()
    for (const id of current) {
      column.set(id, depth)
      for (const target of targetsOf.get(id) ?? []) next.add(target)
    }
    current = next
  }
  if (sinksLast) {
    // As d3-sankey's sankeyJustify draws them: a node no flow leaves goes in the last column
    const last = Math.max(0, ...column.values())
    for (const id of column.keys()) if (!targetsOf.has(id)) column.set(id, last)
  }
  const counts = new Map<number, number>()
  for (const depth of column.values()) counts.set(depth, (counts.get(depth) ?? 0) + 1)
  return Math.max(0, ...counts.values())
}

/**
 * The height to lay the chart out in: at least `minHeight`, and tall enough
 * that the gaps between nodes take at most half of the fullest column, with
 * columns placed as {@link largestColumn} places them.
 * d3-sankey fits a column by shrinking those gaps, and the flows get what is
 * left, so a column of many nodes in a short chart leaves the flows none.
 */
export function sankeyLayoutHeight(data: SankeyData, minHeight: number, nodePadding: number, sinksLast = false): number {
  const gaps = Math.max(0, largestColumn(data, sinksLast) - 1) * nodePadding
  return Math.max(minHeight, 2 * gaps)
}
