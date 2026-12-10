import type { LoadedFile, Transaction } from './types'
import type { Names } from './people'
import type { TaxArea, TaxResult } from './lenses/types'
import { localIso } from './spending'

/**
 * A visit kept for the next one: the files read, their rows as classified, the names given
 * accounts and cards, and the tax lens's answers and picks. It is kept in this browser's IndexedDB,
 * on this device only: nothing here sends it anywhere. Raw CSV rows and files that couldn't be read
 * aren't kept. Corrections, the budget and hidden categories have their own storage.
 */
export interface SavedVisit {
  files: LoadedFile[]
  /** As typed, by file and holder (lib/people.ts) */
  names: Names
  taxResults: TaxResult[] | null
  taxOverrides: Record<string, TaxArea>
}

/**
 * What a record says of the Simple and Detailed modes there used to be. A record from then holds
 * one of each, or none, and reads the same: the mode is gone (decisions/decision-one-categorization-
 * prompt.md). Each save still writes these, as earlier versions read a record only with them, and
 * a null last mode keeps their "mode changed" banner away. They can go once no version that
 * needs them is served.
 */
const LEGACY_MODES = { categorizationMode: 'detailed', lastCategorizedMode: null } as const

/** What a page load found: the visit saved, if one was, and whether this browser can keep one */
export interface VisitOnLoad {
  visit: SavedVisit | null
  canSave: boolean
}

/** saved; or overtaken: another tab saved or forgot a visit since this page last read or saved one,
 *  so nothing was written over it */
export type SaveOutcome = 'saved' | 'overtaken'

export interface VisitStore {
  /** Never rejects: a browser that can't open the store gets canSave false */
  load(): Promise<VisitOnLoad>
  /** Keeps this visit in place of the one kept; a visit with no files read forgets it */
  save(visit: SavedVisit): Promise<SaveOutcome>
  /** Forgets the visit kept, whichever tab saved it */
  forget(): Promise<void>
}

/** A record in another format isn't read, and the next save replaces it */
const FORMAT = 1
const DATABASE = 'whoatemypaycheck'
const STORE = 'visit'
const KEY = 'current'
/** A browser whose IndexedDB doesn't answer by then is treated as one that can't keep a visit */
const LOAD_TIMEOUT_MS = 5000

/** A row as kept: its date as the calendar day it is (parser.ts reads days, not instants), so the
 *  next visit shows the same day in any time zone, and its corrections and dedupe keys still match */
type KeptTransaction = Omit<Transaction, 'date'> & { date: string }
type KeptFile = Omit<LoadedFile, 'transactions'> & { transactions: KeptTransaction[] }
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/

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
  // Which write this page last read or made: a save over any other write would undo another tab's
  let seen: string | null = null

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

  /** Runs work on the connection, and once more on a new one if the browser has closed it (this
   *  site's data cleared while the page is open, a connection lost), whether or not it said so */
  const withDatabase = async <T>(work: (db: IDBDatabase) => Promise<T>): Promise<T> => {
    const db = await open()
    try {
      return await work(db)
    } catch (err) {
      // InvalidStateError: closed; UnknownError: Safari's "Connection to Indexed Database server lost"
      if (!(err instanceof DOMException && (err.name === 'InvalidStateError' || err.name === 'UnknownError'))) throw err
      if (connection !== null && (await connection) === db) connection = null
      return work(await open())
    }
  }

  return {
    async load() {
      try {
        const record = await within(
          LOAD_TIMEOUT_MS,
          withDatabase((db) => transact<unknown>(db, 'readonly', (store, answer) => {
            const req = store.get(KEY)
            req.onsuccess = () => answer(req.result)
          })),
        )
        seen = writeOf(record)
        return { visit: readVisit(record), canSave: true }
      } catch {
        return { visit: null, canSave: false }
      }
    },
    async save(visit) {
      const files = keptFiles(visit.files)
      const write = files.length === 0 ? null : newWrite()
      const outcome = await withDatabase((db) => transact<SaveOutcome>(db, 'readwrite', (store, answer) => {
        const req = store.get(KEY)
        req.onsuccess = () => {
          if (writeOf(req.result) !== seen) {
            answer('overtaken')
            return
          }
          if (write === null) store.delete(KEY)
          else store.put({ format: FORMAT, write, ...visit, ...LEGACY_MODES, files: files.map(keptFile) }, KEY)
          answer('saved')
        }
      }))
      // Set once the write has gone through: a save that fails leaves what's kept, and what was seen
      if (outcome === 'saved') seen = write
      return outcome
    },
    async forget() {
      await withDatabase((db) => transact<void>(db, 'readwrite', (store, answer) => {
        store.delete(KEY)
        answer()
      }))
      seen = null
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

/** Runs work in one transaction; settles once the transaction has, with the answer work gave */
function transact<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore, answer: (value: T) => void) => void,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    let result: { value: T } | null = null
    work(tx.objectStore(STORE), (value) => {
      result = { value }
    })
    tx.oncomplete = () => (result ? resolve(result.value) : reject(new Error('The saved visit gave no answer')))
    tx.onabort = () => reject(tx.error ?? new Error('The saved visit could not be changed'))
  })
}

function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('IndexedDB did not answer')), ms)
  })
  return Promise.race([work, late]).finally(() => clearTimeout(timer))
}

/** A name for one write, unique enough that two tabs never make the same */
function newWrite(): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(36)).join('-')
}

/** The write a record came from; null for none kept, or one kept before writes were named */
function writeOf(record: unknown): string | null {
  return isRecord(record) && typeof record.write === 'string' ? record.write : null
}

function keptFile(file: LoadedFile): KeptFile {
  return { ...file, transactions: file.transactions.map((tx) => ({ ...tx, date: localIso(tx.date) })) }
}

/** The visit a record holds, or null for none or one this version can't read */
function readVisit(record: unknown): SavedVisit | null {
  if (!isRecord(record) || record.format !== FORMAT) return null
  // The modes a record holds, if any, aren't read (LEGACY_MODES)
  const { files, names, taxResults, taxOverrides } = record
  if (!Array.isArray(files)) return null
  const read = files.map(readFile)
  if (!read.every((f): f is LoadedFile => f !== null)) return null
  if (!isRecord(names) || !Object.values(names).every((n) => typeof n === 'string')) return null
  if (taxResults !== null && !Array.isArray(taxResults)) return null
  if (!isRecord(taxOverrides)) return null
  // Checked as far as a record this module wrote could differ: its own format, by key and type
  return { files: read, names, taxResults, taxOverrides } as SavedVisit
}

function readFile(value: unknown): LoadedFile | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.name !== 'string') return null
  if (!Array.isArray(value.rawHeaders) || !Array.isArray(value.transactions)) return null
  const transactions: Transaction[] = []
  for (const tx of value.transactions) {
    const day = isRecord(tx) && typeof tx.id === 'string' && typeof tx.date === 'string' ? DAY.exec(tx.date) : null
    if (!day) return null
    // The calendar day as a local date, as parser.ts makes them
    transactions.push({ ...(tx as unknown as Transaction), date: new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) })
  }
  return { ...(value as unknown as LoadedFile), transactions }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
