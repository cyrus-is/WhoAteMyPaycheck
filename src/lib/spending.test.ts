import { describe, it, expect } from 'vitest'
import { spendingAmount, monthKey, dayNumber, isoDayNumber, fileSpans, coveredDays } from './spending'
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

describe('day numbers', () => {
  it('number local calendar days, a day apart across a clock change', () => {
    expect(dayNumber(new Date(2024, 2, 10)) - dayNumber(new Date(2024, 2, 9))).toBe(1)
    expect(dayNumber(new Date(2024, 10, 3, 23, 30)) - dayNumber(new Date(2024, 10, 3))).toBe(0)
    expect(isoDayNumber('2024-03-10')).toBe(dayNumber(new Date(2024, 2, 10)))
  })
})

describe('fileSpans', () => {
  it("gives each file its first and last transaction's day", () => {
    const at = (sourceFile: string, d: number) => ({ ...tx('debit', 1), sourceFile, date: new Date(2024, 0, d) })
    const spans = fileSpans([at('a.csv', 9), at('b.csv', 3), at('a.csv', 2), at('a.csv', 20)])
    expect(spans.get('a.csv')).toEqual([dayNumber(new Date(2024, 0, 2)), dayNumber(new Date(2024, 0, 20))])
    expect(spans.get('b.csv')).toEqual([dayNumber(new Date(2024, 0, 3)), dayNumber(new Date(2024, 0, 3))])
  })
})

describe('coveredDays', () => {
  it('counts the days of overlapping spans once, both ends included', () => {
    expect(coveredDays([[1, 10], [5, 12], [20, 20]])).toBe(13)
    expect(coveredDays([[5, 12], [1, 3], [2, 4]])).toBe(12)
  })

  it('counts only the days inside the given range', () => {
    expect(coveredDays([[1, 10], [20, 30]], 8, 22)).toBe(6)
    expect(coveredDays([[1, 10]], 11, 20)).toBe(0)
    expect(coveredDays([])).toBe(0)
  })
})
