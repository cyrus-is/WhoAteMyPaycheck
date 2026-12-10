import { describe, it, expect } from 'vitest'
import { ESSENTIALS_COLORS, essentialsGroupName, essentialsGroups, mapToEssentialsBucket } from './essentials'
import { CATEGORIES } from '../types'
import type { Transaction } from '../types'

describe('mapToEssentialsBucket', () => {
  it('maps Housing to fixed-essential', () => {
    expect(mapToEssentialsBucket('Housing')).toBe('fixed-essential')
  })

  it('maps Health to fixed-essential', () => {
    expect(mapToEssentialsBucket('Health')).toBe('fixed-essential')
  })

  it('maps Groceries to variable-essential', () => {
    expect(mapToEssentialsBucket('Groceries')).toBe('variable-essential')
  })

  it('maps Transport to variable-essential', () => {
    expect(mapToEssentialsBucket('Transport')).toBe('variable-essential')
  })

  it('maps Subscriptions to easy-cut', () => {
    expect(mapToEssentialsBucket('Subscriptions')).toBe('easy-cut')
  })

  it('maps Dining to easy-cut', () => {
    expect(mapToEssentialsBucket('Dining')).toBe('easy-cut')
  })

  it('maps Entertainment to easy-cut', () => {
    expect(mapToEssentialsBucket('Entertainment')).toBe('easy-cut')
  })

  it('maps Shopping to discretionary', () => {
    expect(mapToEssentialsBucket('Shopping')).toBe('discretionary')
  })

  it('maps Travel to discretionary', () => {
    expect(mapToEssentialsBucket('Travel')).toBe('discretionary')
  })

  it('maps Other to discretionary', () => {
    expect(mapToEssentialsBucket('Other')).toBe('discretionary')
  })

  it('maps every known Category to exactly one bucket', () => {
    const buckets = new Set(['fixed-essential', 'variable-essential', 'easy-cut', 'discretionary'])
    for (const cat of CATEGORIES) {
      expect(buckets).toContain(mapToEssentialsBucket(cat))
    }
  })

  it('falls back to discretionary for unknown categories', () => {
    expect(mapToEssentialsBucket('SomeNewCategory')).toBe('discretionary')
  })
})

describe('essentialsGroupName', () => {
  it("names a category's group as the chart shows it, not by its id", () => {
    expect(essentialsGroupName('Housing')).toBe('Fixed Essential')
    expect(essentialsGroupName('Groceries')).toBe('Variable Essential')
    expect(essentialsGroupName('Dining')).toBe('Easy Cut')
    expect(essentialsGroupName('Travel')).toBe('Discretionary')
    expect(essentialsGroupName('Not a category')).toBe('Discretionary')
  })
})

describe('essentialsGroups', () => {
  const tx = (id: string, type: Transaction['type'], category: string, subcategory = 'Misc'): Transaction =>
    ({ id, date: new Date(2024, 2, 5), description: 'TEST', amount: 10, type, category, subcategory, sourceFile: 'a.csv' })
  const rows = [
    tx('pay', 'credit', 'Income', 'Payroll'),
    tx('rent', 'debit', 'Housing'),
    tx('dine', 'debit', 'Dining'),
    tx('back', 'credit', 'Shopping'),
    tx('odd', 'debit', 'Other', ''),
    tx('move', 'debit', 'Transfer'),
  ]

  it("groups each row's spending by the category it shows as, refunds included", () => {
    expect(essentialsGroups(rows, {})).toEqual({ rent: 'Fixed Essential', dine: 'Easy Cut', back: 'Discretionary' })
  })

  it('leaves out money in, transfers, and rows not sorted yet, and follows corrections', () => {
    expect(essentialsGroups(rows, { odd: 'Groceries', rent: 'Transfer' })).toEqual({ odd: 'Variable Essential', dine: 'Easy Cut', back: 'Discretionary' })
  })

  it("colors each group by the name the chart shows", () => {
    expect(ESSENTIALS_COLORS).toEqual({ 'Fixed Essential': '#90cdf4', 'Variable Essential': '#68d391', 'Easy Cut': '#f6ad55', Discretionary: '#b794f4' })
  })
})
