import { describe, it, expect } from 'vitest'
import type { Transaction } from './types'
import {
  NO_CORRECTIONS, correctedCategories, correctionInfo, loadCorrections, merchantHash, merchantName, rowHash, saveCorrections,
} from './corrections'

function tx(id: string, description: string, amount: number, type: Transaction['type'] = 'debit', day = 5): Transaction {
  return {
    id, date: new Date(2024, 0, day), description, amount, type, category: type === 'credit' ? 'Income' : 'Other',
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
  it('keys a row the same in a later download, and a different row apart', () => {
    expect(rowHash(tx('tx-1', 'CORNER GROCER', 82.15))).toBe(rowHash(tx('tx-90', ' corner  grocer ', 82.15)))
    expect(rowHash(tx('tx-1', 'CORNER GROCER', 82.15))).not.toBe(rowHash(tx('tx-2', 'CORNER GROCER', 82.16)))
    expect(rowHash(tx('tx-1', 'CORNER GROCER', 82.15))).not.toBe(rowHash(tx('tx-2', 'CORNER GROCER', 82.15, 'debit', 6)))
  })

  it('groups a merchant by the name the app shows, keeping payments to different people apart', () => {
    expect(merchantHash(tx('tx-1', 'SQ *CORNER GROCER', 82.15))).toBe(merchantHash(tx('tx-2', 'CORNER GROCER #0977', 12)))
    expect(merchantHash(tx('tx-1', 'AMAZON.COM*AB12CD', 20))).toBe(merchantHash(tx('tx-2', 'AMZN Mktp US*XY34Z', 31)))
    expect(merchantHash(tx('tx-1', 'CHECK 1234', 200))).not.toBe(merchantHash(tx('tx-2', 'CHECK 1235', 200)))
    expect(merchantHash(tx('tx-1', 'ZELLE TO JANE SAMPLE', 50))).not.toBe(merchantHash(tx('tx-2', 'ZELLE TO JOHN EXAMPLE', 50)))
    expect(merchantName(tx('tx-1', 'ZELLE TO JANE SAMPLE', 50))).toMatch(/Jane Sample/)
  })

  it("gives a row its own correction over its merchant's, and no Income to money out", () => {
    const grocer = [tx('tx-1', 'CORNER GROCER', 82.15), tx('tx-2', 'CORNER GROCER', 12), tx('tx-3', 'CORNER GROCER', 5, 'credit')]
    const corrections = { rows: { [rowHash(grocer[0])]: 'Dining' }, merchants: { [merchantHash(grocer[1])]: 'Groceries' } }
    expect(correctedCategories(grocer, corrections)).toEqual({ 'tx-1': 'Dining', 'tx-2': 'Groceries', 'tx-3': 'Groceries' })
    const income = { rows: {}, merchants: { [merchantHash(grocer[0])]: 'Income' } }
    expect(correctedCategories(grocer, income)).toEqual({ 'tx-3': 'Income' })
    expect(correctedCategories(grocer, NO_CORRECTIONS)).toEqual({})
  })

  it("says how many others share a row's merchant, and where its correction comes from", () => {
    const rows = [tx('tx-1', 'CORNER GROCER', 82.15), tx('tx-2', 'CORNER GROCER', 12), tx('tx-3', 'FUEL STOP', 41.2)]
    const info = correctionInfo(rows, { rows: { [rowHash(rows[0])]: 'Dining' }, merchants: { [merchantHash(rows[1])]: 'Groceries' } })
    expect(info['tx-1']).toMatchObject({ others: 1, source: 'row', merchantCategory: 'Groceries' })
    expect(info['tx-2']).toMatchObject({ others: 1, source: 'merchant' })
    expect(info['tx-3']).toEqual({ merchant: merchantName(rows[2]), others: 0 })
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

  it('carries on without storage when the browser refuses it', () => {
    const refusing = { ...memoryStorage(), getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('full') } }
    expect(loadCorrections(refusing)).toEqual(NO_CORRECTIONS)
    expect(() => saveCorrections({ rows: { a: 'Dining' }, merchants: {} }, refusing)).not.toThrow()
  })
})
