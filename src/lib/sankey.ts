import type { Transaction } from './types'
import { EXPENSE_CATEGORIES } from './types'
import { normalizeVendorName, normalizeSource } from './normalize'
import { isUnclassifiedDefault } from './classification'

export interface VendorTotal {
  name: string
  amount: number
}

export interface SankeyNode {
  id: string
  label: string
  value: number
  color: string
  /** Top vendors by spend — populated for expense category nodes only */
  topVendors?: VendorTotal[]
  /** The transactions the node is made of, so clicking it can list them */
  transactionIds?: string[]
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
  totalIncome: number
  totalExpenses: number
  /** Set when rendering a Tax lens — sum of deductible nodes (Schedule A, C, 2441, HSA) */
  totalDeductible?: number
  /** Set when rendering a Tax lens — sum of Non-Deductible node */
  totalNonDeductible?: number
}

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
  Uncategorized: '#718096',
}

const INCOME_COLOR = '#68d391'

export function buildSankeyData(
  transactions: Transaction[],
  overrides: Record<string, string>,
  /** Income sources below this fraction of total are merged into "Other Income". Default 0.02 (2%). */
  mergeThreshold = 0.02,
  /** Extra node colors — merged with CATEGORY_COLORS. Use for lens-specific bucket colors. */
  extraNodeColors: Record<string, string> = {},
  /** 'simple' = 3-column layout (income → spending → categories).
   *  'detailed' = 4-column layout adding subcategory nodes on the right. */
  mode: 'simple' | 'detailed' = 'simple',
): SankeyData {
  const nodeColors = { ...CATEGORY_COLORS, ...extraNodeColors }

  // Apply overrides. isUnclassifiedDefault (shared with the visibility toggle and
  // TransactionTable so all surfaces agree — see lib/classification.ts) routes transactions
  // that haven't been touched by any classification layer to a distinct "Uncategorized" sink
  // rather than silently blending them into a real category (docs/product-review-fable.md §5
  // PR-2). A transaction genuinely classified as Other with a blank subcategory (e.g. an LLM
  // response that omitted one) is the one rare case this can't distinguish — same ambiguity
  // the pre-existing `tx.subcategory || tx.category` detailed-mode fallback had.
  const txns = transactions.map((tx) => {
    const overrideCategory = overrides[tx.id]
    // A subcategory belongs to the app's category (as in CategoryCell): a corrected row no longer has it
    if (overrideCategory !== undefined) return { ...tx, category: overrideCategory, subcategory: overrideCategory === tx.category ? tx.subcategory : '' }
    if (isUnclassifiedDefault(tx)) return { ...tx, category: 'Uncategorized' }
    return tx
  })

  // Filter out transfers
  const nonTransfer = txns.filter((tx) => tx.category !== 'Transfer')

  // EXPENSE_CATEGORIES imported from types.ts — credits with an expense category are refunds

  // Separate income and expenses; credits with an expense category are refunds
  const refundTransactions = nonTransfer.filter(
    (tx) => tx.type === 'credit' && EXPENSE_CATEGORIES.has(tx.category),
  )
  const incomeTransactions = nonTransfer.filter(
    (tx) => tx.type === 'credit' && !EXPENSE_CATEGORIES.has(tx.category),
  )
  const expenseTransactions = nonTransfer.filter((tx) => tx.type === 'debit')

  const totalIncome = incomeTransactions.reduce((s, tx) => s + tx.amount, 0)

  // Group income by source label, merging small ones into "Other Income"
  const incomeBySource = new Map<string, number>()
  const idsBySource = new Map<string, string[]>()
  for (const tx of incomeTransactions) {
    const source = normalizeSource(tx.description)
    incomeBySource.set(source, (incomeBySource.get(source) ?? 0) + tx.amount)
    pushId(idsBySource, source, tx.id)
  }

  // Merge income sources below mergeThreshold into "Other Income"
  const threshold = totalIncome * mergeThreshold
  const mergedIncome = new Map<string, number>()
  const mergedIds = new Map<string, string[]>()
  let otherIncome = 0
  const otherIncomeIds: string[] = []
  for (const [source, amount] of incomeBySource) {
    if (amount < threshold && incomeBySource.size > 3) {
      otherIncome += amount
      otherIncomeIds.push(...(idsBySource.get(source) ?? []))
    } else {
      mergedIncome.set(source, amount)
      mergedIds.set(source, idsBySource.get(source) ?? [])
    }
  }
  if (otherIncome > 0) {
    mergedIncome.set('Other Income', otherIncome)
    mergedIds.set('Other Income', otherIncomeIds)
  }

  // Each category's rows: its expenses and the refunds netted against them
  const idsByCategory = new Map<string, string[]>()
  for (const tx of [...expenseTransactions, ...refundTransactions]) pushId(idsByCategory, tx.category, tx.id)

  // Group expenses by category, and track vendor totals within each category
  const expenseByCategory = new Map<string, number>()
  const vendorsByCategory = new Map<string, Map<string, number>>()
  for (const tx of expenseTransactions) {
    expenseByCategory.set(tx.category, (expenseByCategory.get(tx.category) ?? 0) + tx.amount)
    if (!vendorsByCategory.has(tx.category)) vendorsByCategory.set(tx.category, new Map())
    const vendorName = normalizeVendorName(tx.description)
    const vendors = vendorsByCategory.get(tx.category)!
    vendors.set(vendorName, (vendors.get(vendorName) ?? 0) + tx.amount)
  }

  // Net refunds against their expense category (and vendor totals)
  for (const tx of refundTransactions) {
    const cat = tx.category
    expenseByCategory.set(cat, (expenseByCategory.get(cat) ?? 0) - tx.amount)
    if (!vendorsByCategory.has(cat)) vendorsByCategory.set(cat, new Map())
    const vendorName = normalizeVendorName(tx.description)
    const vendors = vendorsByCategory.get(cat)!
    vendors.set(vendorName, (vendors.get(vendorName) ?? 0) - tx.amount)
  }

  const totalExpenses = [...expenseByCategory.values()]
    .filter((v) => v > 0)
    .reduce((s, v) => s + v, 0)

  // Build nodes
  const nodes: SankeyNode[] = []
  const links: SankeyLink[] = []

  // Central "Spending" node that all income flows through
  nodes.push({
    id: 'spending',
    label: 'Spending',
    value: Math.min(totalIncome, totalExpenses),
    color: '#4a5568',
    // The rows of the categories drawn: one refunds bring to $0 or less isn't
    transactionIds: [...expenseByCategory]
      .filter(([, amount]) => amount > 0)
      .flatMap(([category]) => idsByCategory.get(category) ?? []),
  })

  // Income source nodes (left side)
  for (const [source, amount] of mergedIncome) {
    const nodeId = `income:${source}`
    const transactionIds = mergedIds.get(source) ?? []
    nodes.push({
      id: nodeId,
      label: source,
      value: amount,
      color: INCOME_COLOR,
      transactionIds,
    })
    links.push({
      source: nodeId,
      target: 'spending',
      value: amount,
      transactionIds,
    })
  }

  if (mode === 'detailed') {
    // ── Detailed mode: 4-column layout ─────────────────────────────────────────
    // Group expense transactions by (category, subcategory) for sub: nodes.
    // subcategory '' (unset) is treated as same as the category name itself.
    const expenseBySubcategory = new Map<string, Map<string, number>>()
    const vendorsBySubcategory = new Map<string, Map<string, number>>()
    const idsBySubcategory = new Map<string, string[]>()
    for (const tx of [...expenseTransactions, ...refundTransactions]) {
      pushId(idsBySubcategory, `${tx.category}/${tx.subcategory || tx.category}`, tx.id)
    }

    for (const tx of expenseTransactions) {
      const sub = tx.subcategory || tx.category   // fallback: use category name
      if (!expenseBySubcategory.has(tx.category)) expenseBySubcategory.set(tx.category, new Map())
      const subMap = expenseBySubcategory.get(tx.category)!
      subMap.set(sub, (subMap.get(sub) ?? 0) + tx.amount)

      const subKey = `${tx.category}/${sub}`
      if (!vendorsBySubcategory.has(subKey)) vendorsBySubcategory.set(subKey, new Map())
      const vendorName = normalizeVendorName(tx.description)
      const vendors = vendorsBySubcategory.get(subKey)!
      vendors.set(vendorName, (vendors.get(vendorName) ?? 0) + tx.amount)
    }

    // Net refunds against their (category, subcategory) bucket
    for (const tx of refundTransactions) {
      const sub = tx.subcategory || tx.category
      if (!expenseBySubcategory.has(tx.category)) expenseBySubcategory.set(tx.category, new Map())
      const subMap = expenseBySubcategory.get(tx.category)!
      subMap.set(sub, (subMap.get(sub) ?? 0) - tx.amount)

      const subKey = `${tx.category}/${sub}`
      if (!vendorsBySubcategory.has(subKey)) vendorsBySubcategory.set(subKey, new Map())
      const vendorName = normalizeVendorName(tx.description)
      const vendors = vendorsBySubcategory.get(subKey)!
      vendors.set(vendorName, (vendors.get(vendorName) ?? 0) - tx.amount)
    }

    // Emit cat: + sub: nodes and links
    for (const [category, amount] of expenseByCategory) {
      if (amount <= 0) continue
      const catNodeId = `cat:${category}`
      nodes.push({
        id: catNodeId,
        label: category,
        value: amount,
        color: nodeColors[category] ?? '#a0aec0',
        // topVendors on cat node aggregated across all subcategories
        topVendors: (() => {
          const vendorMap = vendorsByCategory.get(category)
          return vendorMap
            ? [...vendorMap.entries()]
                .filter(([, amt]) => amt > 0)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 5)
                .map(([name, amt]) => ({ name, amount: amt }))
            : []
        })(),
        transactionIds: idsByCategory.get(category) ?? [],
      })
      links.push({ source: 'spending', target: catNodeId, value: amount, transactionIds: idsByCategory.get(category) ?? [] })

      // Subcategory nodes for this category
      const subMap = expenseBySubcategory.get(category)
      if (subMap) {
        for (const [sub, subAmt] of subMap) {
          if (subAmt <= 0) continue
          const subNodeId = `sub:${category}/${sub}`
          const subKey = `${category}/${sub}`
          const vendorMap = vendorsBySubcategory.get(subKey)
          const topVendors = vendorMap
            ? [...vendorMap.entries()]
                .filter(([, amt]) => amt > 0)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 5)
                .map(([name, amt]) => ({ name, amount: amt }))
            : []
          const transactionIds = idsBySubcategory.get(subKey) ?? []
          nodes.push({
            id: subNodeId,
            label: sub,
            value: subAmt,
            color: nodeColors[category] ?? '#a0aec0',
            topVendors,
            transactionIds,
          })
          links.push({ source: catNodeId, target: subNodeId, value: subAmt, transactionIds })
        }
      }
    }
  } else {
    // ── Simple mode: 3-column layout (existing logic) ───────────────────────────
    // Expense category nodes (right side); skip categories fully neutralized by refunds
    for (const [category, amount] of expenseByCategory) {
      if (amount <= 0) continue
      const nodeId = `cat:${category}`
      const vendorMap = vendorsByCategory.get(category)
      const topVendors = vendorMap
        ? [...vendorMap.entries()]
            .filter(([, amt]) => amt > 0)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([name, amt]) => ({ name, amount: amt }))
        : []
      const transactionIds = idsByCategory.get(category) ?? []
      nodes.push({
        id: nodeId,
        label: category,
        value: amount,
        color: nodeColors[category] ?? '#a0aec0',
        topVendors,
        transactionIds,
      })
      links.push({
        source: 'spending',
        target: nodeId,
        value: amount,
        transactionIds,
      })
    }
  }

  // If income > expenses, add "Savings" node
  if (totalIncome > totalExpenses && totalIncome > 0) {
    const savings = totalIncome - totalExpenses
    nodes.push({
      id: 'cat:Savings',
      label: 'Savings',
      value: savings,
      color: '#68d391',
    })
    links.push({
      source: 'spending',
      target: 'cat:Savings',
      value: savings,
    })
  }

  return { nodes, links, totalIncome, totalExpenses }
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
 * Spending node every flow passes through ("Salary", "Dining", "Dining → Coffee Shop").
 */
export function flowLabel(source: { id: string; label: string }, target: { id: string; label: string }): string {
  if (source.id === 'spending') return target.label
  if (target.id === 'spending') return source.label
  return `${source.label} → ${target.label}`
}

function pushId(map: Map<string, string[]>, key: string, id: string): void {
  const ids = map.get(key)
  if (ids) ids.push(id)
  else map.set(key, [id])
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

// normalizeVendorName and normalizeSource are imported from ./normalize
