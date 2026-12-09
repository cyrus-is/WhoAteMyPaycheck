import { describe, it, expect } from 'vitest'
import { detectAnomalies, monthsInRange } from './anomaly'
import type { Transaction } from './types'

let seq = 0
function tx(fields: Partial<Transaction> & { date: Date }): Transaction {
  return {
    id: `a-${++seq}`,
    description: `STORE ${seq}`,
    amount: 100,
    type: 'debit',
    category: 'Shopping',
    subcategory: 'General',
    sourceFile: 'a.csv',
    ...fields,
  }
}

const month = (m: number, day = 15) => new Date(2024, m - 1, day)

describe('monthsInRange', () => {
  it('counts both ends of the range, and no extra day', () => {
    expect(monthsInRange('2024-01-01', '2024-01-31')).toBeCloseTo(31 / 30.44, 10)
    expect(monthsInRange('2024-01-15', '2024-01-15')).toBeCloseTo(1 / 30.44, 10)
  })
})

describe('detectAnomalies', () => {
  it('takes a refund away from spending, not adds it', () => {
    const history = [tx({ date: month(1) }), tx({ date: month(2) })]
    const current = [tx({ date: month(3) }), tx({ date: month(3, 20), type: 'credit', amount: 100 })]
    const all = [...history, ...current]
    const result = detectAnomalies(all, current, { start: '2024-03-01', end: '2024-03-31' }, {})
    const shopping = result.find((r) => r.category === 'Shopping')
    // Net spending in March is 0: a drop, not a rise to 200
    expect(shopping?.direction).toBe('below')
    expect(shopping?.currentPerMonth).toBe(0)
  })

  it('averages a category over every month of history, quiet months as zero', () => {
    const groceries = [1, 2, 3, 4].map((m) => tx({ date: month(m), category: 'Groceries' }))
    const travel = [1, 2].map((m) => tx({ date: month(m), category: 'Travel', amount: 400 }))
    const all = [...groceries, ...travel]
    const april = groceries.filter((t) => t.date.getMonth() === 3)
    const result = detectAnomalies(all, april, { start: '2024-04-01', end: '2024-04-30' }, {})
    // 800 over four months, not 400 over the two months that had any
    expect(result.find((r) => r.category === 'Travel')?.historicalAvg).toBe(200)
  })

  it('counts a still-unclassified debit apart from Other, and an override where the user put it', () => {
    const other = [1, 2].map((m) => tx({ date: month(m), category: 'Other', subcategory: 'Fees' }))
    const unclassified = tx({ date: month(3), category: 'Other', subcategory: '', amount: 900 })
    const moved = tx({ date: month(3), category: 'Other', subcategory: 'Fees', amount: 500 })
    const all = [...other, unclassified, moved]
    const result = detectAnomalies(all, [unclassified, moved], { start: '2024-03-01', end: '2024-03-31' }, { [moved.id]: 'Travel' })
    // Other's March is 0, not the unclassified 900 or the 500 moved to Travel
    expect(result.find((r) => r.category === 'Other')?.direction).toBe('below')
  })
})
