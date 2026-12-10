import type { Transaction } from './types'
import type { RecurringMerchant } from './budget-types'
import { detectRecurring } from './recurring'
import { earlierVendorNames, normalizeVendorName } from './normalize'
import { spendingAmount } from './spending'
import { groupStores, storeKey } from './storeKey'

/** The stores a budget's spending was at, as its expense lines name them */
export interface BudgetStores {
  /** The merchants paid at a regular interval (detectRecurring): each has a line of its own */
  recurring: RecurringMerchant[]
  /**
   * Each row with spending (spendingAmount), by the store it was at: a recurring merchant's name
   * (normalizeVendorName), or else its store's, whose spellings are one (groupStores)
   */
  storeOf: Map<Transaction, string>
  /**
   * Each store's spellings' keys (storeKey), by its name: the type picked for it is kept by them.
   * After them, the keys of its rows' names from before all the payment words came off them
   * (earlierVendorNames: "APLPAY SOME STORE"), so a type picked then is still found, and goes with
   * the store's once it is picked again. Not a key a store has now (isKeyNow)
   */
  keysOf: Map<string, string[]>
}

/** The stores of a budget's source rows (budgetSource: in the categories they show under, overrides included) */
export function budgetStores(transactions: Transaction[]): BudgetStores {
  const recurring = detectRecurring(transactions)
  const recurringNames = new Set(recurring.map((r) => r.merchant))
  const vendorOf = new Map<Transaction, string>()
  for (const tx of transactions) {
    if (spendingAmount(tx, tx.category) !== 0) vendorOf.set(tx, normalizeVendorName(tx.description))
  }
  const groups = groupStores([...vendorOf]
    .filter(([, vendor]) => !recurringNames.has(vendor))
    .map(([tx, vendor]) => ({ name: vendor, category: tx.category })))
  const storeOf = new Map<Transaction, string>()
  const keysOf = new Map<string, string[]>(recurring.map((r) => [r.merchant, [storeKey(r.merchant)]]))
  for (const [tx, vendor] of vendorOf) {
    const group = recurringNames.has(vendor) ? undefined : groups.get(vendor)
    storeOf.set(tx, group?.name ?? vendor)
    if (group && !keysOf.has(group.name)) keysOf.set(group.name, [...group.keys])
  }
  for (const [tx, store] of storeOf) {
    const keys = keysOf.get(store)!
    for (const name of earlierVendorNames(tx.description)) {
      const key = storeKey(name)
      if (!keys.includes(key) && !isKeyNow(key)) keys.push(key)
    }
  }
  return { recurring, storeOf, keysOf }
}

/**
 * Whether a store has the key now: the one written as the key does. A name from before can have
 * one ("DEBIT: SOME STORE" has "DEBIT SOME STORE", as the store "DEBIT SOME STORE" does), and the
 * type picked for that store is kept by it: it is no other store's key
 */
function isKeyNow(key: string): boolean {
  return storeKey(normalizeVendorName(key)) === key
}

/**
 * The store a budget line's merchant names: the one of that name, else the one with a spelling of
 * its key, as a budget made from other rows, or loaded from a file, may name it
 */
export function storeNamed(stores: BudgetStores, merchant: string): string | undefined {
  if (stores.keysOf.has(merchant)) return merchant
  const key = storeKey(merchant)
  for (const [name, keys] of stores.keysOf) if (keys.includes(key)) return name
  return undefined
}

/** The keys a type picked for a budget line's store is kept by: its store's spellings', or its own name's for a store not among the rows */
export function storeKeys(stores: BudgetStores, merchant: string): string[] {
  const store = storeNamed(stores, merchant)
  return store === undefined ? [storeKey(merchant)] : stores.keysOf.get(store)!
}
