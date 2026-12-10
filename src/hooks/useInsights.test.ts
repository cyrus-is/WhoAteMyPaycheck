import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useInsights } from './useInsights'
import type { Transaction } from '../lib/types'
import type { LensId } from '../lib/lenses/types'

let seq = 0
function tx(date: Date, description: string, amount: number, category: string): Transaction {
  return { id: `tx-${++seq}`, date, description, amount, type: 'debit', category, subcategory: 'Misc', sourceFile: 'a.csv' }
}

const stream = [1, 2, 3, 4].map((m) => tx(new Date(2024, m - 1, 15), 'ZQXFLIX STREAMING', 15.99, 'Subscriptions'))
const history = [
  ...stream,
  tx(new Date(2024, 0, 20), 'QWZX GADGET HUT', 100, 'Shopping'),
  tx(new Date(2024, 1, 20), 'QWZX GADGET HUT', 100, 'Shopping'),
  tx(new Date(2024, 2, 20), 'QWZX GADGET HUT', 100, 'Shopping'),
  tx(new Date(2024, 3, 10), 'QWZX GADGET HUT', 400, 'Shopping'),
]
const april = history.filter((t) => t.date.getMonth() === 3)
const range = { start: '2024-04-01', end: '2024-04-30' }

function renderInsights(categorized: boolean, lens: LensId, overrides: Record<string, string> = {}) {
  return renderHook(() => useInsights({ history, rows: april, range, overrides, categorized, lens })).result.current
}

describe('useInsights', () => {
  it("flags spending in view that stands out from its history, and lists what recurs over all of it", () => {
    const { anomalies, recurring } = renderInsights(true, 'spending')
    expect(anomalies.map((a) => [a.category, a.direction])).toEqual([['Shopping', 'above']])
    expect(recurring.map((r) => [r.category, r.cadence, r.transactionCount])).toEqual([['Subscriptions', 'monthly', 4]])
  })

  it('lists recurring payments under the categories the user gave them', () => {
    const overrides = Object.fromEntries(stream.map((t) => [t.id, 'Entertainment']))
    expect(renderInsights(true, 'spending', overrides).recurring.map((r) => r.category)).toEqual(['Entertainment'])
  })

  it('flags nothing outside the spending view, where the recurring payments still show', () => {
    const { anomalies, recurring } = renderInsights(true, 'essentials')
    expect(anomalies).toEqual([])
    expect(recurring).toHaveLength(1)
  })

  it('has nothing to say before any row is categorized', () => {
    expect(renderInsights(false, 'spending')).toEqual({ anomalies: [], recurring: [] })
  })
})
