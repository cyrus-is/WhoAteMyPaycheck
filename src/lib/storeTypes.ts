import type { BudgetLineType } from './budget-types'
import { hash } from './corrections'

/** A type the user picked for a budget line, and when: a later pick has a higher `seq` */
export interface Pick {
  type: BudgetLineType
  seq: number
}

/**
 * The types the user picked for budget lines, kept in this browser so that a budget made again
 * keeps them: a store's, by each of its spellings (storeKey); a category's line, by categoryKeys.
 * By their hash, as corrections keep merchants (corrections.ts hash), so storage holds no store's
 * name readable. A guess at a name can still be checked against them: they keep the names from
 * being read at a glance, no more.
 */
export type StoreTypes = Record<string, Pick>

const STORAGE_KEY = 'whoatemypaycheck:store-types'
const VERSION = 1

const LINE_TYPES: ReadonlySet<unknown> = new Set<BudgetLineType>(['fixed', 'variable-predictable', 'variable-discretionary', 'one-time'])

function isPick(value: unknown): value is Pick {
  if (typeof value !== 'object' || value === null) return false
  const { type, seq } = value as { type?: unknown; seq?: unknown }
  return LINE_TYPES.has(type) && typeof seq === 'number' && Number.isFinite(seq)
}

/**
 * The keys a category's line is picked a type by. Not a store's key: storeKey never has a ":". A
 * category's name isn't bank data; it is hashed as the stores' are, all the same.
 */
export function categoryKeys(category: string): string[] {
  return [`category:${category}`]
}

/** The type picked for the line with these keys (a store's spellings', or a category's), if one was: the latest pick of any of them */
export function pickedType(picks: StoreTypes, keys: string[]): BudgetLineType | undefined {
  let latest: Pick | undefined
  for (const key of keys) {
    const pick: unknown = picks[hash(key)]
    if (isPick(pick) && (latest === undefined || pick.seq > latest.seq)) latest = pick
  }
  return latest?.type
}

/** The picks with `type` picked for the line with these keys, after every pick before it: for each spelling, so any one found again finds it */
export function withPick(picks: StoreTypes, keys: string[], type: BudgetLineType): StoreTypes {
  const seq = Math.max(0, ...Object.values(picks).map((pick) => pick.seq)) + 1
  return { ...picks, ...Object.fromEntries(keys.map((key) => [hash(key), { type, seq }])) }
}

/** The picks without one for the line with these keys: its type is found again from its rows */
export function withoutPick(picks: StoreTypes, keys: string[]): StoreTypes {
  const hashes = new Set(keys.map(hash))
  return Object.fromEntries(Object.entries(picks).filter(([key]) => !hashes.has(key)))
}

/** The picks kept in this browser; none if storage is unavailable or holds something else */
export function loadStoreTypes(storage?: Storage): StoreTypes {
  try {
    const stored: unknown = JSON.parse((storage ?? globalThis.localStorage)?.getItem(STORAGE_KEY) ?? 'null')
    if (typeof stored !== 'object' || stored === null || (stored as { v?: unknown }).v !== VERSION) return {}
    const { stores } = stored as { stores?: unknown }
    if (typeof stores !== 'object' || stores === null) return {}
    return Object.fromEntries(Object.entries(stores).filter(([, pick]) => isPick(pick)))
  } catch {
    return {}
  }
}

/**
 * Keep the picks in this browser; none kept is no entry. Whether they were kept: storage that is
 * full or blocked (site data off, private browsing) keeps nothing, and the budget's own change
 * stands without them.
 */
export function saveStoreTypes(picks: StoreTypes, storage?: Storage): boolean {
  try {
    const target = storage ?? globalThis.localStorage
    if (!target) return false
    if (Object.keys(picks).length === 0) target.removeItem(STORAGE_KEY)
    else target.setItem(STORAGE_KEY, JSON.stringify({ v: VERSION, stores: picks }))
    return true
  } catch {
    return false
  }
}
