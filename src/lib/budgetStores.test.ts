import { describe, it, expect } from 'vitest'
import { budgetStores, storeKeys, storeNamed, storeRows } from './budgetStores'
import type { Transaction } from './types'

let seq = 0
function tx(description: string, month: number, amount = 89, category = 'Entertainment', type: Transaction['type'] = 'debit'): Transaction {
  return { id: `tx-${++seq}`, date: new Date(2024, month, 2), description, amount, type, category, subcategory: '', sourceFile: 'a.csv' }
}

// A monthly rent, recurring; a gym under two spellings; a refund at the gym; pay, which isn't spending
const rows = [
  ...[0, 1, 2].map((m) => tx('QWZX PROPERTY MGMT', m, 1800, 'Housing')),
  tx('PEBBLEWORKS CLIMBING', 1),
  tx('PEBBLEWORKS CLIMBING TACOMA WA', 2),
  tx('PEBBLEWORKS CLIMBING RETURN', 2, 10, 'Entertainment', 'credit'),
  tx('ZQX PAYROLL', 2, 4000, 'Income', 'credit'),
]
const stores = budgetStores(rows)

describe('budgetStores', () => {
  it("puts each row with spending at its store: a recurring merchant's, or every spelling of one store's", () => {
    expect(stores.recurring.map((r) => r.merchant)).toEqual(['QWZX PROPERTY MGMT'])
    expect([...stores.storeOf].map(([row, store]) => [row.description, store])).toEqual([
      ['QWZX PROPERTY MGMT', 'QWZX PROPERTY MGMT'],
      ['QWZX PROPERTY MGMT', 'QWZX PROPERTY MGMT'],
      ['QWZX PROPERTY MGMT', 'QWZX PROPERTY MGMT'],
      ['PEBBLEWORKS CLIMBING', 'PEBBLEWORKS CLIMBING'],
      ['PEBBLEWORKS CLIMBING TACOMA WA', 'PEBBLEWORKS CLIMBING'],
      ['PEBBLEWORKS CLIMBING RETURN', 'PEBBLEWORKS CLIMBING'],
    ])
  })

  it("finds a line's store by its name, or by a spelling of it, and keeps a pick by every spelling", () => {
    expect(storeNamed(stores, 'PEBBLEWORKS CLIMBING')).toBe('PEBBLEWORKS CLIMBING')
    expect(storeNamed(stores, 'Pebbleworks Climbing Tacoma')).toBe('PEBBLEWORKS CLIMBING')
    expect(storeNamed(stores, 'MARLOS DELI')).toBeUndefined()
    expect(storeKeys(stores, 'PEBBLEWORKS CLIMBING TACOMA')).toEqual(['PEBBLEWORKS CLIMBING', 'PEBBLEWORKS CLIMBING TACOMA', 'PEBBLEWORKS CLIMBING RETURN'])
    expect(storeKeys(stores, 'QWZX PROPERTY MGMT')).toEqual(['QWZX PROPERTY MGMT'])
    // A store not among the rows, from a budget loaded from a file: by its own name
    expect(storeKeys(stores, "Marlo's Deli")).toEqual(['MARLOS DELI'])
  })

  it("lists a store's rows, its refunds included", () => {
    expect(storeRows(stores, 'PEBBLEWORKS CLIMBING').map((row) => row.amount)).toEqual([89, 89, 10])
    expect(storeRows(stores, 'MARLOS DELI')).toEqual([])
  })
})
