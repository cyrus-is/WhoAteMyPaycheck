import type { Transaction } from './types'
import { CATEGORIES } from './types'
import { baseKey } from './dedupe'
import { normalizeVendorName } from './normalize'

/**
 * The user's category corrections, kept in this browser between visits.
 *
 * Keys are hashes, so storage holds no readable bank data (CLAUDE.md: never persist raw rows,
 * account numbers or balances): a row's key hashes its date, direction, amount and description; a
 * merchant's hashes its name. The hashes keep the data from being read at a glance; they are not
 * encryption.
 */
export interface Corrections {
  /** One transaction's category, by its row hash (rowHash) */
  rows: Record<string, string>
  /** The category of every transaction from one merchant, by its merchant hash (merchantHash) */
  merchants: Record<string, string>
}

export const NO_CORRECTIONS: Corrections = { rows: {}, merchants: {} }

const STORAGE_KEY = 'whoatemypaycheck:corrections'
const VERSION = 1

/** A 53-bit string hash (cyrb53), in base 36: a stable key, not a secret. */
function hash(text: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

/**
 * A transaction's key across visits: the same row in a later download, or a duplicate of it in an
 * overlapping export, has the same one. Two identical rows of one day share it.
 */
export function rowHash(tx: Transaction): string {
  return hash(baseKey(tx))
}

const merchantNames = new Map<string, string>()

/** The merchant a correction for every transaction of one merchant groups by, as the app names it. */
export function merchantName(tx: Transaction): string {
  let name = merchantNames.get(tx.description)
  if (name === undefined) {
    name = normalizeVendorName(tx.description)
    merchantNames.set(tx.description, name)
  }
  return name
}

export function merchantHash(tx: Transaction): string {
  return hash(merchantName(tx).toUpperCase())
}

/** A merchant's correction for one of its transactions: none for money out when it says Income. */
function merchantCategory(tx: Transaction, corrections: Corrections): string | undefined {
  const category = corrections.merchants[merchantHash(tx)]
  return category === 'Income' && tx.type === 'debit' ? undefined : category
}

/** The category each corrected transaction takes, by id: its own correction, else its merchant's. */
export function correctedCategories(transactions: Transaction[], corrections: Corrections): Record<string, string> {
  const categories: Record<string, string> = {}
  for (const tx of transactions) {
    const category = corrections.rows[rowHash(tx)] ?? merchantCategory(tx, corrections)
    if (category !== undefined) categories[tx.id] = category
  }
  return categories
}

export interface CorrectionInfo {
  /** The merchant's name as the app shows it */
  merchant: string
  /** How many other transactions are from the same merchant */
  others: number
  /** Where the transaction's correction comes from, if it has one */
  source?: 'row' | 'merchant'
  /** The merchant's correction, if it has one */
  merchantCategory?: string
}

/** For each transaction, by id: its merchant, how many others share it, and its correction's source. */
export function correctionInfo(transactions: Transaction[], corrections: Corrections): Record<string, CorrectionInfo> {
  const counts = new Map<string, number>()
  for (const tx of transactions) counts.set(merchantHash(tx), (counts.get(merchantHash(tx)) ?? 0) + 1)
  const info: Record<string, CorrectionInfo> = {}
  for (const tx of transactions) {
    const rule = merchantCategory(tx, corrections)
    const source = corrections.rows[rowHash(tx)] !== undefined ? 'row' : rule !== undefined ? 'merchant' : undefined
    info[tx.id] = {
      merchant: merchantName(tx),
      others: (counts.get(merchantHash(tx)) ?? 1) - 1,
      ...(source ? { source } : {}),
      ...(rule !== undefined ? { merchantCategory: rule } : {}),
    }
  }
  return info
}

export function correctionCount(corrections: Corrections): number {
  return Object.keys(corrections.rows).length + Object.keys(corrections.merchants).length
}

const isCategory = (value: unknown): value is string => typeof value === 'string' && (CATEGORIES as string[]).includes(value)

/** Entries of a stored map whose values are known categories; anything else is dropped. */
function categoryEntries(value: unknown): Record<string, string> {
  if (typeof value !== 'object' || value === null) return {}
  return Object.fromEntries(Object.entries(value).filter(([, category]) => isCategory(category)))
}

/** The corrections kept in this browser; none if storage is unavailable or holds something else. */
export function loadCorrections(storage: Storage | undefined = globalThis.localStorage): Corrections {
  try {
    const stored: unknown = JSON.parse(storage?.getItem(STORAGE_KEY) ?? 'null')
    if (typeof stored !== 'object' || stored === null || (stored as { v?: unknown }).v !== VERSION) return NO_CORRECTIONS
    const { rows, merchants } = stored as { rows?: unknown; merchants?: unknown }
    return { rows: categoryEntries(rows), merchants: categoryEntries(merchants) }
  } catch {
    return NO_CORRECTIONS
  }
}

/** Keep the corrections in this browser; none kept is no entry. Unavailable storage keeps nothing. */
export function saveCorrections(corrections: Corrections, storage: Storage | undefined = globalThis.localStorage): void {
  try {
    if (correctionCount(corrections) === 0) storage?.removeItem(STORAGE_KEY)
    else storage?.setItem(STORAGE_KEY, JSON.stringify({ v: VERSION, ...corrections }))
  } catch {
    // Storage full or blocked (private browsing): corrections last until the page closes
  }
}
