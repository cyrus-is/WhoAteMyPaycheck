import { describe, it, expect } from 'vitest'
import { budgetStores, storeKeys, storeNamed } from './budgetStores'
import { budgetExpenses } from './budget'
import { hash } from './corrections'
import { loadStoreTypes, pickedType, withoutPick, withPick } from './storeTypes'
import type { StoreTypes } from './storeTypes'
import type { BudgetLineType } from './budget-types'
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
    // The refund at the gym is in its category too, so its spelling is the gym's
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
})

describe('budgetStores: a store paid by phone or through a channel', () => {
  // A made-up shop, paid three ways
  const shop = [
    tx('APLPAY QWZX TOY BARN', 0, 40, 'Shopping'),
    tx('QWZX TOY BARN', 1, 25, 'Shopping'),
    tx('POS DEBIT QWZX TOY BARN', 3, 35, 'Shopping'),
  ]
  const shopStores = budgetStores(shop)

  it('is one store, with or without the payment words, and one budget line once it is picked a type', () => {
    expect([...shopStores.storeOf.values()]).toEqual(['QWZX TOY BARN', 'QWZX TOY BARN', 'QWZX TOY BARN'])
    // After its own key, the ones its rows' names had before the words came off: POS DEBIT came off then too
    expect(shopStores.keysOf.get('QWZX TOY BARN')).toEqual(['QWZX TOY BARN', 'APLPAY QWZX TOY BARN'])
    expect(storeNamed(shopStores, 'Aplpay Qwzx Toy Barn')).toBe('QWZX TOY BARN')
    const picks = withPick({}, storeKeys(shopStores, 'QWZX TOY BARN'), 'variable-predictable')
    const lines = budgetExpenses(shopStores, 4, picks).filter((line) => line.merchant !== undefined)
    expect(lines).toEqual([expect.objectContaining({ merchant: 'QWZX TOY BARN', type: 'variable-predictable', category: 'Shopping' })])
  })

  it('still finds a type picked for a spelling with the payment words, as it was kept before', () => {
    // As #93's build kept a pick for "APLPAY QWZX TOY BARN", then a store of its own
    const storage = new Map<string, string>()
    storage.set('whoatemypaycheck:store-types', JSON.stringify({ v: 1, stores: { [hash('APLPAY QWZX TOY BARN')]: { type: 'fixed', seq: 4 } } }))
    const kept = loadStoreTypes({ getItem: (key: string) => storage.get(key) ?? null } as Storage)
    const keys = shopStores.keysOf.get('QWZX TOY BARN')!
    expect(pickedType(kept, keys)).toBe('fixed')
    expect(budgetExpenses(shopStores, 4, kept).filter((line) => line.merchant !== undefined)).toEqual([
      expect.objectContaining({ merchant: 'QWZX TOY BARN', type: 'fixed' }),
    ])
    // A pick made now goes over it; dropping the pick drops the one from before too
    const repicked = withPick(kept, keys, 'one-time')
    expect(pickedType(repicked, keys)).toBe('one-time')
    expect(withoutPick(repicked, keys)).toEqual({})
  })
})


describe('budgetStores: a store the bank writes with and without a colon after its channel words', () => {
  // A made-up school. Before, "ACH Debit:" lost only "ACH": its budget line was "DEBIT: QWZX ACADEMY
  // ES12345 …", apart from the plain spelling's "QWZX ACADEMY ES12345 - DONAT…"
  const school = [
    tx('ACH Debit: QWZX ACADEMY ES12345 - DONATION', 0, 250, 'Other'),
    tx('ACH Debit QWZX ACADEMY ES12345 - DONATION', 2, 100, 'Other'),
  ]
  const schoolStores = budgetStores(school)
  const lines = (picks: StoreTypes) => budgetExpenses(schoolStores, 3, picks).filter((line) => line.merchant !== undefined)
  /** A pick as the app kept it, under its key's hash */
  const kept = (key: string, type: BudgetLineType) => {
    const storage = new Map([['whoatemypaycheck:store-types', JSON.stringify({ v: 1, stores: { [key]: { type, seq: 3 } } })]])
    return loadStoreTypes({ getItem: (name: string) => storage.get(name) ?? null } as Storage)
  }

  it('is one store, and one budget line once it is picked a type', () => {
    expect([...schoolStores.storeOf.values()]).toEqual(['QWZX ACADEMY ES12345 - DONAT…', 'QWZX ACADEMY ES12345 - DONAT…'])
    const picks = withPick({}, storeKeys(schoolStores, 'QWZX ACADEMY ES12345 - DONAT…'), 'variable-predictable')
    expect(lines(picks)).toEqual([expect.objectContaining({ merchant: 'QWZX ACADEMY ES12345 - DONAT…', category: 'Other' })])
    // Its keys: the store's, then its rows' names from before: with every word on, and with only "ACH" off
    expect(schoolStores.keysOf.get('QWZX ACADEMY ES12345 - DONAT…')).toEqual([
      'QWZX ACADEMY ES12345 DONAT', 'ACH DEBIT QWZX ACADEMY ES12', 'DEBIT QWZX ACADEMY ES12345', 'ACH DEBIT QWZX ACADEMY ES123',
    ])
    // A budget kept before names its line by either spelling
    expect(storeNamed(schoolStores, 'DEBIT: QWZX ACADEMY ES12345 …')).toBe('QWZX ACADEMY ES12345 - DONAT…')
    expect(storeNamed(schoolStores, 'QWZX ACADEMY ES12345 - DONAT…')).toBe('QWZX ACADEMY ES12345 - DONAT…')
  })

  it('still finds a type picked for either spelling', () => {
    // kd062n99t3: "DEBIT QWZX ACADEMY ES12345", the spelling with the colon; dac5cqcmpw: the plain one's
    expect(hash('DEBIT QWZX ACADEMY ES12345')).toBe('kd062n99t3')
    expect(hash('QWZX ACADEMY ES12345 DONAT')).toBe('dac5cqcmpw')
    expect(lines(kept('kd062n99t3', 'fixed'))).toEqual([expect.objectContaining({ merchant: 'QWZX ACADEMY ES12345 - DONAT…', type: 'fixed' })])
    expect(lines(kept('dac5cqcmpw', 'one-time'))).toEqual([expect.objectContaining({ merchant: 'QWZX ACADEMY ES12345 - DONAT…', type: 'one-time' })])
    // A pick made now goes over the one from before, and dropping it drops both
    const keys = storeKeys(schoolStores, 'QWZX ACADEMY ES12345 - DONAT…')
    const repicked = withPick(kept('kd062n99t3', 'fixed'), keys, 'variable-discretionary')
    expect(lines(repicked)).toEqual([expect.objectContaining({ type: 'variable-discretionary' })])
    expect(withoutPick(repicked, keys)).toEqual({})
  })
})
