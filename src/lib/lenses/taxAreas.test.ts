import { describe, it, expect } from 'vitest'
import { deductibleTotals, TAX_COLORS, taxAreaName, taxGroups } from './taxAreas'
import { TAX_AREAS } from './types'
import type { TaxArea } from './types'
import { CATEGORIES } from '../types'
import type { Transaction } from '../types'
import type { SankeyNode } from '../sankey'

describe('taxAreaName', () => {
  it('names a tax area as the chart shows it, not by its id', () => {
    expect(taxAreaName('schedule-a')).toBe('Itemized Deductions')
    expect(taxAreaName('schedule-c')).toBe('Business Expenses')
    expect(taxAreaName('schedule-se')).toBe('Self-Employment Income')
    expect(taxAreaName('form-2441')).toBe('Dependent Care')
    expect(taxAreaName('hsa-medical')).toBe('Medical / HSA')
    expect(taxAreaName('non-deductible')).toBe('Personal')
  })

  it("keeps the id of an area it doesn't know, so its rows still get a node of their own", () => {
    expect(taxAreaName('schedule-x' as TaxArea)).toBe('schedule-x')
  })

  it("gives each area a name of its own, apart from the spending categories', so no two share a node", () => {
    const names = TAX_AREAS.map((a) => taxAreaName(a.id))
    expect(new Set(names).size).toBe(TAX_AREAS.length)
    // A row with no tax answer keeps its spending category in the chart
    for (const name of names) expect(CATEGORIES).not.toContain(name)
  })
})

describe('taxGroups', () => {
  const tx = (id: string, category: string): Transaction =>
    ({ id, date: new Date(2024, 2, 5), description: 'TEST', amount: 10, type: 'debit', category, subcategory: 'Misc', sourceFile: 'a.csv' })
  const rows = [tx('a', 'Dining'), tx('b', 'Shopping'), tx('c', 'Health'), tx('t', 'Transfer')]
  const results = [
    { id: 'a', taxArea: 'schedule-c' as const, ambiguous: false },
    { id: 'b', taxArea: 'non-deductible' as const, ambiguous: true },
    { id: 't', taxArea: 'non-deductible' as const, ambiguous: false },
  ]

  it("names each row's area as the chart shows it, the user's pick over Claude's answer", () => {
    expect(taxGroups(rows, {}, results, { b: 'schedule-a' })).toEqual({ a: 'Business Expenses', b: 'Itemized Deductions' })
  })

  it('leaves out rows with no answer, which keep their category, and transfers, corrected ones too', () => {
    expect(taxGroups(rows, { a: 'Transfer' }, results, {})).toEqual({ b: 'Personal' })
  })
})

describe('deductibleTotals', () => {
  const node = (id: string, value: number): SankeyNode => ({ id, label: id, value, color: '#000' })

  it('sums the deductible areas, and the spending with no tax benefit, by their nodes', () => {
    const nodes = [
      node('spending', 900), node('income:Salary', 900),
      node('cat:Business Expenses', 150.1), node('cat:Itemized Deductions', 15.2), node('cat:Dependent Care', 40),
      node('cat:Personal', 200), node('cat:Self-Employment Income', 7), node('cat:Dining', 30), node('leftover', 457.7),
    ]
    expect(deductibleTotals(nodes)).toEqual({ totalDeductible: 205.3, totalNonDeductible: 200 })
  })
})

describe('TAX_COLORS', () => {
  it("colors each area by the name the chart shows", () => {
    expect(TAX_COLORS['Business Expenses']).toBe(TAX_AREAS.find((a) => a.id === 'schedule-c')!.color)
    expect(Object.keys(TAX_COLORS)).toHaveLength(TAX_AREAS.length)
  })
})
