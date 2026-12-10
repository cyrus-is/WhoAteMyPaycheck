import type { Transaction } from './types'
import { displayCategory, UNSORTED } from './classification'
import { merchantName } from './corrections'
import { normalizeVendorName } from './normalize'
import { flowTotals, toCents } from './spending'

/**
 * A store with purchases not sorted yet. Its rows are grouped by the merchant a store's
 * correction is kept for (corrections.ts merchantName), so a pick for it reaches each of them: two
 * spellings of one store are two stores, as there.
 */
export interface Store {
  /** The merchant its correction is kept for */
  merchant: string
  /** Its name to show */
  name: string
  /** How many purchases it has not sorted yet */
  count: number
  /** What they add up to */
  amount: number
  /** One of its rows, by which the store is picked a category */
  sampleId: string
  ids: string[]
}

/** What's not sorted yet, as the chart's Not sorted yet node draws it */
export interface UnsortedSummary {
  amount: number
  /** How many purchases: the rows the table's Not sorted yet filter lists */
  count: number
  /** How much of what went out is sorted, by dollars, rounded down: 99 at most while anything isn't */
  sortedPercent: number
}

/**
 * Whether a row is a purchase (money going out) that shows as not sorted yet. Money coming in that
 * isn't sorted counts as what came in, not here, as the chart has it. Nor is a row of $0.00, such
 * as a pending hold or a waived fee: it moves no money, so there's no spending to sort
 */
export function isUnsortedPurchase(tx: Transaction, overrides: Record<string, string>): boolean {
  return tx.type === 'debit' && tx.amount !== 0 && displayCategory(tx, overrides) === UNSORTED
}

/**
 * The category a row shows under in the transaction table, and its category filter: displayCategory,
 * but money coming in that isn't sorted is Income, as the chart counts it in what came in, and a row
 * of $0.00 keeps the app's category. So the table's Not sorted yet rows are the purchases
 * isUnsortedPurchase finds, and no others
 */
export function tableCategory(tx: Transaction, overrides: Record<string, string>): string {
  const category = displayCategory(tx, overrides)
  if (category !== UNSORTED || isUnsortedPurchase(tx, overrides)) return category
  return tx.type === 'credit' ? 'Income' : tx.category
}

function unsortedPurchases(rows: Transaction[], overrides: Record<string, string>): Transaction[] {
  return rows.filter((tx) => isUnsortedPurchase(tx, overrides))
}

/** The stores with purchases not sorted yet, the most spent at first, then by name */
export function unsortedStores(rows: Transaction[], overrides: Record<string, string>): Store[] {
  const byMerchant = new Map<string, Transaction[]>()
  for (const tx of unsortedPurchases(rows, overrides)) {
    const merchant = merchantName(tx)
    const list = byMerchant.get(merchant)
    if (list) list.push(tx)
    else byMerchant.set(merchant, [tx])
  }
  const stores = [...byMerchant].map(([merchant, txs]): Store => ({
    merchant,
    name: storeName(txs[0]),
    count: txs.length,
    amount: toCents(txs.reduce((sum, tx) => sum + tx.amount, 0)),
    sampleId: txs[0].id,
    ids: txs.map((tx) => tx.id),
  }))
  return stores.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name))
}

/** How much is not sorted yet in the rows, and how much of what went out is */
export function unsortedSummary(rows: Transaction[], overrides: Record<string, string>): UnsortedSummary {
  const purchases = unsortedPurchases(rows, overrides)
  const { wentOut, byCategory } = flowTotals(rows, overrides)
  // As the chart draws the node: its rows' total, the same as its purchases', since a refund is
  // never unsorted (it has a spending category, or it is money in)
  const amount = byCategory.get(UNSORTED) ?? 0
  if (purchases.length === 0 || amount <= 0) return { amount: 0, count: 0, sortedPercent: 100 }
  return { amount, count: purchases.length, sortedPercent: Math.min(99, Math.floor((1 - amount / wentOut) * 100)) }
}

/**
 * Rows counted by which way the money went, as a card says what Claude would be sent: "40
 * purchases and 11 deposits", or only the one there is
 */
export function purchasesAndDeposits(rows: Transaction[]): string {
  const purchases = rows.filter((tx) => tx.type === 'debit').length
  const deposits = rows.length - purchases
  const purchaseText = `${purchases} ${purchases === 1 ? 'purchase' : 'purchases'}`
  const depositText = `${deposits} ${deposits === 1 ? 'deposit' : 'deposits'}`
  if (deposits === 0) return purchaseText
  if (purchases === 0) return depositText
  return `${purchaseText} and ${depositText}`
}

/**
 * Each row's store name, worked out once: the transaction table names every row it lists, and its
 * search looks in each, on every render. A row's description never changes, and a row let go of
 * is let go of here too
 */
const storeNames = new WeakMap<Transaction, string>()

/** A word in capitals in title case; a short one with no vowel is taken for initials, and kept */
function titleWord(word: string): string {
  return word.length === 1 || (word.length <= 3 && !/[AEIOU]/.test(word)) ? word : word[0] + word.slice(1).toLowerCase()
}

/** A run of capitals, and the marks inside a word ("JOE'S", "T-MOBILE"): it starts and ends with a letter */
const CAPITALS = /[A-Z](?:[A-Z'’.&-]*[A-Z])?/g

/**
 * A store's name to show: the vendor name the chart's tooltips and the budget use, which leaves out
 * the payment words before the store's name ("APLPAY", "POS DEBIT"), with words the bank wrote in
 * capitals in title case ("FISH MARKET SAN DIEGO" as "Fish Market San Diego"). A short word with
 * no vowel is taken for initials, and kept ("BBQ", "CVS"); so are letters a digit touches, a code
 * ("ES12345", "CAFE-2GO" as "Cafe-2GO"). Only for showing: a store is found and kept by its
 * merchant (merchantName)
 */
export function storeName(tx: Transaction): string {
  let name = storeNames.get(tx)
  if (name === undefined) {
    name = normalizeVendorName(tx.description).replace(CAPITALS, (run: string, at: number, all: string) =>
      /\d/.test(all.charAt(at - 1) + all.charAt(at + run.length)) ? run : titleWord(run))
    storeNames.set(tx, name)
  }
  return name
}
