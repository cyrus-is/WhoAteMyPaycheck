import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { loadStoreTypes, pickedType, saveStoreTypes, withPick } from './storeTypes'
import { clearStorage } from './deleteData'

// Node's experimental webstorage shadows jsdom's localStorage with a non-functional stub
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

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('sessionStorage', memoryStorage())
})
afterEach(() => {
  vi.unstubAllGlobals()
})

const SPELLINGS = ['QUILLBY PILATES', 'QUILLBY PILATES SPOKANE']

describe('picked store types', () => {
  it('finds a type picked for a store by any one of its spellings', () => {
    const picks = withPick({}, SPELLINGS, 'fixed')
    expect(pickedType(picks, ['QUILLBY PILATES SPOKANE'])).toBe('fixed')
    expect(pickedType(picks, ['QUILLBY PILATES BOISE', 'QUILLBY PILATES'])).toBe('fixed')
    expect(pickedType(picks, ['MARLOS DELI'])).toBeUndefined()
  })

  it('takes a later pick for the store over an earlier one', () => {
    const picks = withPick(withPick({}, SPELLINGS, 'fixed'), SPELLINGS, 'one-time')
    expect(pickedType(picks, SPELLINGS)).toBe('one-time')
  })

  it('keeps them in this browser with no store name readable', () => {
    expect(saveStoreTypes(withPick({}, SPELLINGS, 'variable-predictable'))).toBe(true)
    const kept = localStorage.getItem('whoatemypaycheck:store-types')!
    expect(kept).not.toMatch(/QUILLBY|PILATES|SPOKANE/i)
    expect(Object.keys(JSON.parse(kept).stores)).toHaveLength(2)
    expect(pickedType(loadStoreTypes(), ['QUILLBY PILATES SPOKANE'])).toBe('variable-predictable')
  })

  it('loads none from storage holding something else, and drops what is not a type', () => {
    expect(loadStoreTypes()).toEqual({})
    localStorage.setItem('whoatemypaycheck:store-types', '{not json')
    expect(loadStoreTypes()).toEqual({})
    localStorage.setItem('whoatemypaycheck:store-types', JSON.stringify({ v: 2, stores: { a: 'fixed' } }))
    expect(loadStoreTypes()).toEqual({})
    localStorage.setItem('whoatemypaycheck:store-types', JSON.stringify({ v: 1, stores: { a: 'fixed', b: 'monthly', c: 3 } }))
    expect(loadStoreTypes()).toEqual({ a: 'fixed' })
  })

  it('says nothing was kept when the browser refuses', () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    expect(saveStoreTypes(withPick({}, SPELLINGS, 'fixed'))).toBe(false)
  })

  it('are gone after Delete my data', () => {
    saveStoreTypes(withPick({}, SPELLINGS, 'fixed'))
    clearStorage()
    expect(loadStoreTypes()).toEqual({})
  })
})
