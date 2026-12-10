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
import { loadStoreTypes, saveStoreTypes, withPick } from '../lib/storeTypes'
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
    names: { [`${name}\u0000`]: 'Sam' }, taxResults: null, taxOverrides: {},
  }
}

/** One tab of the app: its visit kept through `store`, and Delete my data. `canSave` false: the store didn't answer on load */
function tab(store: ReturnType<typeof visitStore>, visit: SavedVisit | null = null, canSave = true) {
  const reload = vi.fn()
  const cancel = vi.fn()
  const view = renderHook(({ shown }) => {
    const keeping = useSaveVisit(shown, canSave, store)
    return useDeleteData(keeping.end, cancel, reload)
  }, { initialProps: { shown: visit } })
  /** Delete my data, as its button does: true once everything is deleted and the page reloads */
  const deleteAll = async () => {
    let deleted: boolean | undefined
    await act(async () => {
      deleted = await view.result.current()
    })
    return deleted
  }
  return { ...view, reload, cancel, deleteAll }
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
    saveStoreTypes(withPick({}, ['QUILLBY PILATES'], 'fixed'))
    const hidden = renderHook(() => useHiddenCategories())
    act(() => hidden.result.current[1](new Set(['Dining'])))
    setCached(row.description, row.type, { category: 'Groceries', subcategory: 'Supermarket' })
    setTaxCached(row.description, row.amount, row.type, { taxArea: 'non-deductible', ambiguous: false })
    expect(localStorage.length).toBe(remember ? 6 : 4)
    expect(sessionStorage.length).toBe(remember ? 2 : 3)

    const here = tab(store)
    expect(await here.deleteAll()).toBe(true)

    expect(here.cancel).toHaveBeenCalled()
    expect(here.reload).toHaveBeenCalledTimes(1)
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
    // Each module finds nothing of its own
    expect((await visitStore(() => idb).load()).visit).toBeNull()
    expect(getStoredApiKey()).toBe('')
    expect(isKeyRemembered()).toBe(false)
    expect(loadCorrections()).toEqual({ rows: {}, merchants: {} })
    expect(loadBudget()).toBeNull()
    expect(loadStoreTypes()).toEqual({})
    expect(renderHook(() => useHiddenCategories()).result.current[0].size).toBe(0)
    expect(getCached(row.description, row.type)).toBeNull()
    expect(getTaxCached(row.description, row.amount, row.type)).toBeNull()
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
    expect(await a.deleteAll()).toBe(true)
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

  it.each([true, false])('deletes the visit before it clears anything or reloads, however slow the store (canSave: %s)', async (canSave) => {
    const idb = new IDBFactory()
    const store = visitStore(() => idb)
    await store.load()
    expect(await store.save(visitOf('checking.csv'))).toBe('saved')
    storeApiKey('sk-ant-test-key', true)
    // The delete waits until it's let go
    const forget = store.forget.bind(store)
    let letGo!: () => void
    vi.spyOn(store, 'forget').mockImplementation(() => new Promise<void>((go) => {
      letGo = go
    }).then(forget))

    const here = tab(store, null, canSave)
    let deleting!: Promise<boolean>
    act(() => {
      deleting = here.result.current()
    })
    await act(() => new Promise((wait) => setTimeout(wait, 50)))
    // Nothing cleared, and no reload, while the visit's delete is under way
    expect(here.reload).not.toHaveBeenCalled()
    expect(getStoredApiKey()).toBe('sk-ant-test-key')

    letGo()
    let deleted: boolean | undefined
    await act(async () => {
      deleted = await deleting
    })
    expect(deleted).toBe(true)
    expect((await visitStore(() => idb).load()).visit).toBeNull()
    expect(localStorage.length).toBe(0)
    expect(here.reload).toHaveBeenCalledTimes(1)
  })

  it("clears nothing and doesn't reload when the browser won't delete the visit, and the tab keeps saving", async () => {
    const idb = new IDBFactory()
    const store = visitStore(() => idb)
    await store.load()
    storeApiKey('sk-ant-test-key', true)
    saveBudget({
      id: 'budget-1', name: 'Jan 2026 Budget', generatedAt: '2026-02-01T00:00:00.000Z', sourceRange: { start: '2026-01-01', end: '2026-01-31' },
      income: [], expenses: [], totalIncome: 0, totalExpenses: 0,
    })
    sessionStorage.setItem('whoatemypaycheck:cat-cache', '{}')
    const here = tab(store, visitOf('a.csv'))
    // A change waiting out its delay when Delete my data is chosen
    here.rerender({ shown: visitOf('b.csv') })
    vi.spyOn(store, 'forget').mockRejectedValueOnce(new DOMException('lost', 'UnknownError'))

    expect(await here.deleteAll()).toBe(false)
    expect(here.reload).not.toHaveBeenCalled()
    expect(here.cancel).not.toHaveBeenCalled()
    expect(getStoredApiKey()).toBe('sk-ant-test-key')
    expect(loadBudget()).not.toBeNull()
    expect(sessionStorage.getItem('whoatemypaycheck:cat-cache')).toBe('{}')

    // The change is saved after all, and the next one too
    await waitFor(async () => expect((await visitStore(() => idb).load()).visit?.files[0].name).toBe('b.csv'))
    here.rerender({ shown: visitOf('c.csv') })
    await waitFor(async () => expect((await visitStore(() => idb).load()).visit?.files[0].name).toBe('c.csv'))
  })
})
