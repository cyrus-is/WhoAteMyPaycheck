import { afterEach, describe, it, expect, vi } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import type { SavedVisit } from './savedVisit'
import { keptFiles, visitStore } from './savedVisit'
import type { LoadedFile, Transaction } from './types'

function tx(id: string, description: string): Transaction {
  return {
    id, date: new Date(2024, 0, 5), description, amount: 12.5, type: 'debit', category: 'Groceries',
    subcategory: 'Supermarket', sourceFile: 'checking.csv', identity: ['01/06/2024', '87.50'], balanceCents: 8750,
  }
}

const read: LoadedFile = {
  id: 'file-1', name: 'checking.csv', rawHeaders: ['Date', 'Description', 'Amount', 'Balance'],
  transactions: [tx('tx-1', 'CORNER GROCER'), tx('tx-2', 'ZQXV KIOSK')], skippedRows: 1,
}
const unread: LoadedFile = {
  id: 'file-2', name: 'notes.csv', rawHeaders: ['Memo'], rawRows: [{ Memo: 'CALL THE BANK' }], transactions: [],
  parseError: 'no transaction rows',
}

function visitOf(files: LoadedFile[]): SavedVisit {
  return {
    files,
    categorizationMode: 'detailed',
    lastCategorizedMode: 'simple',
    names: { 'checking.csv\u0000': 'Joint ZQX' },
    taxResults: [{ id: 'tx-1', taxArea: 'non-deductible', ambiguous: false }],
    taxOverrides: { 'tx-2': 'schedule-c' },
  }
}

/** Writes a record as another version of the app might have, beside the store's own connection */
function putRecord(factory: IDBFactory, record: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = factory.open('whoatemypaycheck', 1)
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result
      const t = db.transaction('visit', 'readwrite')
      t.objectStore('visit').put(record, 'current')
      t.oncomplete = () => {
        db.close()
        resolve()
      }
      t.onabort = () => reject(t.error)
    }
  })
}

afterEach(() => {
  vi.useRealTimers()
})

describe('savedVisit', () => {
  it('keeps a visit for the next one, its dates still dates', async () => {
    const factory = new IDBFactory()
    expect(await visitStore(() => factory).load()).toEqual({ visit: null, canSave: true })

    await visitStore(() => factory).save(visitOf([read]))
    // A later page: a store of its own over the same browser's IndexedDB
    const { visit, canSave } = await visitStore(() => factory).load()
    expect(canSave).toBe(true)
    expect(visit).toEqual(visitOf([read]))
    expect(visit!.files[0].transactions[0].date).toBeInstanceOf(Date)
  })

  it("keeps only the files read into transactions, and never a file's raw rows", async () => {
    expect(keptFiles([unread, { ...read, rawRows: [{ Description: 'CORNER GROCER' }] }])).toEqual([read])

    const factory = new IDBFactory()
    await visitStore(() => factory).save(visitOf([read, unread]))
    expect((await visitStore(() => factory).load()).visit!.files).toEqual([read])
  })

  it('forgets the visit on forget, and when it has no file read', async () => {
    const factory = new IDBFactory()
    const store = visitStore(() => factory)
    await store.save(visitOf([read]))
    await store.forget()
    expect((await store.load()).visit).toBeNull()

    await store.save(visitOf([read]))
    await store.save(visitOf([unread]))
    expect((await store.load()).visit).toBeNull()
  })

  it('applies saves in the order they were made', async () => {
    const factory = new IDBFactory()
    const store = visitStore(() => factory)
    const first = store.save(visitOf([read]))
    const second = store.save({ ...visitOf([read]), names: {} })
    const third = store.forget()
    const fourth = store.save({ ...visitOf([read]), categorizationMode: 'simple' })
    await Promise.all([first, second, third, fourth])
    expect((await store.load()).visit).toEqual({ ...visitOf([read]), categorizationMode: 'simple' })
  })

  it("reads nothing from a record of another format or shape, and the next save replaces it", async () => {
    const factory = new IDBFactory()
    const store = visitStore(() => factory)
    await store.load()
    const kept = { format: 1, ...visitOf([read]) }

    for (const record of [
      { ...kept, format: 2 },
      { ...kept, files: 'checking.csv' },
      { ...kept, files: [{ ...read, transactions: [{ ...tx('tx-1', 'CORNER GROCER'), date: '2024-01-05' }] }] },
      { ...kept, categorizationMode: 'fancy' },
      { ...kept, lastCategorizedMode: undefined },
      { ...kept, names: { 'checking.csv\u0000': 7 } },
      { ...kept, taxResults: {} },
      { ...kept, taxOverrides: null },
      visitOf([read]),
      'a string',
    ]) {
      await putRecord(factory, record)
      expect(await store.load()).toEqual({ visit: null, canSave: true })
    }

    await store.save(visitOf([read]))
    expect((await store.load()).visit).toEqual(visitOf([read]))
  })

  it("says a browser that can't open IndexedDB can't keep a visit", async () => {
    const none = visitStore(() => undefined)
    expect(await none.load()).toEqual({ visit: null, canSave: false })
    await expect(none.save(visitOf([read]))).rejects.toThrow('no IndexedDB')

    const refusing = { open: () => { throw new DOMException('denied', 'SecurityError') } } as unknown as IDBFactory
    expect(await visitStore(() => refusing).load()).toEqual({ visit: null, canSave: false })
  })

  it("gives up on an IndexedDB that doesn't answer, rather than leave the page blank", async () => {
    vi.useFakeTimers()
    const silent = { open: () => ({}) } as unknown as IDBFactory
    const loading = visitStore(() => silent).load()
    await vi.advanceTimersByTimeAsync(5000)
    expect(await loading).toEqual({ visit: null, canSave: false })
  })

  it('lets a later version open in another tab, rather than hold it up', async () => {
    const factory = new IDBFactory()
    const store = visitStore(() => factory)
    await store.save(visitOf([read]))
    await new Promise<void>((resolve, reject) => {
      const req = factory.open('whoatemypaycheck', 2)
      req.onsuccess = () => {
        req.result.close()
        resolve()
      }
      req.onerror = () => reject(req.error)
      req.onblocked = () => reject(new Error('blocked'))
    })
    // This version can't read the later one's database: it says so, rather than write to it
    expect(await store.load()).toEqual({ visit: null, canSave: false })
  })
})
