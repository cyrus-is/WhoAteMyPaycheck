import { describe, it, expect } from 'vitest'
import { spendingAmount, monthKey, localIso, dataRange } from './spending'
import type { Transaction } from './types'

const tx = (type: Transaction['type'], amount: number): Transaction => ({
  id: 't',
  date: new Date(2024, 0, 15),
  description: 'STORE',
  amount,
  type,
  category: 'Shopping',
  subcategory: '',
  sourceFile: 'a.csv',
})

describe('spendingAmount', () => {
  it('adds a debit to its category', () => {
    expect(spendingAmount(tx('debit', 40), 'Shopping')).toBe(40)
  })

  it('takes a refund, a credit with an expense category, away', () => {
    expect(spendingAmount(tx('credit', 15), 'Shopping')).toBe(-15)
  })

  it('adds nothing for income or a transfer', () => {
    expect(spendingAmount(tx('credit', 500), 'Income')).toBe(0)
    expect(spendingAmount(tx('credit', 500), 'Uncategorized')).toBe(0)
    expect(spendingAmount(tx('debit', 500), 'Transfer')).toBe(0)
    expect(spendingAmount(tx('credit', 500), 'Transfer')).toBe(0)
  })
})

describe('monthKey', () => {
  it('gives the local year and month', () => {
    expect(monthKey(new Date(2024, 0, 31))).toBe('2024-01')
    expect(monthKey(new Date(2024, 11, 1))).toBe('2024-12')
  })
})

describe('localIso', () => {
  it('gives the local date', () => {
    expect(localIso(new Date(2024, 1, 9, 23, 30))).toBe('2024-02-09')
  })
})

describe('dataRange', () => {
  it("moves the viewed range's start up to the data, and leaves its end", () => {
    expect(dataRange({ start: '2023-12-01', end: '2024-11-30' }, '2024-09-09', '2024-12-08')).toEqual({ start: '2024-09-09', end: '2024-11-30' })
    expect(dataRange({ start: '2024-12-01', end: '2024-12-31' }, '2024-09-09', '2024-12-08')).toEqual({ start: '2024-12-01', end: '2024-12-31' })
    expect(dataRange({ start: '', end: '' }, '2024-09-09', '2024-12-08')).toEqual({ start: '2024-09-09', end: '2024-12-08' })
  })

  it('gives null for a range holding no data', () => {
    expect(dataRange({ start: '2025-01-01', end: '2025-01-31' }, '2024-09-09', '2024-12-08')).toBeNull()
    expect(dataRange({ start: '2024-01-01', end: '2024-01-31' }, '2024-09-09', '2024-12-08')).toBeNull()
    expect(dataRange({ start: '2024-10-01', end: '2024-10-31' }, '', '')).toBeNull()
  })
})
