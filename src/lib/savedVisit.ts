import type { LoadedFile } from './types'
import type { Names } from './people'
import type { TaxArea, TaxResult } from './lenses/types'

/**
 * A visit kept for the next one: the files read, their rows as classified, the names given
 * accounts and cards, and the tax lens's answers and picks. It is kept in this browser's IndexedDB,
 * on this device only: nothing here sends it anywhere. Raw CSV rows and files that couldn't be read
 * aren't kept. Corrections, the budget and hidden categories have their own storage.
 */
export interface SavedVisit {
  files: LoadedFile[]
  categorizationMode: Mode
  lastCategorizedMode: Mode | null
  /** As typed, by file and holder (lib/people.ts) */
  names: Names
  taxResults: TaxResult[] | null
  taxOverrides: Record<string, TaxArea>
}

/** components/CategorizationModeSelector's CategorizationMode, which lib can't import */
type Mode = 'simple' | 'detailed'
const MODES: ReadonlySet<unknown> = new Set<Mode>(['simple', 'detailed'])

/** What a page load found: the visit saved, if one was, and whether this browser can keep one */
export interface VisitOnLoad {
  visit: SavedVisit | null
  canSave: boolean
}

export interface VisitStore {
  /** Never rejects: a browser that can't open the store gets canSave false */
  load(): Promise<VisitOnLoad>
  /** Keeps this visit in place of the one kept; a visit with no files read forgets it */
  save(visit: SavedVisit): Promise<void>
  forget(): Promise<void>
}

/** A record in another format isn't read, and the next save replaces it */
const FORMAT = 1
const DATABASE = 'whoatemypaycheck'
const STORE = 'visit'
const KEY = 'current'
/** A browser whose IndexedDB doesn't answer by then is treated as one that can't keep a visit */
const LOAD_TIMEOUT_MS = 5000

/** The files a visit keeps: those read into transactions, without the raw rows of any other */
export function keptFiles(files: LoadedFile[]): LoadedFile[] {
  return files
    .filter((f) => f.parseError === undefined && f.transactions.length > 0)
    .map((f) => ({
      id: f.id,
      name: f.name,
      rawHeaders: f.rawHeaders,
      transactions: f.transactions,
      ...(f.skippedRows !== undefined ? { skippedRows: f.skippedRows } : {}),
    }))
}

/** `factory` is the browser's IndexedDB unless a test gives its own */
export function visitStore(factory: () => IDBFactory | undefined = () => globalThis.indexedDB): VisitStore {
  // One connection, opened on first use: writes made through it apply in the order they're made
  let connection: Promise<IDBDatabase> | null = null
  const open = (): Promise<IDBDatabase> => {
    connection ??= openDatabase(factory()).then(
      (db) => {
        // Another tab opening a later version waits on this connection: close it, open again later
        db.onversionchange = () => {
          db.close()
          connection = null
        }
        return db
      },
      (err: unknown) => {
        connection = null
        throw err
      },
    )
    return connection
  }

  return {
    async load() {
      try {
        const record = await within(LOAD_TIMEOUT_MS, open().then((db) => request(db, 'readonly', (s) => s.get(KEY))))
        return { visit: readVisit(record), canSave: true }
      } catch {
        return { visit: null, canSave: false }
      }
    },
    async save(visit) {
      const files = keptFiles(visit.files)
      const db = await open()
      if (files.length === 0) await request(db, 'readwrite', (s) => s.delete(KEY))
      else await request(db, 'readwrite', (s) => s.put({ format: FORMAT, ...visit, files }, KEY))
    },
    async forget() {
      await request(await open(), 'readwrite', (s) => s.delete(KEY))
    },
  }
}

/** The visits of this page */
export const savedVisits: VisitStore = visitStore()

function openDatabase(factory: IDBFactory | undefined): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!factory) throw new Error('This browser has no IndexedDB')
    const req = factory.open(DATABASE, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('An open tab of an older version is holding the saved visit'))
  })
}

/** Runs one request in its own transaction, settled once the transaction is */
function request<T>(db: IDBDatabase, mode: IDBTransactionMode, make: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    const req = make(tx.objectStore(STORE))
    tx.oncomplete = () => resolve(req.result)
    tx.onabort = () => reject(tx.error ?? req.error ?? new Error('The saved visit could not be changed'))
  })
}

function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('IndexedDB did not answer')), ms)
  })
  return Promise.race([work, late]).finally(() => clearTimeout(timer))
}

/** The visit a record holds, or null for none or one this version can't read */
function readVisit(record: unknown): SavedVisit | null {
  if (!isRecord(record) || record.format !== FORMAT) return null
  const { files, categorizationMode, lastCategorizedMode, names, taxResults, taxOverrides } = record
  if (!Array.isArray(files) || !files.every(isFile)) return null
  if (!MODES.has(categorizationMode) || (lastCategorizedMode !== null && !MODES.has(lastCategorizedMode))) return null
  if (!isRecord(names) || !Object.values(names).every((n) => typeof n === 'string')) return null
  if (taxResults !== null && !Array.isArray(taxResults)) return null
  if (!isRecord(taxOverrides)) return null
  // Checked as far as a record this module wrote could differ: its own format, by key and type
  return { files, categorizationMode, lastCategorizedMode, names, taxResults, taxOverrides } as SavedVisit
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFile(value: unknown): value is LoadedFile {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    Array.isArray(value.rawHeaders) &&
    Array.isArray(value.transactions) &&
    value.transactions.every((tx) => isRecord(tx) && typeof tx.id === 'string' && tx.date instanceof Date)
  )
}
