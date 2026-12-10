import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useHiddenCategories } from './useHiddenCategories'

const KEY = 'whoatemypaycheck:hidden-categories'

// Node's experimental webstorage shadows jsdom's localStorage with a non-functional stub, so the
// tests install a working one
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
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useHiddenCategories', () => {
  it('starts from the categories hidden last time, and keeps a change for next time', () => {
    localStorage.setItem(KEY, JSON.stringify(['Shopping']))
    const { result } = renderHook(() => useHiddenCategories())
    expect([...result.current[0]]).toEqual(['Shopping'])

    act(() => result.current[1](new Set(['Shopping', 'Uncategorized'])))
    expect([...result.current[0]]).toEqual(['Shopping', 'Uncategorized'])
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(['Shopping', 'Uncategorized'])

    // The next visit starts from it
    expect([...renderHook(() => useHiddenCategories()).result.current[0]]).toEqual(['Shopping', 'Uncategorized'])
  })

  it("hides nothing when nothing was kept, or what was kept can't be read", () => {
    expect(renderHook(() => useHiddenCategories()).result.current[0].size).toBe(0)
    localStorage.setItem(KEY, '{not json')
    expect(renderHook(() => useHiddenCategories()).result.current[0].size).toBe(0)
    // Kept, but not a list of names: not read as one (a string would split into its letters)
    localStorage.setItem(KEY, JSON.stringify('Dining'))
    expect(renderHook(() => useHiddenCategories()).result.current[0].size).toBe(0)
    localStorage.setItem(KEY, JSON.stringify(['Dining', 3]))
    expect(renderHook(() => useHiddenCategories()).result.current[0].size).toBe(0)
  })

  it('still hides a category when this browser keeps no site data', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('SecurityError') },
      setItem: () => { throw new Error('SecurityError') },
    })
    const { result } = renderHook(() => useHiddenCategories())
    expect(result.current[0].size).toBe(0)
    act(() => result.current[1](new Set(['Dining'])))
    expect([...result.current[0]]).toEqual(['Dining'])
  })
})
