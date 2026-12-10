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

describe('taxGroups with refunds', () => {
  const row = (id: string, type: Transaction['type'], category: string, amount: number): Transaction =>
    ({ id, date: new Date(2024, 2, 5), description: 'TEST', amount, type, category, subcategory: 'Misc', sourceFile: 'a.csv' })
  const answer = (id: string, taxArea: TaxArea) => ({ id, taxArea, ambiguous: false })

  it("puts a refund in the area holding the most of its category's purchases, whatever its own answer", () => {
    const rows = [row('s1', 'debit', 'Shopping', 100), row('s2', 'debit', 'Shopping', 40), row('r', 'credit', 'Shopping', 30)]
    const results = [answer('s1', 'schedule-c'), answer('s2', 'non-deductible'), answer('r', 'non-deductible')]
    expect(taxGroups(rows, {}, results, {})).toEqual({ s1: 'Business Expenses', s2: 'Personal', r: 'Business Expenses' })
  })

  it("leaves a refund with its category when most of the category's purchases have no answer", () => {
    const rows = [row('s1', 'debit', 'Shopping', 100), row('s2', 'debit', 'Shopping', 40), row('r', 'credit', 'Shopping', 30)]
    expect(taxGroups(rows, {}, [answer('s2', 'schedule-c'), answer('r', 'schedule-c')], {})).toEqual({ s2: 'Business Expenses' })
  })

  it('keeps a refund in its own area only when its category has no purchases in the rows', () => {
    const rows = [row('d', 'debit', 'Dining', 20), row('r', 'credit', 'Shopping', 30)]
    expect(taxGroups(rows, {}, [answer('d', 'non-deductible'), answer('r', 'schedule-c')], {})).toEqual({ d: 'Personal', r: 'Business Expenses' })
  })

  it('places each refund against what the ones before it left, and follows corrections and picks', () => {
    const rows = [
      row('s1', 'debit', 'Shopping', 100), row('s2', 'debit', 'Dining', 90),
      row('r1', 'credit', 'Shopping', 80), row('r2', 'credit', 'Shopping', 80),
    ]
    // s2 is corrected to Shopping; its area is the user's pick
    const groups = taxGroups(rows, { s2: 'Shopping' }, [answer('s1', 'schedule-c'), answer('s2', 'schedule-c')], { s2: 'hsa-medical' })
    expect(groups).toEqual({ s1: 'Business Expenses', s2: 'Medical / HSA', r1: 'Business Expenses', r2: 'Medical / HSA' })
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
