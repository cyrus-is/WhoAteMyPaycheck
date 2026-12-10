import type { Transaction } from './types'
import { CATEGORIES } from './types'
import { baseKey } from './dedupe'
import { normalizeMerchant } from './merchant'
import { isUnclassifiedDefault } from './classification'

/**
 * The user's category corrections, kept in this browser between visits.
 *
 * Keys are hashes, so storage holds no readable bank data (CLAUDE.md: never persist raw rows,
 * account numbers or balances): a row's key hashes its date, direction, amount and description; a
 * merchant's hashes its name. The hashes keep the data from being read at a glance; they are not
 * encryption, and a guess at a name or amount can be checked against them.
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

/**
 * A 53-bit string hash (cyrb53), in base 36: a stable key, not a secret. Kept corrections are found
 * by it, so it must not change; storeTypes.ts keys the stores' budget types by it too.
 */
export function hash(text: string): string {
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

/**
 * The merchant a correction for every transaction of one merchant groups by: the description's
 * merchant text in full (store numbers, card digits, dates and processor prefixes left out), not a
 * shortened display name or a classifier's rule name, which group different merchants (every
 * employer's "Payroll", two long names that start alike). A check keeps its number: each check
 * has its own payee. Two spellings of one merchant are two merchants here, which is the safe way
 * to be wrong.
 */
export function merchantName(tx: Transaction): string {
  const text = tx.description.trim().replace(/\s+/g, ' ').toUpperCase()
  if (/^(CHECK|CHK)\b/.test(text)) return text
  return normalizeMerchant(text).canonical || text
}

export function merchantHash(tx: Transaction): string {
  return hash(merchantName(tx))
}

/**
 * Whether a merchant's correction to `category` applies to this transaction: not to a row the app
 * holds as a transfer (a card payment, money between your own accounts, a wallet cash-out), and
 * not Income to money out.
 */
function merchantApplies(tx: Transaction, category: string): boolean {
  return tx.category !== 'Transfer' && !(category === 'Income' && tx.type === 'debit')
}

function merchantCategory(tx: Transaction, corrections: Corrections): string | undefined {
  const category = corrections.merchants[merchantHash(tx)]
  return category !== undefined && merchantApplies(tx, category) ? category : undefined
}

/**
 * The category a transaction shows without its own correction: its merchant's, else the app's;
 * none for a row no classifier has touched, which shows as Uncategorized.
 */
export function uncorrectedCategory(tx: Transaction, corrections: Corrections): string | undefined {
  return merchantCategory(tx, corrections) ?? (isUnclassifiedDefault(tx) ? undefined : tx.category)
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
  /** The merchant's name, as the correction for every transaction of the merchant groups it */
  merchant: string
  /** How many other loaded transactions of the merchant would change, given this one's category to all */
  others: number
  /** Where the transaction's correction comes from, if it has one */
  source?: 'row' | 'merchant'
  /** The merchant's correction, if it has one and it applies to this transaction */
  merchantCategory?: string
}

/** For each transaction, by id: its merchant, how many others its category would change, and its correction's source. */
export function correctionInfo(transactions: Transaction[], corrections: Corrections): Record<string, CorrectionInfo> {
  const shown = correctedCategories(transactions, corrections)
  // Per merchant, the rows a merchant's correction can reach (no own correction, not a transfer),
  // counted by the category they show, all and money in only: each row's count is then a lookup
  interface Reach { all: number; credit: number; byCategory: Map<string, number>; creditByCategory: Map<string, number> }
  const reach = new Map<string, Reach>()
  const keys = new Map<string, { merchant: string; row: string }>()
  for (const tx of transactions) {
    const key = { merchant: merchantHash(tx), row: rowHash(tx) }
    keys.set(tx.id, key)
    let r = reach.get(key.merchant)
    if (!r) reach.set(key.merchant, (r = { all: 0, credit: 0, byCategory: new Map(), creditByCategory: new Map() }))
    if (corrections.rows[key.row] !== undefined || tx.category === 'Transfer') continue
    const category = shown[tx.id] ?? tx.category
    r.all++
    r.byCategory.set(category, (r.byCategory.get(category) ?? 0) + 1)
    if (tx.type === 'credit') {
      r.credit++
      r.creditByCategory.set(category, (r.creditByCategory.get(category) ?? 0) + 1)
    }
  }
  const info: Record<string, CorrectionInfo> = {}
  for (const tx of transactions) {
    const { merchant, row } = keys.get(tx.id)!
    const category = shown[tx.id] ?? tx.category
    const r = reach.get(merchant)!
    // Rows showing the category already don't change; the row itself shows it
    const others = category === 'Income' ? r.credit - (r.creditByCategory.get(category) ?? 0) : r.all - (r.byCategory.get(category) ?? 0)
    const rule = merchantCategory(tx, corrections)
    const source = corrections.rows[row] !== undefined ? 'row' : rule !== undefined ? 'merchant' : undefined
    info[tx.id] = {
      merchant: merchantName(tx),
      others,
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
export function loadCorrections(storage?: Storage): Corrections {
  try {
    const stored: unknown = JSON.parse((storage ?? globalThis.localStorage)?.getItem(STORAGE_KEY) ?? 'null')
    if (typeof stored !== 'object' || stored === null || (stored as { v?: unknown }).v !== VERSION) return NO_CORRECTIONS
    const { rows, merchants } = stored as { rows?: unknown; merchants?: unknown }
    return { rows: categoryEntries(rows), merchants: categoryEntries(merchants) }
  } catch {
    return NO_CORRECTIONS
  }
}

/**
 * Keep the corrections in this browser; none kept is no entry. Whether they were kept: storage
 * that is full or blocked (site data off, private browsing) keeps nothing.
 */
export function saveCorrections(corrections: Corrections, storage?: Storage): boolean {
  try {
    const target = storage ?? globalThis.localStorage
    if (!target) return false
    if (correctionCount(corrections) === 0) target.removeItem(STORAGE_KEY)
    else target.setItem(STORAGE_KEY, JSON.stringify({ v: VERSION, ...corrections }))
    return true
  } catch {
    return false
  }
}

/** Call `onChange` with the kept corrections whenever another tab changes them. Returns the unsubscribe. */
export function watchCorrections(onChange: (corrections: Corrections) => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const listener = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) onChange(loadCorrections())
  }
  window.addEventListener('storage', listener)
  return () => window.removeEventListener('storage', listener)
}
