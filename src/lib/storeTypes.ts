import type { BudgetLineType } from './budget-types'
import { hash } from './corrections'

/**
 * The types the user picked for stores' budget lines, kept in this browser so that a budget made
 * again keeps them. By the hash of each of a store's spellings (storeKey), as corrections keep
 * merchants (corrections.ts hash), so storage holds no store's name readable. A guess at a name can
 * still be checked against them: they keep the names from being read at a glance, no more.
 */
export type StoreTypes = Record<string, BudgetLineType>

const STORAGE_KEY = 'whoatemypaycheck:store-types'
const VERSION = 1

const LINE_TYPES: ReadonlySet<unknown> = new Set<BudgetLineType>(['fixed', 'variable-predictable', 'variable-discretionary', 'one-time'])

const isLineType = (value: unknown): value is BudgetLineType => LINE_TYPES.has(value)

/** The type picked for the store with these keys (its spellings'), if one was: the first key's that has one */
export function pickedType(picks: StoreTypes, keys: string[]): BudgetLineType | undefined {
  for (const key of keys) {
    const type: unknown = picks[hash(key)]
    if (isLineType(type)) return type
  }
  return undefined
}

/** The picks with `type` picked for the store with these keys: for each of its spellings, so any one found again finds it */
export function withPick(picks: StoreTypes, keys: string[], type: BudgetLineType): StoreTypes {
  return { ...picks, ...Object.fromEntries(keys.map((key) => [hash(key), type])) }
}

/** The picks kept in this browser; none if storage is unavailable or holds something else */
export function loadStoreTypes(storage?: Storage): StoreTypes {
  try {
    const stored: unknown = JSON.parse((storage ?? globalThis.localStorage)?.getItem(STORAGE_KEY) ?? 'null')
    if (typeof stored !== 'object' || stored === null || (stored as { v?: unknown }).v !== VERSION) return {}
    const { stores } = stored as { stores?: unknown }
    if (typeof stores !== 'object' || stores === null) return {}
    return Object.fromEntries(Object.entries(stores).filter(([, type]) => isLineType(type)))
  } catch {
    return {}
  }
}

/**
 * Keep the picks in this browser. Whether they were kept: storage that is full or blocked (site
 * data off, private browsing) keeps nothing, and the budget's own change stands without them.
 */
export function saveStoreTypes(picks: StoreTypes, storage?: Storage): boolean {
  try {
    const target = storage ?? globalThis.localStorage
    if (!target) return false
    target.setItem(STORAGE_KEY, JSON.stringify({ v: VERSION, stores: picks }))
    return true
  } catch {
    return false
  }
}
