import { afterEach, describe, it, expect, vi } from 'vitest'
import type { Transaction } from './types'
import {
  NO_CORRECTIONS, correctedCategories, correctionInfo, loadCorrections, merchantHash, merchantName, rowHash, saveCorrections,
  watchCorrections,
} from './corrections'

function tx(id: string, description: string, amount: number, type: Transaction['type'] = 'debit', day = 5, category?: string): Transaction {
  return {
    id, date: new Date(2024, 0, day), description, amount, type, category: category ?? (type === 'credit' ? 'Income' : 'Other'),
    subcategory: '', sourceFile: 'a.csv',
  }
}

function memoryStorage(): Storage {
  let store: Record<string, string> = {}
  return {
    get length() {
      return Object.keys(store).length
    },
    clear: () => {
      store = {}
    },
    getItem: (key: string) => store[key] ?? null,
    key: (index: number) => Object.keys(store)[index] ?? null,
    removeItem: (key: string) => {
      delete store[key]
    },
    setItem: (key: string, value: string) => {
      store[key] = value
    },
  }
}

describe('corrections', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  afterEach(() => {
    vi.unstubAllGlobals()
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
  })

  it('keys a row the same in a later download, and a different row apart', () => {
    expect(rowHash(tx('tx-1', 'CORNER GROCER', 82.15))).toBe(rowHash(tx('tx-90', ' corner  grocer ', 82.15)))
    expect(rowHash(tx('tx-1', 'CORNER GROCER', 82.15))).not.toBe(rowHash(tx('tx-2', 'CORNER GROCER', 82.16)))
    expect(rowHash(tx('tx-1', 'CORNER GROCER', 82.15))).not.toBe(rowHash(tx('tx-2', 'CORNER GROCER', 82.15, 'debit', 6)))
  })

  it('keys a merchant as it always has, so corrections kept before are found', () => {
    expect(merchantHash(tx('tx-1', 'SQ *CORNER GROCER #0977', 12.5))).toBe('37uo4xqvcn')
  })

  it("groups a merchant by its description's full merchant text, and nothing coarser", () => {
    expect(merchantHash(tx('tx-1', 'SQ *CORNER GROCER', 82.15))).toBe(merchantHash(tx('tx-2', 'CORNER GROCER #0977', 12)))
    const apart = [
      ['CHECK 1234', 'CHECK 1235'], ['CHECK #1236', 'CHECK #1237'], ['ZELLE TO JANE SAMPLE', 'ZELLE TO JOHN EXAMPLE'],
      // Alike for the 28 characters a display name keeps, and one classifier rule for any payroll
      ['NORTHWIND WIDGET MANUFACTURING EAST', 'NORTHWIND WIDGET MANUFACTURING WEST'], ['ACME CORP PAYROLL', 'GLOBEX INC PAYROLL'],
    ]
    for (const [a, b] of apart) expect(merchantHash(tx('tx-1', a, 10)), `${a} / ${b}`).not.toBe(merchantHash(tx('tx-2', b, 10)))
    expect(merchantName(tx('tx-1', 'ZELLE TO JANE SAMPLE', 50))).toContain('JANE SAMPLE')
  })

  it("gives a row its own correction over its merchant's, and no Income to money out", () => {
    const grocer = [tx('tx-1', 'CORNER GROCER', 82.15), tx('tx-2', 'CORNER GROCER', 12), tx('tx-3', 'CORNER GROCER', 5, 'credit')]
    const corrections = { rows: { [rowHash(grocer[0])]: 'Dining' }, merchants: { [merchantHash(grocer[1])]: 'Groceries' } }
    expect(correctedCategories(grocer, corrections)).toEqual({ 'tx-1': 'Dining', 'tx-2': 'Groceries', 'tx-3': 'Groceries' })
    const income = { rows: {}, merchants: { [merchantHash(grocer[0])]: 'Income' } }
    expect(correctedCategories(grocer, income)).toEqual({ 'tx-3': 'Income' })
    expect(correctedCategories(grocer, NO_CORRECTIONS)).toEqual({})
  })

  it("leaves a row the app holds as a transfer out of its merchant's correction, but not out of its own", () => {
    const wallet = [tx('tx-1', 'VENMO PAYMENT', 25), tx('tx-2', 'VENMO PAYMENT', 100, 'credit', 6, 'Transfer')]
    const corrections = { rows: {}, merchants: { [merchantHash(wallet[0])]: 'Dining' } }
    expect(correctedCategories(wallet, corrections)).toEqual({ 'tx-1': 'Dining' })
    expect(correctedCategories(wallet, { ...corrections, rows: { [rowHash(wallet[1])]: 'Income' } })).toEqual({ 'tx-1': 'Dining', 'tx-2': 'Income' })
  })

  it("counts the rows a merchant's correction would change, and says where a row's correction comes from", () => {
    const rows = [tx('tx-1', 'CORNER GROCER', 82.15), tx('tx-2', 'CORNER GROCER', 12), tx('tx-3', 'FUEL STOP', 41.2)]
    const info = correctionInfo(rows, { rows: { [rowHash(rows[0])]: 'Dining' }, merchants: { [merchantHash(rows[1])]: 'Groceries' } })
    expect(info['tx-1']).toMatchObject({ others: 1, source: 'row', merchantCategory: 'Groceries' })
    // tx-1 keeps its own correction: Groceries for the merchant changes nothing more
    expect(info['tx-2']).toMatchObject({ others: 0, source: 'merchant' })
    expect(info['tx-3']).toEqual({ merchant: merchantName(rows[2]), others: 0 })

    // Not a transfer, not Income on money out, not a row showing the category already
    const mixed = [tx('tx-1', 'VENMO PAYMENT', 5, 'credit'), tx('tx-2', 'VENMO PAYMENT', 25), tx('tx-3', 'VENMO PAYMENT', 9, 'credit', 6, 'Transfer'),
      tx('tx-4', 'VENMO PAYMENT', 7, 'credit', 7)]
    expect(correctionInfo(mixed, { rows: { [rowHash(mixed[0])]: 'Income' }, merchants: {} })['tx-1'].others).toBe(0)
    expect(correctionInfo(mixed, { rows: { [rowHash(mixed[0])]: 'Dining' }, merchants: {} })['tx-1'].others).toBe(2)
  })

  it('counts in one pass over a merchant with thousands of rows', () => {
    const many = Array.from({ length: 6000 }, (_, i) => tx(`tx-${i}`, 'CORNER GROCER', 1 + i / 100, 'debit', 1 + (i % 28)))
    const started = performance.now()
    const info = correctionInfo(many, { rows: { [rowHash(many[0])]: 'Dining' }, merchants: {} })
    expect(info['tx-0'].others).toBe(5999)
    expect(performance.now() - started).toBeLessThan(3000)
  })

  it('keeps corrections in storage with no readable bank data, and reads back only what it wrote', () => {
    const storage = memoryStorage()
    const row = tx('tx-1', 'CORNER GROCER', 82.15)
    const corrections = { rows: { [rowHash(row)]: 'Dining' }, merchants: { [merchantHash(row)]: 'Groceries' } }
    saveCorrections(corrections, storage)
    expect(loadCorrections(storage)).toEqual(corrections)
    const stored = storage.getItem('whoatemypaycheck:corrections') ?? ''
    for (const text of ['CORNER', 'Corner', '82.15', '8215', '2024']) expect(stored).not.toContain(text)

    storage.setItem('whoatemypaycheck:corrections', JSON.stringify({ v: 1, rows: { a: 'Dining', b: 'Nonsense', c: 5 }, merchants: null }))
    expect(loadCorrections(storage)).toEqual({ rows: { a: 'Dining' }, merchants: {} })
    storage.setItem('whoatemypaycheck:corrections', JSON.stringify({ v: 2, rows: { a: 'Dining' } }))
    expect(loadCorrections(storage)).toEqual(NO_CORRECTIONS)
    storage.setItem('whoatemypaycheck:corrections', '{not json')
    expect(loadCorrections(storage)).toEqual(NO_CORRECTIONS)

    saveCorrections(NO_CORRECTIONS, storage)
    expect(storage.getItem('whoatemypaycheck:corrections')).toBeNull()
  })

  it('carries on without storage when the browser refuses it, and says so', () => {
    const refusing = { ...memoryStorage(), getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('full') } }
    expect(loadCorrections(refusing)).toEqual(NO_CORRECTIONS)
    expect(saveCorrections({ rows: { a: 'Dining' }, merchants: {} }, refusing)).toBe(false)
    expect(saveCorrections({ rows: { a: 'Dining' }, merchants: {} }, memoryStorage())).toBe(true)
    // Site data blocked: even reading localStorage throws
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => { throw new Error('SecurityError') } })
    expect(loadCorrections()).toEqual(NO_CORRECTIONS)
    expect(saveCorrections({ rows: { a: 'Dining' }, merchants: {} })).toBe(false)
  })

  it("passes on another tab's change", () => {
    const storage = memoryStorage()
    vi.stubGlobal('localStorage', storage)
    const seen: unknown[] = []
    const stop = watchCorrections((c) => seen.push(c))
    saveCorrections({ rows: { a: 'Dining' }, merchants: {} }, storage)
    window.dispatchEvent(new StorageEvent('storage', { key: 'whoatemypaycheck:corrections' }))
    window.dispatchEvent(new StorageEvent('storage', { key: 'something-else' }))
    stop()
    window.dispatchEvent(new StorageEvent('storage', { key: 'whoatemypaycheck:corrections' }))
    expect(seen).toEqual([{ rows: { a: 'Dining' }, merchants: {} }])
  })
})
