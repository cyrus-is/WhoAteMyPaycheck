import { describe, it, expect } from 'vitest'
import { buildSankeyData, flowLabel, largestColumn, rowsOf, sankeyLayoutHeight } from './sankey'
import type { SankeyData } from './sankey'
import type { Transaction } from './types'

function makeTx(overrides: Partial<Transaction>): Transaction {
  return {
    id: 'tx-1',
    date: new Date('2024-01-15'),
    description: 'TEST MERCHANT',
    amount: 100,
    type: 'debit',
    category: 'Dining',
    subcategory: 'Restaurant',
    sourceFile: 'test.csv',
    ...overrides,
  }
}

const INCOME_TX = makeTx({
  id: 'income-1',
  description: 'PAYROLL DEPOSIT',
  amount: 5000,
  type: 'credit',
  category: 'Income',
  subcategory: 'Payroll',
})

describe('buildSankeyData — simple mode (default)', () => {
  it('produces cat: nodes for expenses in simple mode', () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Dining', subcategory: 'Restaurant', amount: 200 }),
    ]
    const data = buildSankeyData(txns, {})
    const nodeIds = data.nodes.map((n) => n.id)
    expect(nodeIds).toContain('cat:Dining')
    expect(nodeIds.some((id) => id.startsWith('sub:'))).toBe(false)
  })

  it('links spending → cat: in simple mode', () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Groceries', subcategory: 'Supermarket', amount: 300 }),
    ]
    const data = buildSankeyData(txns, {})
    const link = data.links.find((l) => l.source === 'spending' && l.target === 'cat:Groceries')
    expect(link).toBeDefined()
    expect(link?.value).toBe(300)
  })
})

describe('buildSankeyData — detailed mode', () => {
  it("drops a corrected row's subcategory, which belonged to the app's category", () => {
    const txns = [INCOME_TX, makeTx({ id: 'tx-1', category: 'Dining', subcategory: 'Coffee', amount: 40 })]
    const ids = buildSankeyData(txns, { 'tx-1': 'Groceries' }, 0.02, {}, 'detailed').nodes.map((n) => n.id)
    expect(ids).toContain('cat:Groceries')
    expect(ids).not.toContain('sub:Groceries/Coffee')
    expect(buildSankeyData(txns, { 'tx-1': 'Dining' }, 0.02, {}, 'detailed').nodes.map((n) => n.id)).toContain('sub:Dining/Coffee')
  })

  it('emits sub: nodes in detailed mode', () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Dining', subcategory: 'Restaurant', amount: 150 }),
      makeTx({ id: 'tx-2', category: 'Dining', subcategory: 'Food Delivery', amount: 80 }),
    ]
    const data = buildSankeyData(txns, {}, 0.02, {}, 'detailed')
    const nodeIds = data.nodes.map((n) => n.id)
    expect(nodeIds).toContain('cat:Dining')
    expect(nodeIds).toContain('sub:Dining/Restaurant')
    expect(nodeIds).toContain('sub:Dining/Food Delivery')
  })

  it('cat: node value equals sum of its sub: nodes', () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Dining', subcategory: 'Restaurant', amount: 150 }),
      makeTx({ id: 'tx-2', category: 'Dining', subcategory: 'Food Delivery', amount: 80 }),
    ]
    const data = buildSankeyData(txns, {}, 0.02, {}, 'detailed')
    const catNode = data.nodes.find((n) => n.id === 'cat:Dining')
    expect(catNode?.value).toBe(230)

    const subRestaurant = data.nodes.find((n) => n.id === 'sub:Dining/Restaurant')
    const subDelivery = data.nodes.find((n) => n.id === 'sub:Dining/Food Delivery')
    expect(subRestaurant?.value).toBe(150)
    expect(subDelivery?.value).toBe(80)
  })

  it('links spending → cat: → sub: in detailed mode', () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Dining', subcategory: 'Restaurant', amount: 150 }),
    ]
    const data = buildSankeyData(txns, {}, 0.02, {}, 'detailed')

    const spendingToCat = data.links.find(
      (l) => l.source === 'spending' && l.target === 'cat:Dining',
    )
    const catToSub = data.links.find(
      (l) => l.source === 'cat:Dining' && l.target === 'sub:Dining/Restaurant',
    )
    expect(spendingToCat).toBeDefined()
    expect(catToSub).toBeDefined()
    expect(catToSub?.value).toBe(150)
  })

  it('has no spending → sub: direct links (always goes through cat:)', () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Dining', subcategory: 'Restaurant', amount: 150 }),
    ]
    const data = buildSankeyData(txns, {}, 0.02, {}, 'detailed')
    const directLinks = data.links.filter((l) => l.source === 'spending' && l.target.startsWith('sub:'))
    expect(directLinks).toHaveLength(0)
  })

  it('groups transactions with the same subcategory together', () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Dining', subcategory: 'Coffee Shop', amount: 5 }),
      makeTx({ id: 'tx-2', category: 'Dining', subcategory: 'Coffee Shop', amount: 6 }),
    ]
    const data = buildSankeyData(txns, {}, 0.02, {}, 'detailed')
    const subNode = data.nodes.find((n) => n.id === 'sub:Dining/Coffee Shop')
    expect(subNode?.value).toBe(11)
    // Only one sub: node for Coffee Shop (not two)
    const coffeeNodes = data.nodes.filter((n) => n.id === 'sub:Dining/Coffee Shop')
    expect(coffeeNodes).toHaveLength(1)
  })

  it('falls back to category name as subcategory when subcategory is empty', () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Shopping', subcategory: '', amount: 200 }),
    ]
    const data = buildSankeyData(txns, {}, 0.02, {}, 'detailed')
    // Should produce sub:Shopping/Shopping (category name used as fallback)
    const subNode = data.nodes.find((n) => n.id === 'sub:Shopping/Shopping')
    expect(subNode).toBeDefined()
    expect(subNode?.value).toBe(200)
  })

  it('handles multiple categories in detailed mode', () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Dining', subcategory: 'Restaurant', amount: 100 }),
      makeTx({ id: 'tx-2', category: 'Transport', subcategory: 'Gas Station', amount: 60 }),
    ]
    const data = buildSankeyData(txns, {}, 0.02, {}, 'detailed')
    const nodeIds = data.nodes.map((n) => n.id)
    expect(nodeIds).toContain('cat:Dining')
    expect(nodeIds).toContain('cat:Transport')
    expect(nodeIds).toContain('sub:Dining/Restaurant')
    expect(nodeIds).toContain('sub:Transport/Gas Station')
  })

  it('topVendors on sub: nodes reflects vendors within that subcategory', () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', description: 'STARBUCKS', category: 'Dining', subcategory: 'Coffee Shop', amount: 5 }),
      makeTx({ id: 'tx-2', description: 'BLUE BOTTLE', category: 'Dining', subcategory: 'Coffee Shop', amount: 7 }),
      makeTx({ id: 'tx-3', description: 'NOBU', category: 'Dining', subcategory: 'Restaurant', amount: 100 }),
    ]
    const data = buildSankeyData(txns, {}, 0.02, {}, 'detailed')
    const coffeeNode = data.nodes.find((n) => n.id === 'sub:Dining/Coffee Shop')
    expect(coffeeNode?.topVendors?.map((v) => v.name)).not.toContain('Nobu')
  })

  it('simple mode produces no sub: nodes even when subcategory is set', () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Dining', subcategory: 'Restaurant', amount: 100 }),
    ]
    const data = buildSankeyData(txns, {}, 0.02, {}, 'simple')
    const subNodes = data.nodes.filter((n) => n.id.startsWith('sub:'))
    expect(subNodes).toHaveLength(0)
  })

  it('Savings node still links from spending in detailed mode', () => {
    const txns = [
      INCOME_TX, // $5000 income
      makeTx({ id: 'tx-1', category: 'Dining', subcategory: 'Restaurant', amount: 100 }),
    ]
    const data = buildSankeyData(txns, {}, 0.02, {}, 'detailed')
    const savingsLink = data.links.find(
      (l) => l.source === 'spending' && l.target === 'cat:Savings',
    )
    expect(savingsLink).toBeDefined()
  })
})

describe('buildSankeyData — Uncategorized sink (offline-first partial categorization)', () => {
  it('routes a debit transaction still at the parser default (Other, no subcategory) to cat:Uncategorized', () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Other', subcategory: '', amount: 150 }),
    ]
    const data = buildSankeyData(txns, {})
    const nodeIds = data.nodes.map((n) => n.id)
    expect(nodeIds).toContain('cat:Uncategorized')
    expect(nodeIds).not.toContain('cat:Other')
    const node = data.nodes.find((n) => n.id === 'cat:Uncategorized')
    expect(node?.value).toBe(150)
  })

  it('does not route a transaction genuinely classified as Other (has a subcategory) to Uncategorized', () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Other', subcategory: 'Miscellaneous', amount: 150 }),
    ]
    const data = buildSankeyData(txns, {})
    const nodeIds = data.nodes.map((n) => n.id)
    expect(nodeIds).toContain('cat:Other')
    expect(nodeIds).not.toContain('cat:Uncategorized')
  })

  it('an explicit user override on an unclassified transaction wins over the Uncategorized fallback', () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Other', subcategory: '', amount: 150 }),
    ]
    const data = buildSankeyData(txns, { 'tx-1': 'Groceries' })
    const nodeIds = data.nodes.map((n) => n.id)
    expect(nodeIds).toContain('cat:Groceries')
    expect(nodeIds).not.toContain('cat:Uncategorized')
  })

  it('still excludes Transfer-category transactions entirely (never routed to Uncategorized)', () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Transfer', subcategory: '', amount: 500 }),
      makeTx({ id: 'tx-2', category: 'Dining', subcategory: 'Restaurant', amount: 50 }),
    ]
    const data = buildSankeyData(txns, {})
    const nodeIds = data.nodes.map((n) => n.id)
    expect(nodeIds).not.toContain('cat:Uncategorized')
    expect(nodeIds).not.toContain('cat:Transfer')
  })

  it('an unclassified credit (Income default, no subcategory) still counts as income, not an expense node', () => {
    const txns = [
      makeTx({
        id: 'tx-1',
        description: 'UNKNOWN CREDIT SOURCE',
        type: 'credit',
        category: 'Income',
        subcategory: '',
        amount: 200,
      }),
    ]
    const data = buildSankeyData(txns, {})
    expect(data.totalIncome).toBe(200)
    const nodeIds = data.nodes.map((n) => n.id)
    // No expense node at all — the only 'cat:' node is the unspent-income Savings node
    expect(nodeIds).not.toContain('cat:Uncategorized')
    expect(nodeIds).not.toContain('cat:Income')
  })
})

/** Income → Spending → `categories` categories → `perCategory` subcategories under each. */
function detailedChart(categories: number, perCategory: number): SankeyData {
  const data: SankeyData = { nodes: [], links: [], totalIncome: 0, totalExpenses: 0 }
  const node = (id: string) => data.nodes.push({ id, label: id, value: 0, color: '#000' })
  node('src:Pay')
  node('spending')
  data.links.push({ source: 'src:Pay', target: 'spending', value: categories * perCategory * 10 })
  for (let c = 0; c < categories; c++) {
    node(`cat:${c}`)
    data.links.push({ source: 'spending', target: `cat:${c}`, value: perCategory * 10 })
    for (let s = 0; s < perCategory; s++) {
      node(`sub:${c}:${s}`)
      data.links.push({ source: `cat:${c}`, target: `sub:${c}:${s}`, value: 10 })
    }
  }
  return data
}

describe('largestColumn', () => {
  it('counts the nodes in the fullest column', () => {
    expect(largestColumn(detailedChart(4, 12))).toBe(48)
  })

  it('places a node one column past its furthest source, as d3-sankey does', () => {
    // c is reached from a directly and through b, so it sits in column 2, alone.
    const data: SankeyData = {
      nodes: ['a', 'b', 'c'].map((id) => ({ id, label: id, value: 0, color: '#000' })),
      links: [
        { source: 'a', target: 'b', value: 1 },
        { source: 'a', target: 'c', value: 1 },
        { source: 'b', target: 'c', value: 1 },
      ],
      totalIncome: 0,
      totalExpenses: 0,
    }
    expect(largestColumn(data)).toBe(1)
  })

  it('is 0 for an empty chart', () => {
    expect(largestColumn({ nodes: [], links: [], totalIncome: 0, totalExpenses: 0 })).toBe(0)
  })
})

describe('largestColumn with sinks last', () => {
  it('counts every node no flow leaves in the last column, as the justified layout draws it', () => {
    // Pay → Spending → A → A1, A2; Spending → B and Savings, which no flow leaves
    const data: SankeyData = { nodes: [], links: [], totalIncome: 100, totalExpenses: 100 }
    for (const id of ['src:Pay', 'spending', 'cat:A', 'cat:B', 'cat:Savings', 'sub:A1', 'sub:A2']) {
      data.nodes.push({ id, label: id, value: 0, color: '#000' })
    }
    const link = (source: string, target: string) => data.links.push({ source, target, value: 10 })
    link('src:Pay', 'spending')
    link('spending', 'cat:A')
    link('spending', 'cat:B')
    link('spending', 'cat:Savings')
    link('cat:A', 'sub:A1')
    link('cat:A', 'sub:A2')
    expect(largestColumn(data)).toBe(3)
    expect(largestColumn(data, true)).toBe(4)
    expect(sankeyLayoutHeight(data, 0, 10, true)).toBe(2 * 3 * 10)
  })
})

describe('sankeyLayoutHeight', () => {
  it('keeps the given height when the gaps take at most half of it', () => {
    // 10 subcategories: 9 gaps of 12px = 108px, well under half of 540.
    expect(sankeyLayoutHeight(detailedChart(2, 5), 540, 12)).toBe(540)
  })

  it('grows so the gaps take half the fullest column and the flows the other half', () => {
    // 48 subcategories: 47 gaps of 12px = 564px, more than the 540 given.
    expect(sankeyLayoutHeight(detailedChart(4, 12), 540, 12)).toBe(2 * 47 * 12)
  })
})

describe('buildSankeyData — the rows behind each node and flow', () => {
  const rows = [
    INCOME_TX,
    makeTx({ id: 'd1', category: 'Dining', subcategory: 'Restaurant', amount: 50 }),
    makeTx({ id: 'd2', category: 'Dining', subcategory: 'Coffee Shop', amount: 20 }),
    makeTx({ id: 'r1', category: 'Dining', subcategory: 'Restaurant', amount: 5, type: 'credit' }),
    makeTx({ id: 'g1', category: 'Groceries', subcategory: 'Supermarket', amount: 80 }),
    makeTx({ id: 't1', category: 'Transfer', subcategory: '', amount: 500 }),
    // Refunded in full: not drawn
    makeTx({ id: 'h1', category: 'Health', subcategory: 'Pharmacy', amount: 30 }),
    makeTx({ id: 'h2', category: 'Health', subcategory: 'Pharmacy', amount: 30, type: 'credit' }),
  ]
  const nodeIds = (data: ReturnType<typeof buildSankeyData>, id: string) =>
    data.nodes.find((n) => n.id === id)?.transactionIds
  const linkIds = (data: ReturnType<typeof buildSankeyData>, source: string, target: string) =>
    data.links.find((l) => l.source === source && l.target === target)?.transactionIds

  it('gives each income source and category drawn, and the flow into it, its rows: refunds with their category, no transfers', () => {
    const data = buildSankeyData(rows, {})
    expect(nodeIds(data, 'income:Salary')).toEqual(['income-1'])
    expect(linkIds(data, 'income:Salary', 'spending')).toEqual(['income-1'])
    expect(nodeIds(data, 'cat:Dining')).toEqual(['d1', 'd2', 'r1'])
    expect(linkIds(data, 'spending', 'cat:Dining')).toEqual(['d1', 'd2', 'r1'])
    expect([...(nodeIds(data, 'spending') ?? [])].sort()).toEqual(['d1', 'd2', 'g1', 'r1'])
    expect(nodeIds(data, 'cat:Savings')).toBeUndefined()
  })

  it("gives a node's or a flow's rows and name, or null for one the chart doesn't draw", () => {
    const data = buildSankeyData(rows, {})
    const dining = { label: 'Dining', transactionIds: ['d1', 'd2', 'r1'] }
    expect(rowsOf(data, { source: 'cat:Dining' })).toEqual(dining)
    expect(rowsOf(data, { source: 'spending', target: 'cat:Dining' })).toEqual(dining)
    expect(rowsOf(data, { source: 'cat:Health' })).toBeNull()
    expect(rowsOf(data, { source: 'spending', target: 'cat:Travel' })).toBeNull()
    expect(rowsOf(data, { source: 'cat:Savings' })).toBeNull()
  })

  it("lists a corrected row under its new category", () => {
    const data = buildSankeyData(rows, { d2: 'Shopping' })
    expect(nodeIds(data, 'cat:Shopping')).toEqual(['d2'])
    expect(nodeIds(data, 'cat:Dining')).toEqual(['d1', 'r1'])
  })

  it('gives each subcategory, and the flow into it, its own rows', () => {
    const data = buildSankeyData(rows, {}, 0.02, {}, 'detailed')
    expect(nodeIds(data, 'cat:Dining')).toEqual(['d1', 'd2', 'r1'])
    expect(nodeIds(data, 'sub:Dining/Restaurant')).toEqual(['d1', 'r1'])
    expect(linkIds(data, 'cat:Dining', 'sub:Dining/Coffee Shop')).toEqual(['d2'])
  })

  it('puts the rows of income sources merged into Other Income under it', () => {
    const income = (id: string, description: string, amount: number) =>
      makeTx({ id, description, amount, type: 'credit', category: 'Income', subcategory: 'Other' })
    const data = buildSankeyData([
      income('pay', 'PAYROLL', 5000), income('int', 'INTEREST PAID', 3), income('div', 'DIVIDEND', 4), income('gift', 'BIRTHDAY CHECK', 5),
    ], {})
    expect([...(nodeIds(data, 'income:Other Income') ?? [])].sort()).toEqual(['div', 'gift', 'int'])
    expect([...(linkIds(data, 'income:Other Income', 'spending') ?? [])].sort()).toEqual(['div', 'gift', 'int'])
  })
})

describe('flowLabel', () => {
  const node = (id: string, label: string) => ({ id, label })
  it('names a flow by its ends, leaving out the Spending node every flow passes', () => {
    expect(flowLabel(node('income:Salary', 'Salary'), node('spending', 'Spending'))).toBe('Salary')
    expect(flowLabel(node('spending', 'Spending'), node('cat:Dining', 'Dining'))).toBe('Dining')
    expect(flowLabel(node('cat:Dining', 'Dining'), node('sub:Dining/Coffee Shop', 'Coffee Shop'))).toBe('Dining → Coffee Shop')
  })
})
