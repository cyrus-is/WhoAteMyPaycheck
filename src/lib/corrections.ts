import type { Transaction } from './types'
import { CATEGORIES } from './types'
import { baseKey } from './dedupe'
import { normalizeMerchant } from './merchant'
import { earlierStrips, stripPaymentPrefix } from './paymentPrefix'
import { appSubcategory, displaySubcategory, isUnclassifiedDefault } from './classification'
import { subcategoriesOf } from './taxonomy'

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
  /**
   * The subcategory picked with a row's correction, by the same row hash: one of its category's
   * parts (subcategoriesOf), or '' for none. A correction made by its category alone has no entry,
   * nor has one kept before a subcategory could be picked: it shows the app's subcategory, where
   * that is of its category (appSubcategory). Kept apart from `rows`, so corrections kept before
   * read as they did, and a tab still on that version reads the categories of these. That tab
   * saves without these maps, so a save from it drops the subcategories picked. VERSION stays 1
   * all the same: a new one would make that tab drop every correction, not only these
   */
  rowSubcategories?: Record<string, string>
  /** The subcategory picked with a merchant's correction, by the same merchant hash, as rowSubcategories */
  merchantSubcategories?: Record<string, string>
}

/** One correction: a category, and the subcategory picked with it, if one was ('' for none) */
export interface Correction {
  category: string
  subcategory?: string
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

/** A description as the merchant's name is read from: trimmed, its spaces collapsed, in capitals */
function merchantText(tx: Transaction): string {
  return tx.description.trim().replace(/\s+/g, ' ').toUpperCase()
}

/**
 * The merchant a correction for every transaction of one merchant groups by: the description's
 * merchant text in full (payment words before it, store numbers, card digits and dates left out),
 * not a shortened display name or a classifier's rule name, which group different merchants (every
 * employer's "Payroll", two long names that start alike). A check keeps its number: each check
 * has its own payee. Two spellings of one merchant are two merchants here, which is the safe way
 * to be wrong. A store paid by phone is the same store: "APLPAY SOME STORE" is "SOME STORE".
 */
export function merchantName(tx: Transaction): string {
  return nameOf(merchantText(tx))
}

/** The merchant's name for a description's merchant text (merchantText), as merchantName has it */
function nameOf(text: string): string {
  if (/^(CHECK|CHK)\b/.test(text)) return text
  return normalizeMerchant(stripPaymentPrefix(text)).canonical || text
}

export function merchantHash(tx: Transaction): string {
  return hash(merchantName(tx))
}

/**
 * The hashes a correction for the transaction's merchant may be kept under, the most specific
 * first: the names earlier versions of the app gave it (earlierStrips), with every payment word on
 * ("ACH DEBIT: SOME STORE"), then with the ones before a colon or a hyphen still on ("DEBIT: SOME
 * STORE"); last merchantHash ("SOME STORE"). A correction kept under one of them still applies to
 * the rows it did. Not a name the app gives a merchant now, as it does the one written as that
 * name ("- SOME STORE", what was left of "ACH DEBIT - SOME STORE"): another store's correction may
 * be kept under it.
 */
function merchantHashes(tx: Transaction): string[] {
  const text = merchantText(tx)
  const now = nameOf(text)
  if (/^(CHECK|CHK)\b/.test(text)) return [hash(now)]
  const earlier = earlierStrips(text)
    .map((stripped) => normalizeMerchant(stripped).canonical || text)
    .filter((name) => name !== now && nameOf(name) !== name)
  return [...new Set([...earlier, now])].map(hash)
}

/**
 * Whether a merchant's correction to `category` applies to this transaction: not to a row the app
 * holds as a transfer (a card payment, money between your own accounts, a wallet cash-out), and
 * not Income to money out.
 */
function merchantApplies(tx: Transaction, category: string): boolean {
  return tx.category !== 'Transfer' && !(category === 'Income' && tx.type === 'debit')
}

/** The correction kept under `key` in one pair of maps (a category's, a subcategory's), if there is one */
function entry(categories: Record<string, string>, subcategories: Record<string, string> | undefined, key: string): Correction | undefined {
  const category = categories[key]
  if (category === undefined) return undefined
  const subcategory = subcategories?.[key]
  return subcategory === undefined ? { category } : { category, subcategory }
}

function rowCorrection(tx: Transaction, corrections: Corrections): Correction | undefined {
  return entry(corrections.rows, corrections.rowSubcategories, rowHash(tx))
}

/**
 * Its merchant's correction, if it applies to it: the one kept under the most specific of its
 * hashes (merchantHashes). One made for the name with more payment words on it ("APLPAY SOME
 * STORE") goes first, as that name is narrower than the one without them, so the row shows what it
 * did before. A correction made for the store since drops it for the rows loaded then
 * (withMerchantCorrection).
 */
function merchantCorrection(tx: Transaction, corrections: Corrections): Correction | undefined {
  const { merchants, merchantSubcategories } = corrections
  for (const key of merchantHashes(tx)) {
    const correction = entry(merchants, merchantSubcategories, key)
    if (correction !== undefined) return merchantApplies(tx, correction.category) ? correction : undefined
  }
  return undefined
}

/** The correction a transaction takes: its own, else its merchant's */
function correctionOf(tx: Transaction, corrections: Corrections): Correction | undefined {
  return rowCorrection(tx, corrections) ?? merchantCorrection(tx, corrections)
}

/** A category and subcategory, as a row shows them */
export interface Shown {
  category: string
  subcategory: string
}

/**
 * What a transaction shows without its own correction: its merchant's correction, with the
 * subcategory picked with it or else the app's (appSubcategory); else the app's answer. Undefined
 * for a row no classifier has touched, which shows as Uncategorized.
 */
export function uncorrected(tx: Transaction, corrections: Corrections): Shown | undefined {
  const merchant = merchantCorrection(tx, corrections)
  if (merchant) return { category: merchant.category, subcategory: merchant.subcategory ?? appSubcategory(tx, merchant.category) }
  return isUnclassifiedDefault(tx) ? undefined : { category: tx.category, subcategory: tx.subcategory }
}

/** The category each corrected transaction takes, by id: its own correction, else its merchant's. */
export function correctedCategories(transactions: Transaction[], corrections: Corrections): Record<string, string> {
  const categories: Record<string, string> = {}
  for (const tx of transactions) {
    const correction = correctionOf(tx, corrections)
    if (correction !== undefined) categories[tx.id] = correction.category
  }
  return categories
}

/**
 * The subcategory picked with each corrected transaction's correction, by id ('' for none): only
 * where one was picked. A correction of its category alone shows the app's (displaySubcategory).
 */
export function correctedSubcategories(transactions: Transaction[], corrections: Corrections): Record<string, string> {
  const subcategories: Record<string, string> = {}
  for (const tx of transactions) {
    const subcategory = correctionOf(tx, corrections)?.subcategory
    if (subcategory !== undefined) subcategories[tx.id] = subcategory
  }
  return subcategories
}

/** A map with `key` set to `value`, or without it for undefined */
function put(map: Record<string, string> | undefined, key: string, value: string | undefined): Record<string, string> {
  const next = { ...map }
  if (value === undefined) delete next[key]
  else next[key] = value
  return next
}

/** The corrections with no empty subcategory map: kept as they were before subcategories could be picked */
function tidy({ rowSubcategories, merchantSubcategories, ...corrections }: Corrections): Corrections {
  return {
    ...corrections,
    ...(rowSubcategories && Object.keys(rowSubcategories).length > 0 ? { rowSubcategories } : {}),
    ...(merchantSubcategories && Object.keys(merchantSubcategories).length > 0 ? { merchantSubcategories } : {}),
  }
}

/** The corrections with the transaction's own correction set to `correction`, or dropped for undefined */
export function withRowCorrection(corrections: Corrections, tx: Transaction, correction?: Correction): Corrections {
  const key = rowHash(tx)
  return tidy({
    ...corrections,
    rows: put(corrections.rows, key, correction?.category),
    rowSubcategories: put(corrections.rowSubcategories, key, correction?.subcategory),
  })
}

/**
 * The corrections with the correction for the transaction's merchant set to `correction`, or
 * dropped for undefined. It is kept under merchantHash. Any kept under an earlier hash of a row of
 * the merchant's (merchantHashes: of this one, or one of `loaded`) is dropped, so this one reaches
 * those rows, and the old one doesn't come back once this is forgotten. One kept under an earlier
 * hash of a spelling not loaded stays, and still applies to that spelling when it is: it was a
 * store of its own when it was made.
 */
export function withMerchantCorrection(
  corrections: Corrections, tx: Transaction, correction?: Correction, loaded: Transaction[] = [],
): Corrections {
  const key = merchantHash(tx)
  let { merchants, merchantSubcategories } = corrections
  for (const row of [tx, ...loaded]) {
    if (row !== tx && merchantHash(row) !== key) continue
    for (const earlier of merchantHashes(row)) {
      merchants = put(merchants, earlier, undefined)
      merchantSubcategories = put(merchantSubcategories, earlier, undefined)
    }
  }
  return tidy({
    ...corrections,
    merchants: put(merchants, key, correction?.category),
    merchantSubcategories: put(merchantSubcategories, key, correction?.subcategory),
  })
}

/**
 * The corrections once the user picks `category` for one transaction, and `subcategory` with it if
 * they picked one ('' for none). A pick of what the row shows without its own correction undoes
 * that correction, rather than pinning it; so does a pick of that category alone, which brings its
 * subcategory back with it. A category alone otherwise shows the app's subcategory where that is of
 * the category, and none where it isn't.
 */
export function withPick(corrections: Corrections, tx: Transaction, category: string, subcategory?: string): Corrections {
  const without = uncorrected(tx, corrections)
  const back = without?.category === category && (subcategory === undefined || subcategory === without.subcategory)
  return withRowCorrection(corrections, tx, back ? undefined : subcategory === undefined ? { category } : { category, subcategory })
}

/**
 * The corrections with the transaction's correction given to every transaction of its merchant,
 * subcategory and all. `loaded` as for withMerchantCorrection
 */
export function withRemembered(corrections: Corrections, tx: Transaction, loaded: Transaction[] = []): Corrections {
  return withMerchantCorrection(corrections, tx, correctionOf(tx, corrections) ?? { category: tx.category }, loaded)
}

export interface CorrectionInfo {
  /** The merchant's name, as the correction for every transaction of the merchant groups it */
  merchant: string
  /** How many other loaded transactions of the merchant would change, given this one's correction to all */
  others: number
  /** Where the transaction's correction comes from, if it has one */
  source?: 'row' | 'merchant'
  /** The subcategory picked with the transaction's own correction, if one was ('' for none) */
  subcategory?: string
  /** The merchant's correction, if it has one and it applies to this transaction */
  merchantCategory?: string
  /** The subcategory picked with the merchant's correction, if one was */
  merchantSubcategory?: string
}

/** How a category and subcategory shown together are counted: apart from a category counted alone */
const both = (category: string, subcategory: string) => `${category}\n${subcategory}`

/** For each transaction, by id: its merchant, how many others its correction would change, and its correction's source. */
export function correctionInfo(transactions: Transaction[], corrections: Corrections): Record<string, CorrectionInfo> {
  const shown = correctedCategories(transactions, corrections)
  const picked = correctedSubcategories(transactions, corrections)
  // Per merchant, the rows a merchant's correction can reach (no own correction, not a transfer),
  // all and money in only, and of those, the ones a correction leaves as they are: counted by the
  // category and subcategory they show, and by their category alone where they show the app's
  // subcategory, which a correction of the category alone leaves them. Each row's count is then a lookup
  interface Reach { all: number; credit: number; same: Map<string, number>; creditSame: Map<string, number> }
  const reach = new Map<string, Reach>()
  const keys = new Map<string, { merchant: string; row: string }>()
  const add = (counts: Map<string, number>, key: string) => counts.set(key, (counts.get(key) ?? 0) + 1)
  for (const tx of transactions) {
    const key = { merchant: merchantHash(tx), row: rowHash(tx) }
    keys.set(tx.id, key)
    let r = reach.get(key.merchant)
    if (!r) reach.set(key.merchant, (r = { all: 0, credit: 0, same: new Map(), creditSame: new Map() }))
    if (corrections.rows[key.row] !== undefined || tx.category === 'Transfer') continue
    const category = shown[tx.id] ?? tx.category
    const subcategory = displaySubcategory(tx, category, picked)
    const as = subcategory === appSubcategory(tx, category) ? [both(category, subcategory), category] : [both(category, subcategory)]
    r.all++
    for (const k of as) add(r.same, k)
    if (tx.type === 'credit') {
      r.credit++
      for (const k of as) add(r.creditSame, k)
    }
  }
  const info: Record<string, CorrectionInfo> = {}
  for (const tx of transactions) {
    const { merchant, row } = keys.get(tx.id)!
    const own = entry(corrections.rows, corrections.rowSubcategories, row)
    const category = shown[tx.id] ?? tx.category
    // What the merchant's rows would show, given this one's correction: its subcategory, if one was picked
    const given = own?.subcategory === undefined ? category : both(category, own.subcategory)
    const r = reach.get(merchant)!
    // Rows showing it already don't change; the row itself has its own correction, so isn't counted
    const others = category === 'Income' ? r.credit - (r.creditSame.get(given) ?? 0) : r.all - (r.same.get(given) ?? 0)
    const rule = merchantCorrection(tx, corrections)
    const source = own !== undefined ? 'row' : rule !== undefined ? 'merchant' : undefined
    info[tx.id] = {
      merchant: merchantName(tx),
      others,
      ...(source ? { source } : {}),
      ...(own?.subcategory !== undefined ? { subcategory: own.subcategory } : {}),
      ...(rule !== undefined ? { merchantCategory: rule.category } : {}),
      ...(rule?.subcategory !== undefined ? { merchantSubcategory: rule.subcategory } : {}),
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

/**
 * Entries of a stored map of subcategories that are a part of the category kept under the same
 * key (subcategoriesOf), or '' for none; anything else is dropped.
 */
function subcategoryEntries(value: unknown, categories: Record<string, string>): Record<string, string> {
  if (typeof value !== 'object' || value === null) return {}
  return Object.fromEntries(Object.entries(value).filter(([key, subcategory]) => {
    const category = Object.prototype.hasOwnProperty.call(categories, key) ? categories[key] : undefined
    return typeof subcategory === 'string' && category !== undefined && (subcategory === '' || subcategoriesOf(category).includes(subcategory))
  }))
}

/** The corrections kept in this browser; none if storage is unavailable or holds something else. */
export function loadCorrections(storage?: Storage): Corrections {
  try {
    const stored: unknown = JSON.parse((storage ?? globalThis.localStorage)?.getItem(STORAGE_KEY) ?? 'null')
    if (typeof stored !== 'object' || stored === null || (stored as { v?: unknown }).v !== VERSION) return NO_CORRECTIONS
    const { rows, merchants, rowSubcategories, merchantSubcategories } = stored as Record<string, unknown>
    const categories = { rows: categoryEntries(rows), merchants: categoryEntries(merchants) }
    return tidy({
      ...categories,
      rowSubcategories: subcategoryEntries(rowSubcategories, categories.rows),
      merchantSubcategories: subcategoryEntries(merchantSubcategories, categories.merchants),
    })
  } catch {
    return NO_CORRECTIONS
  }
}

/**
 * Keep the corrections in this browser; none kept is no entry. Whether they were kept: storage
 * that is full or blocked (site data off, private browsing) keeps nothing. Subcategories go in maps
 * of their own beside the categories, so the entry reads as it did to a tab of the app from before
 * they could be picked; that tab drops them when it saves (Corrections.rowSubcategories).
 */
export function saveCorrections(corrections: Corrections, storage?: Storage): boolean {
  try {
    const target = storage ?? globalThis.localStorage
    if (!target) return false
    if (correctionCount(corrections) === 0) target.removeItem(STORAGE_KEY)
    else target.setItem(STORAGE_KEY, JSON.stringify({ v: VERSION, ...tidy(corrections) }))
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
