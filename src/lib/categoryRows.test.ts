import { describe, it, expect } from 'vitest'
import { categoryRows } from './categoryRows'
import { buildSankeyData } from './sankey'
import { lensChart } from './lenses/lensChart'
import type { Transaction } from './types'

let next = 0
function tx(category: string, subcategory: string, amount: number, fields: Partial<Transaction> = {}): Transaction {
  next += 1
  return {
    id: `tx-${next}`, date: new Date(2026, 0, 1), description: `QWZX SHOP ${next}`, amount, type: 'debit', category, subcategory,
    sourceFile: 'card.csv', ...fields,
  }
}

const pay = tx('Income', 'Payroll', 10000, { type: 'credit', description: 'PAYROLL' })
const rows = [
  pay,
  tx('Housing', 'Rent/Mortgage', 3000),
  tx('Housing', 'Utilities', 413),
  tx('Groceries', 'Supermarket', 500),
  // Not sorted yet, more than Groceries: it's ranked by its dollars, not last as the chart draws it
  tx('Other', '', 800),
  tx('Transfer', '', 2000),
]

describe('categoryRows', () => {
  it("ranks the chart's spending by dollars, Not sorted yet among it, and leaves out Left over", () => {
    const list = categoryRows(buildSankeyData(rows, {}))
    expect(list.map((row) => [row.label, row.amount])).toEqual([['Housing', 3413], ['Not sorted yet', 800], ['Groceries', 500]])
    // A share of what went out, and a bar against the biggest
    expect(list.map((row) => Math.round(row.share * 100))).toEqual([72, 17, 11])
    expect(list.map((row) => row.bar)).toEqual([1, 800 / 3413, 500 / 3413])
    expect(list[1].unsorted).toBe(true)
    expect(list[0].color).toBe(buildSankeyData(rows, {}).nodes.find((node) => node.id === 'cat:Housing')!.color)
  })

  it('does on a tap what a click on the node does: opens a category with parts, sorts Not sorted yet, lists the rest', () => {
    const list = categoryRows(buildSankeyData(rows, {}))
    expect(list.map((row) => [row.id, row.action])).toEqual([['cat:Housing', 'open'], ['cat:Uncategorized', 'sort'], ['cat:Groceries', 'list']])
    expect(list[0].parts).toBeUndefined()
  })

  it('holds the parts of the one opened, biggest first, each listing its rows', () => {
    const [housing] = categoryRows(buildSankeyData(rows, {}, { expand: 'cat:Housing' }))
    expect(housing.parts?.map((part) => [part.label, part.amount, part.action])).toEqual([['Rent/Mortgage', 3000, 'list'], ['Utilities', 413, 'list']])
    expect(housing.parts?.[0].share).toBeCloseTo(3000 / 4713)
  })

  it('lists no Left over and no shortfall when more went out than came in', () => {
    const short = [tx('Income', 'Payroll', 100, { type: 'credit', description: 'PAYROLL' }), tx('Groceries', 'Supermarket', 500)]
    expect(categoryRows(buildSankeyData(short, {})).map((row) => row.label)).toEqual(['Groceries'])
  })

  it("lists a view's groups, and opens one into its categories", () => {
    // Housing and Health are both fixed essentials
    const essentials = [...rows, tx('Health', 'Pharmacy', 200)]
    const chart = (expand: string | null) => lensChart('essentials', essentials, {}, new Set(), { results: null, picks: {} }, expand)
    const groups = categoryRows(chart(null))
    expect(groups.reduce((sum, row) => sum + row.amount, 0)).toBe(4913)
    const fixed = groups[0]
    expect([fixed.label, fixed.amount, fixed.action]).toEqual(['Fixed Essential', 3613, 'open'])
    expect(categoryRows(chart(fixed.id))[0].parts?.map((part) => [part.label, part.amount])).toEqual([['Housing', 3413], ['Health', 200]])
  })

  it('lists the tax areas once the tax view has answers', () => {
    const results = rows.map((row) => ({ id: row.id, taxArea: row.category === 'Housing' ? 'schedule-a' as const : 'non-deductible' as const, ambiguous: false }))
    const areas = categoryRows(lensChart('tax-us', rows, {}, new Set(), { results, picks: {} }))
    expect(areas.map((row) => row.label)).toContain('Itemized Deductions')
    expect(areas.reduce((sum, row) => sum + row.amount, 0)).toBe(4713)
  })

  it('is empty with nothing spent', () => {
    expect(categoryRows(buildSankeyData([pay], {}))).toEqual([])
  })
})
