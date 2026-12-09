import { describe, it, expect } from 'vitest'
import { spendingAmount, monthKey } from './spending'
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
