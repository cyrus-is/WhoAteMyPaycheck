import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { useDeleteData } from './useDeleteData'
import { useSaveVisit } from './useSaveVisit'
import { useHiddenCategories } from './useHiddenCategories'
import type { SavedVisit } from '../lib/savedVisit'
import { visitStore } from '../lib/savedVisit'
import type { Transaction } from '../lib/types'
import { getStoredApiKey, isKeyRemembered, storeApiKey } from '../lib/apiKey'
import { loadCorrections, merchantHash, rowHash, saveCorrections } from '../lib/corrections'
import { loadBudget, saveBudget } from '../lib/budgetStorage'
import { getCached, setCached } from '../lib/categorizationCache'
import { getTaxCached, setTaxCached } from '../lib/lenses/taxCache'

// Node's own webstorage shadows jsdom's with a stub that keeps nothing: a working one per test, as
// ApiKeyEntry.test.tsx does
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

const row: Transaction = {
  id: 'tx-1', date: new Date(2026, 0, 5), description: 'CORNER GROCER #12', amount: 42.1, type: 'debit',
  category: 'Groceries', subcategory: 'Supermarket', sourceFile: 'checking.csv',
}

function visitOf(name: string): SavedVisit {
  return {
    files: [{ id: `f-${name}`, name, rawHeaders: ['Date', 'Description', 'Amount'], transactions: [{ ...row, sourceFile: name }] }],
    categorizationMode: 'simple', lastCategorizedMode: null, names: { [`${name}\u0000`]: 'Sam' }, taxResults: null, taxOverrides: {},
  }
}

/** One tab of the app: its visit kept through `store`, and Delete my data */
function tab(store: ReturnType<typeof visitStore>, visit: SavedVisit | null = null) {
  const reload = vi.fn()
  const cancel = vi.fn()
  const failed = vi.fn()
  const view = renderHook(({ shown }) => {
    const keeping = useSaveVisit(shown, true, store)
    return useDeleteData(keeping.end, cancel, failed, reload)
  }, { initialProps: { shown: visit } })
  return { ...view, reload, cancel, failed }
}

const anotherTabDeleted = () => act(() => {
  window.dispatchEvent(new StorageEvent('storage', { key: null }))
})

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('sessionStorage', memoryStorage())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useDeleteData', () => {
  it.each([true, false])('deletes every key the app keeps, the visit and the API key (remembered: %s) included, then reloads', async (remember) => {
    const idb = new IDBFactory()
    const store = visitStore(() => idb)
    await store.load()
    // Each kept by its own module
    expect(await store.save(visitOf('checking.csv'))).toBe('saved')
    storeApiKey('sk-ant-test-key', remember)
    saveCorrections({ rows: { [rowHash(row)]: 'Shopping' }, merchants: { [merchantHash(row)]: 'Shopping' } })
    saveBudget({
      id: 'budget-1', name: 'Jan 2026 Budget', generatedAt: '2026-02-01T00:00:00.000Z', sourceRange: { start: '2026-01-01', end: '2026-01-31' },
      income: [], expenses: [{ category: 'Groceries', type: 'variable-discretionary', amount: 400, notes: '' }], totalIncome: 0, totalExpenses: 400,
    })
    const hidden = renderHook(() => useHiddenCategories())
    act(() => hidden.result.current[1](new Set(['Dining'])))
    setCached(row.description, row.type, 'simple', { category: 'Groceries', subcategory: 'Supermarket' })
    setTaxCached(row.description, row.amount, { taxArea: 'non-deductible', ambiguous: false })
    expect(localStorage.length).toBe(remember ? 5 : 3)
    expect(sessionStorage.length).toBe(remember ? 2 : 3)

    const here = tab(store)
    await act(() => here.result.current())

    expect(here.cancel).toHaveBeenCalled()
    expect(here.reload).toHaveBeenCalledTimes(1)
    expect(here.failed).not.toHaveBeenCalled()
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
    // Each module finds nothing of its own
    expect((await visitStore(() => idb).load()).visit).toBeNull()
    expect(getStoredApiKey()).toBe('')
    expect(isKeyRemembered()).toBe(false)
    expect(loadCorrections()).toEqual({ rows: {}, merchants: {} })
    expect(loadBudget()).toBeNull()
    expect(renderHook(() => useHiddenCategories()).result.current[0].size).toBe(0)
    expect(getCached(row.description, row.type, 'simple')).toBeNull()
    expect(getTaxCached(row.description, row.amount)).toBeNull()
  })

  it("doesn't let another open tab bring anything back: it ends its saves, clears its tab's storage and reloads", async () => {
    const idb = new IDBFactory()
    const storeA = visitStore(() => idb)
    const storeB = visitStore(() => idb)
    // Both opened on nothing kept. B's own files were never saved: A's were saved over nothing first
    await storeA.load()
    await storeB.load()
    expect(await storeA.save(visitOf('a.csv'))).toBe('saved')
    expect(await storeB.save(visitOf('b.csv'))).toBe('overtaken')
    const b = tab(storeB, visitOf('b.csv'))

    // Tab A deletes, and reloads
    const a = tab(storeA)
    await act(() => a.result.current())
    a.unmount()
    expect((await visitStore(() => idb).load()).visit).toBeNull()
    // What B's own tab keeps
    storeApiKey('sk-ant-tab-b', false)

    // B saves just before it hears: with nothing kept, its save goes through
    const racing = storeB.save(visitOf('b.csv'))
    anotherTabDeleted()
    expect(await racing).toBe('saved')
    await waitFor(() => expect(b.reload).toHaveBeenCalledTimes(1))
    expect(b.cancel).toHaveBeenCalled()
    // Its forgetting follows that save, and deletes it
    expect((await visitStore(() => idb).load()).visit).toBeNull()
    expect(sessionStorage.length).toBe(0)

    // Nothing more from B: not a change, nor leaving the page
    const save = vi.spyOn(storeB, 'save')
    b.rerender({ shown: { ...visitOf('b.csv'), names: { 'b.csv\u0000': 'Robin' } } })
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)))
    act(() => {
      window.dispatchEvent(new Event('pagehide'))
    })
    expect(save).not.toHaveBeenCalled()
    expect((await visitStore(() => idb).load()).visit).toBeNull()
  })

  it("says so, and doesn't reload, when the browser won't delete the visit", async () => {
    const store = visitStore(() => new IDBFactory())
    await store.load()
    vi.spyOn(store, 'forget').mockRejectedValueOnce(new DOMException('lost', 'UnknownError'))
    const here = tab(store)
    await act(() => here.result.current())
    expect(here.failed).toHaveBeenCalledWith(expect.stringMatching(/^This browser couldn't delete your saved files/))
    expect(here.reload).not.toHaveBeenCalled()
  })
})
