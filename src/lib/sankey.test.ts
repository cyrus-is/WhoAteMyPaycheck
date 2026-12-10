import { describe, it, expect } from 'vitest'
import { buildSankeyData, flowLabel, hasParts, isPart, largestColumn, partsOnly, pickWithin, rowsOf, sankeyLayoutHeight, withoutParts } from './sankey'
import type { SankeyData, SankeyNode } from './sankey'
import type { Transaction } from './types'
import { flowTotals, toCents } from './spending'
import { essentialsGroups } from './lenses/essentials'
import { taxGroups } from './lenses/taxAreas'
import type { TaxArea } from './lenses/types'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { decodeCsv, parseCsvText } from './readCsv'
import { detectFormat, parseTransactions } from './parser'
import { classifyOffline } from './classifyOffline'
import type { Corrections } from './corrections'
import { NO_CORRECTIONS, correctedCategories, correctedSubcategories, withPick } from './corrections'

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

describe('buildSankeyData — the categories', () => {
  it('draws a node for each category, and no parts', () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Dining', subcategory: 'Restaurant', amount: 200 }),
    ]
    const data = buildSankeyData(txns, {})
    const nodeIds = data.nodes.map((n) => n.id)
    expect(nodeIds).toContain('cat:Dining')
    expect(nodeIds.some((id) => id.startsWith('sub:'))).toBe(false)
  })

  it('links the middle node to each category', () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Groceries', subcategory: 'Supermarket', amount: 300 }),
    ]
    const data = buildSankeyData(txns, {})
    const link = data.links.find((l) => l.source === 'hub:income' && l.target === 'cat:Groceries')
    expect(link).toBeDefined()
    expect(link?.value).toBe(300)
  })
})

describe('buildSankeyData — a category opened into its parts', () => {
  const parts = (data: SankeyData, id: string) =>
    data.links.filter((l) => l.source === id).map((l) => data.nodes.find((n) => n.id === l.target)!)
  const partsOf = (data: SankeyData, id: string) => Object.fromEntries(parts(data, id).map((n) => [n.label, n.value]))
  const sum = (nodes: SankeyNode[]) => toCents(nodes.reduce((total, n) => total + n.value, 0))

  it('opens only the node given into its subcategories, biggest first, after it', () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Dining', subcategory: 'Restaurant', amount: 80 }),
      makeTx({ id: 'tx-2', category: 'Dining', subcategory: 'Food Delivery', amount: 150 }),
      makeTx({ id: 'tx-3', category: 'Transport', subcategory: 'Gas Station', amount: 60 }),
    ]
    const data = buildSankeyData(txns, {}, { expand: 'cat:Dining' })
    const ids = data.nodes.map((n) => n.id)
    expect(ids).toEqual(['hub:income', 'income:Salary', 'cat:Dining', 'sub:Dining/Food Delivery', 'sub:Dining/Restaurant', 'cat:Transport', 'leftover'])
    expect(data.nodes.find((n) => n.id === 'sub:Dining/Food Delivery')).toMatchObject({ label: 'Food Delivery', value: 150, kind: 'part', color: '#f9a74b' })
    expect(data.links.find((l) => l.target === 'sub:Dining/Restaurant')).toMatchObject({ source: 'cat:Dining', value: 80, transactionIds: ['tx-1'] })
    // Nothing else changes: the parts come after their category, not from the middle node
    expect(data.links.filter((l) => l.source === 'hub:income').map((l) => l.target)).toEqual(['cat:Dining', 'cat:Transport', 'leftover'])
    expect([data.totalIncome, data.totalExpenses]).toEqual([5000, 290])
    expect(data.opened).toBe('cat:Dining')
    const closed = buildSankeyData(txns, {})
    expect(closed.nodes.some((n) => n.kind === 'part')).toBe(false)
    expect(closed.opened).toBeUndefined()
  })

  it("says which categories open: those of more than one part, as Simple mode's words and a bank's labels fold into one", () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Dining', subcategory: 'Restaurant', amount: 80 }),
      makeTx({ id: 'tx-2', category: 'Dining', subcategory: 'Food Delivery', amount: 150 }),
      // Simple mode's own words
      makeTx({ id: 'tx-3', category: 'Housing', subcategory: 'my rent', amount: 900 }),
      makeTx({ id: 'tx-4', category: 'Housing', subcategory: 'flat', amount: 100 }),
      // A bank's label, with no subcategory
      makeTx({ id: 'tx-5', category: 'Transport', subcategory: '', amount: 60 }),
      makeTx({ id: 'tx-6', category: 'Other', subcategory: '', amount: 10 }),
    ]
    const data = buildSankeyData(txns, {})
    const opens = Object.fromEntries(data.nodes.filter((n) => n.opens !== undefined).map((n) => [n.label, n.opens]))
    expect(opens).toEqual({ Dining: true, Housing: false, Transport: false })
    // One that doesn't is never drawn opened
    for (const expand of ['cat:Housing', 'cat:Transport']) expect(buildSankeyData(txns, {}, { expand })).toEqual(data)
  })

  it('adds up its parts to the category, and puts rows of the same subcategory together', () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Dining', subcategory: 'Coffee Shop', amount: 5.1 }),
      makeTx({ id: 'tx-2', category: 'Dining', subcategory: 'Coffee Shop', amount: 6.2 }),
      makeTx({ id: 'tx-3', category: 'Dining', subcategory: 'Restaurant', amount: 100.3 }),
    ]
    const data = buildSankeyData(txns, {}, { expand: 'cat:Dining' })
    expect(partsOf(data, 'cat:Dining')).toEqual({ Restaurant: 100.3, 'Coffee Shop': 11.3 })
    expect(sum(parts(data, 'cat:Dining'))).toBe(data.nodes.find((n) => n.id === 'cat:Dining')?.value)
  })

  it('nets refunds inside a part', () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Shopping', subcategory: 'Electronics', amount: 300 }),
      makeTx({ id: 'tx-2', category: 'Shopping', subcategory: 'Electronics', amount: 120, type: 'credit' }),
      makeTx({ id: 'tx-3', category: 'Shopping', subcategory: 'Clothing', amount: 90 }),
    ]
    const data = buildSankeyData(txns, {}, { expand: 'cat:Shopping' })
    expect(partsOf(data, 'cat:Shopping')).toEqual({ Electronics: 180, Clothing: 90 })
    expect(data.nodes.find((n) => n.id === 'sub:Shopping/Electronics')?.transactionIds).toEqual(['tx-1', 'tx-2'])
  })

  it("takes a part's refunds past its purchases from the other parts in proportion, so they still add up to the category", () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'e', category: 'Shopping', subcategory: 'Electronics', amount: 100 }),
      makeTx({ id: 'o', category: 'Shopping', subcategory: 'Online Retail', amount: 30 }),
      makeTx({ id: 'c', category: 'Shopping', subcategory: 'Clothing', amount: 10 }),
      makeTx({ id: 'c-back', category: 'Shopping', subcategory: 'Clothing', amount: 130, type: 'credit' }),
    ]
    const data = buildSankeyData(txns, {}, { expand: 'cat:Shopping' })
    expect(data.nodes.find((n) => n.id === 'cat:Shopping')?.value).toBe(10)
    // Each keeps its share: 100 and 30 of 130, to the cent, the cent left over to the bigger remainder
    expect(partsOf(data, 'cat:Shopping')).toEqual({ Electronics: 7.69, 'Online Retail': 2.31 })
    expect(sum(parts(data, 'cat:Shopping'))).toBe(10)
    // The flows out of the category carry what flows in, so d3 draws it no taller than its flow
    const into = data.links.find((l) => l.target === 'cat:Shopping')!.value
    expect(sum(parts(data, 'cat:Shopping'))).toBe(into)
    // And each still lists its rows
    expect(data.nodes.find((n) => n.id === 'sub:Shopping/Electronics')?.transactionIds).toEqual(['e'])
    expect(data.nodes.find((n) => n.id === 'sub:Shopping/Online Retail')?.transactionIds).toEqual(['o'])

    // With one part left, the category has nothing more to show, so it doesn't open
    const one = buildSankeyData(txns.filter((tx) => tx.id !== 'o').map((tx) => (tx.id === 'c-back' ? { ...tx, amount: 60 } : tx)), {}, { expand: 'cat:Shopping' })
    expect(one.nodes.find((n) => n.id === 'cat:Shopping')).toMatchObject({ value: 50, opens: false })
    expect(one.opened).toBeUndefined()
  })

  it("folds a subcategory the fixed list doesn't have, as Simple mode and older visits gave, into the category's own name", () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Dining', subcategory: 'Sushi Bar', amount: 40 }),
      makeTx({ id: 'tx-2', category: 'Dining', subcategory: 'coffee shop', amount: 5 }),
      makeTx({ id: 'tx-3', category: 'Dining', subcategory: '', amount: 20 }),
      makeTx({ id: 'tx-4', category: 'Dining', subcategory: 'Fast Food', amount: 12 }),
    ]
    const data = buildSankeyData(txns, {}, { expand: 'cat:Dining' })
    expect(partsOf(data, 'cat:Dining')).toEqual({ Dining: 60, 'Fast Food': 12, 'Coffee Shop': 5 })
    expect(data.nodes.find((n) => n.id === 'sub:Dining/Dining')).toMatchObject({ transactionIds: ['tx-1', 'tx-3'], color: '#f9a74b' })
  })

  it("drops a corrected row's subcategory, which belonged to the app's category", () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Dining', subcategory: 'Coffee Shop', amount: 40 }),
      makeTx({ id: 'tx-2', category: 'Dining', subcategory: 'Restaurant', amount: 10 }),
      makeTx({ id: 'tx-3', category: 'Groceries', subcategory: 'Supermarket', amount: 10 }),
    ]
    expect(partsOf(buildSankeyData(txns, { 'tx-1': 'Groceries' }, { expand: 'cat:Groceries' }), 'cat:Groceries')).toEqual({ Groceries: 40, Supermarket: 10 })
    expect(partsOf(buildSankeyData(txns, { 'tx-1': 'Dining' }, { expand: 'cat:Dining' }), 'cat:Dining')).toEqual({ 'Coffee Shop': 40, Restaurant: 10 })
  })

  it('splits by the subcategory picked with a correction, a sample file read as the app reads it', () => {
    const { headers, rows } = parseCsvText(decodeCsv(new Uint8Array(readFileSync(resolve(__dirname, '../../sample-data/chase-checking.csv')))))
    const { transactions } = parseTransactions('chase-checking.csv', rows, detectFormat(headers, rows))
    const [file] = classifyOffline([{ id: 'f', name: 'chase-checking.csv', rawHeaders: headers, transactions }])
    const shown = (corrections: Corrections) => {
      const data = buildSankeyData(file.transactions, correctedCategories(file.transactions, corrections), {
        expand: 'cat:Dining', subcategories: correctedSubcategories(file.transactions, corrections),
      })
      return { parts: partsOf(data, 'cat:Dining'), data }
    }
    const before = shown(NO_CORRECTIONS)
    const coffee = file.transactions.find((tx) => tx.description.startsWith('STARBUCKS'))!
    expect(coffee).toMatchObject({ category: 'Dining', subcategory: 'Coffee Shop' })
    // The coffee moves from Coffee Shop to Restaurant; Dining's total stays as it was
    const moved = shown(withPick(NO_CORRECTIONS, coffee, 'Dining', 'Restaurant'))
    expect(moved.parts['Coffee Shop'] ?? 0).toBeCloseTo((before.parts['Coffee Shop'] ?? 0) - coffee.amount, 2)
    expect(moved.parts.Restaurant).toBeCloseTo((before.parts.Restaurant ?? 0) + coffee.amount, 2)
    expect(moved.data.nodes.find((n) => n.id === 'sub:Dining/Restaurant')?.transactionIds).toContain(coffee.id)
    expect(moved.data.nodes.find((n) => n.id === 'cat:Dining')?.value).toBe(before.data.nodes.find((n) => n.id === 'cat:Dining')?.value)
    // None folds it into Dining's own name, as a part off the list does
    const none = shown(withPick(NO_CORRECTIONS, coffee, 'Dining', ''))
    expect(none.data.nodes.find((n) => n.id === 'sub:Dining/Dining')?.transactionIds).toContain(coffee.id)
  })

  it("gives each part its own top vendors", () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', description: 'STARBUCKS', category: 'Dining', subcategory: 'Coffee Shop', amount: 5 }),
      makeTx({ id: 'tx-2', description: 'BLUE BOTTLE', category: 'Dining', subcategory: 'Coffee Shop', amount: 7 }),
      makeTx({ id: 'tx-3', description: 'NOBU', category: 'Dining', subcategory: 'Restaurant', amount: 100 }),
    ]
    const data = buildSankeyData(txns, {}, { expand: 'cat:Dining' })
    const coffeeNode = data.nodes.find((n) => n.id === 'sub:Dining/Coffee Shop')
    expect(coffeeNode?.topVendors?.map((v) => v.name)).not.toContain('Nobu')
  })

  it("doesn't open the rows not sorted yet, Left over, or a node the chart doesn't draw", () => {
    const txns = [INCOME_TX, makeTx({ id: 'tx-1', category: 'Other', subcategory: '', amount: 40 })]
    const closed = buildSankeyData(txns, {})
    for (const expand of ['cat:Uncategorized', 'leftover', 'hub:income', 'cat:Travel']) {
      expect(buildSankeyData(txns, {}, { expand })).toEqual(closed)
    }
  })

  it('opens a group into its categories, each in its own color, adding up to the group', () => {
    const rows = [
      INCOME_TX,
      makeTx({ id: 's', category: 'Shopping', subcategory: 'Electronics', amount: 120 }),
      makeTx({ id: 's-back', category: 'Shopping', subcategory: 'Electronics', amount: 45, type: 'credit' }),
      makeTx({ id: 't', category: 'Travel', subcategory: 'Hotel', amount: 300 }),
      makeTx({ id: 't2', category: 'Travel', subcategory: 'Flight', amount: 200 }),
      makeTx({ id: 'h', category: 'Health', subcategory: 'Gym', amount: 30 }),
      makeTx({ id: 'h-back', category: 'Health', subcategory: 'Gym', amount: 40, type: 'credit' }),
    ]
    const data = buildSankeyData(rows, {}, { groups: essentialsGroups(rows, {}), expand: 'cat:Discretionary' })
    expect(partsOf(data, 'cat:Discretionary')).toEqual({ Travel: 500, Shopping: 75 })
    expect(sum(parts(data, 'cat:Discretionary'))).toBe(data.nodes.find((n) => n.id === 'cat:Discretionary')?.value)
    expect(data.nodes.find((n) => n.id === 'sub:Discretionary/Shopping')).toMatchObject({ color: '#b794f4', transactionIds: ['s', 's-back'] })
    expect(data.nodes.find((n) => n.id === 'sub:Discretionary/Travel')?.color).toBe('#4fd1c7')
    // Fixed Essential is closed; Health's refunds past its purchases leave it out of the chart
    expect(data.nodes.find((n) => n.id === 'cat:Fixed Essential')).toBeUndefined()
    expect(data.nodes.filter((n) => n.kind === 'part')).toHaveLength(2)
  })

  it('opens a tax area into its categories, and a category the tax view has no answer for into its subcategories', () => {
    const rows = [
      INCOME_TX,
      makeTx({ id: 'd', category: 'Dining', subcategory: 'Restaurant', amount: 80 }),
      makeTx({ id: 'u', category: 'Other', subcategory: '', amount: 70 }),
      makeTx({ id: 'g', category: 'Groceries', subcategory: 'Supermarket', amount: 50 }),
    ]
    const groups = taxGroups(rows, {}, [{ id: 'd', taxArea: 'schedule-c', ambiguous: false }, { id: 'u', taxArea: 'schedule-c', ambiguous: false }], {})
    const area = buildSankeyData(rows, {}, { groups, expand: 'cat:Business Expenses' })
    expect(partsOf(area, 'cat:Business Expenses')).toEqual({ Dining: 80, 'Not sorted yet': 70 })
    // Its rows not sorted yet are drawn as Not sorted yet is
    expect(parts(area, 'cat:Business Expenses').map((n) => n.kind)).toEqual(['part', 'unsorted'])
    const more = [...rows, makeTx({ id: 'g2', category: 'Groceries', subcategory: 'Specialty Food', amount: 20 })]
    const category = buildSankeyData(more, {}, { groups, expand: 'cat:Groceries' })
    expect(partsOf(category, 'cat:Groceries')).toEqual({ Supermarket: 50, 'Specialty Food': 20 })
  })
})

describe('buildSankeyData — every category opened at once (split)', () => {
  const partsOf = (data: SankeyData, id: string) =>
    Object.fromEntries(data.links.filter((l) => l.source === id).map((l) => [data.nodes.find((n) => n.id === l.target)!.label, l.value]))
  const rows = [
    INCOME_TX,
    makeTx({ id: 'd1', category: 'Dining', subcategory: 'Restaurant', amount: 80 }),
    makeTx({ id: 'd2', category: 'Dining', subcategory: 'Coffee Shop', amount: 30.1 }),
    makeTx({ id: 'd3', category: 'Dining', subcategory: 'Sushi Bar', amount: 20 }),
    makeTx({ id: 'd4', category: 'Dining', subcategory: 'Restaurant', amount: 15, type: 'credit' }),
    makeTx({ id: 's1', category: 'Shopping', subcategory: 'Electronics', amount: 300 }),
    makeTx({ id: 's2', category: 'Shopping', subcategory: 'Clothing', amount: 45.45 }),
    makeTx({ id: 'h1', category: 'Housing', subcategory: 'Rent/Mortgage', amount: 1200 }),
    makeTx({ id: 'u1', category: 'Other', subcategory: '', amount: 70 }),
    makeTx({ id: 'u2', category: 'Other', subcategory: '', amount: 5 }),
  ]
  const data = buildSankeyData(rows, {}, { split: true })

  it('opens every category of more than one part into its parts, each adding up to its category', () => {
    expect(partsOf(data, 'cat:Dining')).toEqual({ Restaurant: 65, 'Coffee Shop': 30.1, Dining: 20 })
    expect(partsOf(data, 'cat:Shopping')).toEqual({ Electronics: 300, Clothing: 45.45 })
    for (const id of ['cat:Dining', 'cat:Shopping']) {
      const total = toCents(Object.values(partsOf(data, id)).reduce((sum, value) => sum + value, 0))
      expect(total).toBe(data.nodes.find((n) => n.id === id)?.value)
    }
    // Housing has one part: it would only be drawn again, as when one is opened
    expect(partsOf(data, 'cat:Housing')).toEqual({})
    // Nothing is marked as opening, nor as the one opened: there is nothing left to open
    expect(data.nodes.some((n) => n.opens !== undefined)).toBe(false)
    expect(data.opened).toBeUndefined()
    // And nothing else changes
    const unmarked = (chart: SankeyData) => ({ ...chart, nodes: chart.nodes.map((node) => {
      const copy = { ...node }
      delete copy.opens
      return copy
    }) })
    expect(withoutParts(data)).toEqual(unmarked(buildSankeyData(rows, {})))
    expect([data.totalIncome, data.totalExpenses]).toEqual([5000, 1735.55])
  })

  it("nets refunds inside a part, and folds a part off the list into the category's own name", () => {
    expect(data.nodes.find((n) => n.id === 'sub:Dining/Restaurant')).toMatchObject({ value: 65, transactionIds: ['d1', 'd4'] })
    expect(data.nodes.find((n) => n.id === 'sub:Dining/Dining')).toMatchObject({ label: 'Dining', transactionIds: ['d3'] })
  })

  it('opens neither Not sorted yet nor Left over: they end with the categories', () => {
    expect(partsOf(data, 'cat:Uncategorized')).toEqual({})
    expect(partsOf(data, 'leftover')).toEqual({})
    expect(data.nodes.find((n) => n.id === 'cat:Uncategorized')).toMatchObject({ kind: 'unsorted', transactionIds: ['u1', 'u2'] })
  })

  it('gives each part, and the flow into it, its own rows', () => {
    expect(rowsOf(data, { source: 'sub:Shopping/Clothing' })).toEqual({ label: 'Clothing', transactionIds: ['s2'] })
    expect(rowsOf(data, { source: 'cat:Shopping', target: 'sub:Shopping/Electronics' })).toEqual({ label: 'Shopping → Electronics', transactionIds: ['s1'] })
  })

  it('has every node and flow of the chart with one category opened, with the same rows', () => {
    const one = buildSankeyData(rows, {}, { expand: 'cat:Dining' })
    for (const node of one.nodes) expect(rowsOf(data, { source: node.id })).toEqual(rowsOf(one, { source: node.id }))
    for (const link of one.links) expect(rowsOf(data, link)).toEqual(rowsOf(one, link))
  })
})

describe('withoutParts and partsOnly', () => {
  const rows = [
    INCOME_TX,
    makeTx({ id: 'd1', category: 'Dining', subcategory: 'Restaurant', amount: 80 }),
    makeTx({ id: 'd2', category: 'Dining', subcategory: 'Coffee Shop', amount: 30 }),
    makeTx({ id: 't1', category: 'Transport', subcategory: 'Gas Station', amount: 60 }),
  ]

  it('takes the parts off a chart, so it ends at the categories, and none is opened', () => {
    const opened = buildSankeyData(rows, {}, { expand: 'cat:Dining' })
    expect(hasParts(opened)).toBe(true)
    const closed = withoutParts(opened)
    expect(hasParts(closed)).toBe(false)
    expect(closed).toEqual({ ...buildSankeyData(rows, {}), nodes: closed.nodes })
    expect(closed.nodes.map((n) => n.id)).toEqual(['hub:income', 'income:Salary', 'cat:Dining', 'cat:Transport', 'leftover'])
    expect(closed.opened).toBeUndefined()
  })

  it('keeps only the categories opened, with their parts and the flows between them', () => {
    const parts = partsOnly(buildSankeyData(rows, {}, { split: true }))
    expect(parts.nodes.map((n) => n.id)).toEqual(['cat:Dining', 'sub:Dining/Restaurant', 'sub:Dining/Coffee Shop'])
    expect(parts.links.map((l) => [l.source, l.target, l.value])).toEqual([
      ['cat:Dining', 'sub:Dining/Restaurant', 80], ['cat:Dining', 'sub:Dining/Coffee Shop', 30],
    ])
    expect(partsOnly(buildSankeyData(rows, {})).nodes).toEqual([])
    expect(isPart('sub:Dining/Restaurant')).toBe(true)
    expect(isPart('cat:Dining')).toBe(false)
  })
})

describe('buildSankeyData — Not sorted yet (offline-first partial categorization)', () => {
  it('routes a debit transaction still at the parser default (Other, no subcategory) to cat:Uncategorized, named Not sorted yet', () => {
    const txns = [
      INCOME_TX,
      makeTx({ id: 'tx-1', category: 'Other', subcategory: '', amount: 150 }),
      makeTx({ id: 'tx-2', category: 'Other', subcategory: '', amount: 25 }),
    ]
    const data = buildSankeyData(txns, {})
    const nodeIds = data.nodes.map((n) => n.id)
    expect(nodeIds).not.toContain('cat:Other')
    const node = data.nodes.find((n) => n.id === 'cat:Uncategorized')
    expect(node).toMatchObject({ label: 'Not sorted yet', kind: 'unsorted', value: 175, transactionIds: ['tx-1', 'tx-2'] })
    expect(rowsOf(data, { source: 'cat:Uncategorized' })).toEqual({ label: 'Not sorted yet', transactionIds: ['tx-1', 'tx-2'] })
  })

  it("counts Claude's stand-in for a skipped row as not sorted yet", () => {
    // categorize.ts leaves Other with no subcategory for a row missing from its reply, debit or credit
    const data = buildSankeyData([
      makeTx({ id: 'out', category: 'Other', subcategory: '', amount: 60 }),
      makeTx({ id: 'in', description: 'QXJ DEPOSIT 7', type: 'credit', category: 'Other', subcategory: '', amount: 90 }),
    ], {})
    expect(data.nodes.find((n) => n.id === 'cat:Uncategorized')?.transactionIds).toEqual(['out'])
    // The credit came in: it isn't a refund of anything
    expect(data.totalIncome).toBe(90)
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
    // No spending node at all: it's all left over
    expect(nodeIds).toEqual(['hub:income', 'income:UNKNOWN CREDIT SOURCE', 'leftover'])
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
    // Pay → Income → A → A1, A2; Income → B and Left over, which no flow leaves
    const data: SankeyData = { nodes: [], links: [], totalIncome: 100, totalExpenses: 100 }
    for (const id of ['src:Pay', 'spending', 'cat:A', 'cat:B', 'leftover', 'sub:A1', 'sub:A2']) {
      data.nodes.push({ id, label: id, value: 0, color: '#000' })
    }
    const link = (source: string, target: string) => data.links.push({ source, target, value: 10 })
    link('src:Pay', 'spending')
    link('spending', 'cat:A')
    link('spending', 'cat:B')
    link('spending', 'leftover')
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
    expect(linkIds(data, 'income:Salary', 'hub:income')).toEqual(['income-1'])
    expect(nodeIds(data, 'cat:Dining')).toEqual(['d1', 'd2', 'r1'])
    expect(linkIds(data, 'hub:income', 'cat:Dining')).toEqual(['d1', 'd2', 'r1'])
    // The middle node reads Income: it lists what came in
    expect(nodeIds(data, 'hub:income')).toEqual(['income-1'])
    expect(nodeIds(data, 'leftover')).toBeUndefined()
  })

  it("gives a node's or a flow's rows and name, or null for one the chart doesn't draw", () => {
    const data = buildSankeyData(rows, {})
    const dining = { label: 'Dining', transactionIds: ['d1', 'd2', 'r1'] }
    expect(rowsOf(data, { source: 'cat:Dining' })).toEqual(dining)
    expect(rowsOf(data, { source: 'hub:income', target: 'cat:Dining' })).toEqual(dining)
    expect(rowsOf(data, { source: 'cat:Health' })).toBeNull()
    expect(rowsOf(data, { source: 'hub:income', target: 'cat:Travel' })).toBeNull()
    expect(rowsOf(data, { source: 'leftover' })).toBeNull()
  })

  it("lists a corrected row under its new category", () => {
    const data = buildSankeyData(rows, { d2: 'Shopping' })
    expect(nodeIds(data, 'cat:Shopping')).toEqual(['d2'])
    expect(nodeIds(data, 'cat:Dining')).toEqual(['d1', 'r1'])
  })

  it('gives each part of an opened category, and the flow into it, its own rows', () => {
    const data = buildSankeyData(rows, {}, { expand: 'cat:Dining' })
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
    expect([...(nodeIds(data, 'income-other') ?? [])].sort()).toEqual(['div', 'gift', 'int'])
    expect([...(linkIds(data, 'income-other', 'hub:income') ?? [])].sort()).toEqual(['div', 'gift', 'int'])
  })
})

describe('pickWithin', () => {
  it('says whether a pick is a node, a flow into or out of it, or one of its parts', () => {
    const node = 'cat:Dining'
    expect(pickWithin({ source: 'cat:Dining' }, node)).toBe(true)
    expect(pickWithin({ source: 'hub:income', target: 'cat:Dining' }, node)).toBe(true)
    expect(pickWithin({ source: 'sub:Dining/Coffee Shop' }, node)).toBe(true)
    expect(pickWithin({ source: 'cat:Dining', target: 'sub:Dining/Coffee Shop' }, node)).toBe(true)
    expect(pickWithin({ source: 'cat:Housing' }, node)).toBe(false)
    expect(pickWithin({ source: 'income:Salary', target: 'hub:income' }, node)).toBe(false)
    // A category whose name starts the same isn't it
    expect(pickWithin({ source: 'cat:Dining Out' }, node)).toBe(false)
    expect(pickWithin({ source: 'sub:Dining Out/Bar' }, node)).toBe(false)
  })
})

describe('flowLabel', () => {
  const node = (id: string, label: string) => ({ id, label })
  it('names a flow by its ends, leaving out the middle node every flow passes', () => {
    expect(flowLabel(node('income:Salary', 'Salary'), node('hub:income', 'Income'))).toBe('Salary')
    expect(flowLabel(node('hub:income', 'Income'), node('cat:Dining', 'Dining'))).toBe('Dining')
    expect(flowLabel(node('shortfall', 'More than came in'), node('hub:out', 'Went out'))).toBe('More than came in')
    expect(flowLabel(node('hub:out', 'Went out'), node('cat:Dining', 'Dining'))).toBe('Dining')
    expect(flowLabel(node('cat:Dining', 'Dining'), node('sub:Dining/Coffee Shop', 'Coffee Shop'))).toBe('Dining → Coffee Shop')
  })
})

const income = (id: string, description: string, amount: number, subcategory = 'Payroll') =>
  makeTx({ id, description, amount, type: 'credit', category: 'Income', subcategory })
const spend = (id: string, category: string, amount: number, description = 'TEST MERCHANT') =>
  makeTx({ id, description, amount, category, subcategory: 'Misc' })
const refund = (id: string, category: string, amount: number, description = 'TEST MERCHANT') =>
  makeTx({ id, description, amount, type: 'credit', category, subcategory: 'Misc' })

describe('buildSankeyData — the middle node, Left over and More than came in', () => {
  it('names the middle node Income when what came in covers what went out, and draws the rest as Left over', () => {
    const data = buildSankeyData([income('pay', 'PAYROLL', 3000), spend('g', 'Groceries', 1200)], {})
    expect(data.nodes.find((n) => n.id === 'hub:income')).toMatchObject({ label: 'Income', kind: 'hub', value: 3000 })
    expect(data.nodes.find((n) => n.id === 'leftover')).toMatchObject({ label: 'Left over', kind: 'leftover', value: 1800 })
    expect(data.links.find((l) => l.target === 'leftover')).toMatchObject({ source: 'hub:income', value: 1800 })
    expect(data.nodes.find((n) => n.id === 'shortfall')).toBeUndefined()
  })

  it('names it Went out when more went out than came in, and draws the difference as More than came in', () => {
    const data = buildSankeyData([income('pay', 'PAYROLL', 1000), spend('g', 'Groceries', 1200), spend('d', 'Dining', 300)], {})
    expect(data.nodes.find((n) => n.id === 'hub:out')).toMatchObject({ label: 'Went out', value: 1500 })
    expect(data.nodes.find((n) => n.id === 'shortfall')).toMatchObject({ label: 'More than came in', kind: 'shortfall', value: 500, color: '#fc8181' })
    // Beside the sources, flowing into the middle node, so its two sides match
    expect(data.links.find((l) => l.source === 'shortfall')).toMatchObject({ target: 'hub:out', value: 500 })
    const into = data.links.filter((l) => l.target === 'hub:out').reduce((sum, l) => sum + l.value, 0)
    const out = data.links.filter((l) => l.source === 'hub:out').reduce((sum, l) => sum + l.value, 0)
    expect(into).toBe(out)
    expect(data.nodes.find((n) => n.id === 'leftover')).toBeUndefined()
    // Clicked, it lists what went out
    expect(rowsOf(data, { source: 'hub:out' })).toEqual({ label: 'Went out', transactionIds: ['g', 'd'] })
  })

  it('draws only spending as More than came in when nothing came in', () => {
    const data = buildSankeyData([spend('g', 'Groceries', 80)], {})
    expect(data.nodes.map((n) => n.id)).toEqual(['hub:out', 'shortfall', 'cat:Groceries'])
  })

  it('gives the middle node a new id when it turns from what came in to what went out, so a pick of it is dropped', () => {
    const rows = [income('pay', 'PAYROLL', 1000), spend('g', 'Groceries', 800)]
    const before = buildSankeyData(rows, {})
    expect(rowsOf(before, { source: 'hub:income' })).toEqual({ label: 'Income', transactionIds: ['pay'] })
    const after = buildSankeyData(rows, { pay: 'Transfer' })
    expect(rowsOf(after, { source: 'hub:income' })).toBeNull()
    expect(rowsOf(after, { source: 'hub:out' })).toEqual({ label: 'Went out', transactionIds: ['g'] })
  })

  it('draws neither when the two match', () => {
    const data = buildSankeyData([income('pay', 'PAYROLL', 80), spend('g', 'Groceries', 80)], {})
    expect(data.nodes.map((n) => n.id)).toEqual(['hub:income', 'income:Salary', 'cat:Groceries'])
    expect(data.nodes[0].label).toBe('Income')
  })
})

describe('buildSankeyData — the order nodes are drawn in', () => {
  it('draws categories biggest first, then Not sorted yet, then Left over', () => {
    const data = buildSankeyData([
      income('pay', 'PAYROLL', 5000),
      spend('d', 'Dining', 40),
      makeTx({ id: 'u', category: 'Other', subcategory: '', amount: 900 }),
      spend('h', 'Housing', 1500),
      spend('g', 'Groceries', 300),
    ], {})
    const right = data.nodes.filter((n) => n.kind !== 'hub' && n.kind !== 'source').map((n) => n.label)
    expect(right).toEqual(['Housing', 'Groceries', 'Dining', 'Not sorted yet', 'Left over'])
  })

  it('draws the sources of income biggest first, then Other Income, then More than came in', () => {
    const data = buildSankeyData([
      income('i', 'INTEREST PAID', 3, 'Interest'),
      income('p', 'PAYROLL', 2000),
      income('z', 'ZELLE FROM A FRIEND', 400, 'Peer'),
      income('d', 'DIVIDEND', 4, 'Dividends'),
      spend('h', 'Housing', 3000),
    ], {})
    const left = data.nodes.filter((n) => n.kind === 'source' || n.kind === 'shortfall').map((n) => n.label)
    expect(left).toEqual(['Salary', 'Peer Transfer', 'Other Income', 'More than came in'])
  })
})

describe('buildSankeyData — income sources under 2% fold into Other Income', () => {
  it('folds sources under 2% of what came in, with more than 3 sources', () => {
    const data = buildSankeyData([
      income('p', 'PAYROLL', 5000), income('i', 'INTEREST PAID', 99, 'Interest'),
      income('d', 'DIVIDEND', 101, 'Dividends'), income('z', 'ZELLE FROM A FRIEND', 50, 'Peer'),
    ], {})
    // 2% of $5,250 is $105
    const sources = data.nodes.filter((n) => n.kind === 'source').map((n) => [n.label, n.value])
    expect(sources).toEqual([['Salary', 5000], ['Other Income', 250]])
  })

  it('keeps a source the bank names Other Income apart from the sources folded into Other Income', () => {
    const data = buildSankeyData([
      income('p', 'PAYROLL', 5000), income('o', 'Other Income', 900, 'Other'), income('i', 'INTEREST PAID', 9, 'Interest'),
      income('d', 'DIVIDEND', 11, 'Dividends'),
    ], {})
    const sources = data.nodes.filter((n) => n.kind === 'source').map((n) => [n.id, n.label, n.value])
    expect(sources).toEqual([['income:Salary', 'Salary', 5000], ['income:Other Income', 'Other Income', 900], ['income-other', 'Other Income', 20]])
    expect(rowsOf(data, { source: 'income:Other Income' })?.transactionIds).toEqual(['o'])
    expect(rowsOf(data, { source: 'income-other' })?.transactionIds).toEqual(['i', 'd'])
  })

  it('folds none with 3 sources or fewer', () => {
    const data = buildSankeyData([
      income('p', 'PAYROLL', 5000), income('i', 'INTEREST PAID', 3, 'Interest'), income('d', 'DIVIDEND', 4, 'Dividends'),
    ], {})
    expect(data.nodes.filter((n) => n.kind === 'source').map((n) => n.label)).toEqual(['Salary', 'Dividends', 'Interest'])
  })
})

describe('buildSankeyData — grouped by a view', () => {
  it('nets a refund against its group, not as income', () => {
    const rows = [income('pay', 'PAYROLL', 1000), spend('s', 'Shopping', 120), refund('r', 'Shopping', 45), spend('t', 'Travel', 30)]
    const data = buildSankeyData(rows, {}, { groups: essentialsGroups(rows, {}) })
    expect(data.nodes.find((n) => n.id === 'cat:Discretionary')).toMatchObject({ value: 105, transactionIds: ['s', 'r', 't'] })
    expect(data.totalIncome).toBe(1000)
    expect(data.nodes.filter((n) => n.kind === 'source').map((n) => n.label)).toEqual(['Salary'])
  })

  it('draws the rows not sorted yet as such in the Essentials groups, not in Discretionary', () => {
    const rows = [income('pay', 'PAYROLL', 1000), spend('s', 'Shopping', 120), makeTx({ id: 'u', category: 'Other', subcategory: '', amount: 70 })]
    const data = buildSankeyData(rows, {}, { groups: essentialsGroups(rows, {}) })
    expect(data.nodes.find((n) => n.id === 'cat:Discretionary')?.value).toBe(120)
    expect(data.nodes.find((n) => n.id === 'cat:Uncategorized')).toMatchObject({ kind: 'unsorted', value: 70, transactionIds: ['u'] })
  })

  it('draws a row not sorted yet that has a tax answer under its tax area', () => {
    const rows = [income('pay', 'PAYROLL', 1000), makeTx({ id: 'u', category: 'Other', subcategory: '', amount: 70 }), spend('d', 'Dining', 20)]
    const data = buildSankeyData(rows, {}, { groups: taxGroups(rows, {}, [{ id: 'u', taxArea: 'schedule-c', ambiguous: false }], {}) })
    expect(data.nodes.find((n) => n.id === 'cat:Business Expenses')).toMatchObject({ kind: 'category', value: 70, transactionIds: ['u'] })
    expect(data.nodes.find((n) => n.id === 'cat:Uncategorized')).toBeUndefined()
    // A row with no answer keeps its category
    expect(data.nodes.find((n) => n.id === 'cat:Dining')?.value).toBe(20)
  })

  it("nets a refund in another tax area against its category's purchases, and lists it there", () => {
    const rows = [income('pay', 'PAYROLL', 1000), spend('s', 'Shopping', 100), refund('r', 'Shopping', 30)]
    const results = [{ id: 's', taxArea: 'schedule-c' as const, ambiguous: false }, { id: 'r', taxArea: 'non-deductible' as const, ambiguous: false }]
    const data = buildSankeyData(rows, {}, { groups: taxGroups(rows, {}, results, {}) })
    expect(data.nodes.find((n) => n.id === 'cat:Business Expenses')).toMatchObject({ value: 70, transactionIds: ['s', 'r'] })
    expect(data.nodes.find((n) => n.id === 'cat:Personal')).toBeUndefined()
    // The same totals as the spending chart
    const spending = buildSankeyData(rows, {})
    expect([data.totalIncome, data.totalExpenses]).toEqual([spending.totalIncome, spending.totalExpenses])
    expect(data.totalExpenses).toBe(flowTotals(rows, {}).wentOut)
    expect(data.nodes.find((n) => n.id === 'leftover')?.value).toBe(930)
  })
})

describe('flowTotals and the chart agree, whichever way the chart groups the rows', () => {
  // Refunds, one past its purchases; transfers both ways; rows not sorted yet both ways; a card payment
  // the app paired (a transfer) and one it couldn't (spending, the only record of that card's)
  const rows = [
    income('pay', 'ACME PAYROLL', 4000),
    income('int', 'INTEREST PAID', 3.21, 'Interest'),
    makeTx({ id: 'odd-in', description: 'QXJ DEPOSIT 7', type: 'credit', category: 'Income', subcategory: '', amount: 50 }),
    spend('groc', 'Groceries', 312.45),
    spend('dine', 'Dining', 64.1),
    spend('shop', 'Shopping', 120.3),
    refund('shop-back', 'Shopping', 45.15),
    spend('gym', 'Health', 30),
    refund('gym-back', 'Health', 40),
    makeTx({ id: 'odd', category: 'Other', subcategory: '', amount: 18.5 }),
    makeTx({ id: 'card', description: 'CARD AUTOPAY', category: 'Other', subcategory: 'Card Payment', amount: 500 }),
    makeTx({ id: 'paid', description: 'CARD AUTOPAY', category: 'Transfer', subcategory: 'Card Payment', amount: 900 }),
    makeTx({ id: 'paid-in', description: 'PAYMENT THANK YOU', type: 'credit', category: 'Transfer', subcategory: 'Card Payment', amount: 900 }),
  ]
  const answers = (area: (tx: Transaction) => TaxArea) => rows.map((tx) => ({ id: tx.id, taxArea: area(tx), ambiguous: false }))
  const sum = (nodes: SankeyNode[]) => toCents(nodes.reduce((total, n) => total + n.value, 0))

  function expectAgreement(data: SankeyData, overrides: Record<string, string>) {
    const { cameIn, wentOut } = flowTotals(rows, overrides)
    expect(data.totalIncome).toBe(cameIn)
    expect(data.totalExpenses).toBe(wentOut)
    expect(sum(data.nodes.filter((n) => n.kind === 'source'))).toBe(cameIn)
    expect(sum(data.nodes.filter((n) => n.kind === 'category' || n.kind === 'unsorted'))).toBe(wentOut)
    expect(data.nodes.find((n) => n.id === 'hub:income')?.value).toBe(cameIn)
    // Came in ≥ went out here: what went out and what's left over make up what came in
    expect(toCents(wentOut + (data.nodes.find((n) => n.id === 'leftover')?.value ?? 0))).toBe(cameIn)
  }

  const corrections: Record<string, string>[] = [{}, { dine: 'Transfer', odd: 'Groceries', 'odd-in': 'Shopping' }]
  for (const overrides of corrections) {
    const corrected = Object.keys(overrides).length > 0 ? ', with corrections' : ''

    it(`counts what came in and went out${corrected}`, () => {
      const totals = flowTotals(rows, overrides)
      if (corrected) {
        // The dinner is a transfer now, the odd debit groceries, and the odd credit a Shopping refund
        expect(totals).toEqual({ cameIn: 4003.21, wentOut: 856.1, byCategory: new Map([['Groceries', 330.95], ['Shopping', 25.15], ['Other', 500]]) })
      } else {
        // Health's refunds pass its purchases: it isn't counted, and the extra $10 isn't money in
        expect(totals).toEqual({
          cameIn: 4053.21,
          wentOut: 970.2,
          byCategory: new Map([['Groceries', 312.45], ['Dining', 64.1], ['Shopping', 75.15], ['Uncategorized', 18.5], ['Other', 500]]),
        })
      }
    })

    it(`agrees with the spending chart${corrected}`, () => {
      const data = buildSankeyData(rows, overrides)
      expectAgreement(data, overrides)
      expect(data.nodes.find((n) => n.id === 'cat:Health')).toBeUndefined()
    })

    it(`agrees with the Essentials chart${corrected}`, () => {
      expectAgreement(buildSankeyData(rows, overrides, { groups: essentialsGroups(rows, overrides) }), overrides)
    })

    it(`agrees with the tax chart${corrected}`, () => {
      // Claude put the refunds in Personal and their purchases in Business Expenses: taxGroups puts
      // each refund with its purchases. The odd debit has an answer, so it's in an area
      const business = ['shop', 'odd']
      const groups = taxGroups(rows, overrides, answers((tx) => (business.includes(tx.id) ? 'schedule-c' : 'non-deductible')), {})
      expectAgreement(buildSankeyData(rows, overrides, { groups }), overrides)
    })
  }
})
