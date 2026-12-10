import { afterEach, describe, it, expect, vi } from 'vitest'
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb'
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
    names: { 'checking.csv\u0000': 'Joint ZQX' },
    taxResults: [{ id: 'tx-1', taxArea: 'non-deductible', ambiguous: false }],
    taxOverrides: { 'tx-2': 'schedule-c' },
  }
}

/** Runs one request beside the store's own connection, as another version of the app might */
function direct<T>(factory: IDBFactory, make: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = factory.open('whoatemypaycheck', 1)
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result
      const t = db.transaction('visit', 'readwrite')
      const made = make(t.objectStore('visit'))
      t.oncomplete = () => {
        db.close()
        resolve(made.result)
      }
      t.onabort = () => reject(t.error)
    }
  })
}
const putRecord = (factory: IDBFactory, record: unknown) => direct(factory, (s) => s.put(record, 'current'))
const getRecord = (factory: IDBFactory) => direct<unknown>(factory, (s) => s.get('current'))

// Typed by fake-indexeddb as taking the IDBDatabase class, though it takes a connection
const forceClose = forceCloseDatabase as unknown as (db: IDBDatabase) => void

/** The browser's IndexedDB, with each connection the store opens kept for the test to close */
function watched(factory: IDBFactory): { factory: IDBFactory; opened: IDBDatabase[] } {
  const opened: IDBDatabase[] = []
  const open = (name: string, version?: number) => {
    const req = factory.open(name, version)
    req.addEventListener('success', () => opened.push(req.result))
    return req
  }
  return { factory: { open } as unknown as IDBFactory, opened }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('savedVisit', () => {
  it('keeps a visit for the next one, its dates still dates', async () => {
    const factory = new IDBFactory()
    expect(await visitStore(() => factory).load()).toEqual({ visit: null, canSave: true })

    expect(await visitStore(() => factory).save(visitOf([read]))).toBe('saved')
    // A later page: a store of its own over the same browser's IndexedDB
    const { visit, canSave } = await visitStore(() => factory).load()
    expect(canSave).toBe(true)
    expect(visit).toEqual(visitOf([read]))
    expect(visit!.files[0].transactions[0].date).toBeInstanceOf(Date)
  })

  it('keeps each date as its calendar day, so a later visit in another time zone shows the same day', async () => {
    const factory = new IDBFactory()
    const store = visitStore(() => factory)
    await store.save(visitOf([read]))
    const record = (await getRecord(factory)) as { files: { transactions: { date: unknown }[] }[] }
    expect(record.files[0].transactions.map((t) => t.date)).toEqual(['2024-01-05', '2024-01-05'])

    // Kept as the local day at any hour: either end of it is another day in UTC, west or east of it
    const late = { ...tx('tx-3', 'CORNER GROCER'), date: new Date(2024, 0, 5, 23, 30) }
    const early = { ...tx('tx-4', 'CORNER GROCER'), date: new Date(2024, 0, 5, 0, 30) }
    expect(await store.save(visitOf([{ ...read, transactions: [late, early] }]))).toBe('saved')
    const days = ((await getRecord(factory)) as typeof record).files[0].transactions.map((t) => t.date)
    expect(days).toEqual(['2024-01-05', '2024-01-05'])

    // A day kept as such reads as that day at local midnight, wherever the browser is
    await putRecord(factory, { ...record, files: [{ ...record.files[0], transactions: [{ ...record.files[0].transactions[0], date: '2024-02-29' }] }] })
    const date = (await visitStore(() => factory).load()).visit!.files[0].transactions[0].date
    expect([date.getFullYear(), date.getMonth(), date.getDate(), date.getHours()]).toEqual([2024, 1, 29, 0])
  })

  it("never writes over a visit another tab saved or forgot since this one last read or saved", async () => {
    const factory = new IDBFactory()
    const tabA = visitStore(() => factory)
    const tabB = visitStore(() => factory)
    await tabA.load()
    await tabB.load()

    // B saves its files; A, opened before, would replace or delete them
    expect(await tabB.save(visitOf([read]))).toBe('saved')
    expect(await tabA.save(visitOf([unread]))).toBe('overtaken')
    expect(await tabA.save({ ...visitOf([read]), names: {} })).toBe('overtaken')
    expect((await tabB.load()).visit).toEqual(visitOf([read]))

    // A forgets the visit: B's next change doesn't bring it back
    await tabA.forget()
    expect(await tabB.save({ ...visitOf([read]), taxOverrides: {} })).toBe('overtaken')
    expect(await getRecord(factory)).toBeUndefined()

    // A, having forgotten it, saves anew; B, having read it, saves over it
    expect(await tabA.save(visitOf([read]))).toBe('saved')
    await tabB.load()
    expect(await tabB.save({ ...visitOf([read]), names: {} })).toBe('saved')
    expect(await tabA.save(visitOf([read]))).toBe('overtaken')
  })

  it('leaves the visit kept as it was when a save fails, and the next save goes through', async () => {
    const factory = new IDBFactory()
    const store = visitStore(() => factory)
    await store.save(visitOf([read]))
    // A value IndexedDB can't keep: the write is refused, as one over the browser's quota is
    const refused = { ...visitOf([read]), names: { 'checking.csv\u0000': (() => 'Joint ZQX') as unknown as string } }
    await expect(store.save(refused)).rejects.toThrow()
    expect((await visitStore(() => factory).load()).visit).toEqual(visitOf([read]))
    expect(await store.save({ ...visitOf([read]), taxOverrides: {} })).toBe('saved')
  })

  it('opens the database again when the browser closes it, said or unsaid', async () => {
    const { factory, opened } = watched(new IDBFactory())
    const store = visitStore(() => factory)
    await store.save(visitOf([read]))

    // This site's data cleared while the page is open: the browser closes the connection
    forceClose(opened[0])
    expect(await store.save({ ...visitOf([read]), taxOverrides: {} })).toBe('saved')
    // A connection lost without a close event
    opened[1].close()
    expect(await store.save(visitOf([read]))).toBe('saved')
    // Safari's lost connection
    opened[2].transaction = () => {
      throw new DOMException('Connection to Indexed Database server lost. Refresh the page to try again', 'UnknownError')
    }
    expect(await store.save({ ...visitOf([read]), names: {} })).toBe('saved')
    expect(opened).toHaveLength(4)
    expect((await store.load()).visit).toEqual({ ...visitOf([read]), names: {} })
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
    const fourth = store.save({ ...visitOf([read]), taxOverrides: {} })
    await Promise.all([first, second, third, fourth])
    expect((await store.load()).visit).toEqual({ ...visitOf([read]), taxOverrides: {} })
  })

  it("reads nothing from a record of another format or shape, and the next save replaces it", async () => {
    const factory = new IDBFactory()
    const store = visitStore(() => factory)
    await store.save(visitOf([read]))
    const kept = (await getRecord(factory)) as Record<string, unknown>
    const withDate = (date: unknown) => ({ ...kept, files: [{ ...read, transactions: [{ ...tx('tx-1', 'CORNER GROCER'), date }] }] })

    for (const record of [
      { ...kept, format: 2 },
      { ...kept, files: 'checking.csv' },
      withDate(new Date(2024, 0, 5)),
      withDate('2024-1-5'),
      withDate('2024-01-05T00:00:00Z'),
      { ...kept, files: [{ ...read, transactions: [{ date: '2024-01-05' }] }] },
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

  it('opens a visit kept in Simple, in Detailed or with no mode, and keeps writing the modes older versions need', async () => {
    const factory = new IDBFactory()
    const store = visitStore(() => factory)
    await store.save(visitOf([read]))
    const kept = (await getRecord(factory)) as Record<string, unknown>
    // What older versions read a record by: a mode each, and no last mode, so no "mode changed" banner
    expect(kept).toMatchObject({ format: 1, categorizationMode: 'detailed', lastCategorizedMode: null })

    const noModes = { ...kept }
    delete noModes.categorizationMode
    delete noModes.lastCategorizedMode
    for (const record of [
      { ...kept, categorizationMode: 'simple', lastCategorizedMode: 'simple' },
      { ...kept, categorizationMode: 'detailed', lastCategorizedMode: 'detailed' },
      { ...kept, categorizationMode: 'simple', lastCategorizedMode: null },
      noModes,
    ]) {
      await putRecord(factory, record)
      expect(await store.load()).toEqual({ visit: visitOf([read]), canSave: true })
    }
    // Saved again, it carries them once more
    expect(await store.save(visitOf([read]))).toBe('saved')
    expect(await getRecord(factory)).toMatchObject({ categorizationMode: 'detailed', lastCategorizedMode: null })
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
