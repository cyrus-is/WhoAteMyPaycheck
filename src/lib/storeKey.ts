import { decodeEntities } from './htmlEntities'

/**
 * A store's name (normalizeVendorName's) made comparable across a bank's spellings of it: upper
 * case, "&" and the word "and" left out ("REPAIR & SERVICE", "REPAIR AND SERVICE" and "REPAIR
 * SERVICE" are one; "AT&T" is "ATT", one word), apostrophes left out ("JOE'S" as "JOES"), other
 * punctuation as a space, and the "…" that normalizeVendorName ends a shortened name with taken off.
 */
export function storeKey(name: string): string {
  return decodeEntities(name)
    .toUpperCase()
    .replace(/…$/, '')
    .replace(/['’]/g, '')
    // No lookbehind, which Safari before 16.4 can't parse
    .replace(/(\S)&(?=\S)/g, '$1')
    .replace(/&|\bAND\b/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** Fewest words a key needs to take in longer ones that start with it: one word ("THE", "BLUE") starts too many stores' names */
const MIN_WORDS = 2

/**
 * Fewest characters a key needs to take in a longer one that goes on in the middle of its last
 * word: banks cut a store's name to a fixed width, of 18 to 25 characters or so ("AB AUTO REPAIR &
 * SERVI"), and a shorter name ending part way into another's word is as likely another store
 * ("THE GREEN" and "THE GREENHOUSE").
 */
const MIN_CUT_LENGTH = 15

/**
 * Whether the store with key `long` is the store with key `short`, which it starts with: the longer
 * one goes on with more words (a city: "SOME STUDIO" and "SOME STUDIO SEATTLE"), or is the whole of
 * a name the bank cut short ("AB AUTO REPAIR SERVI" and "AB AUTO REPAIR SERVICE").
 */
function startsStore(short: string, long: string): boolean {
  if (long.length <= short.length || !long.startsWith(short)) return false
  if (short.split(' ').length < MIN_WORDS) return false
  return long[short.length] === ' ' || short.length >= MIN_CUT_LENGTH
}

/** One store: the spellings of it found, as one budget line has them */
export interface StoreGroup {
  /** The spelling its line is named by: the one with the most rows, then the shortest, then the first by the alphabet */
  name: string
  /** Each of its spellings' keys (storeKey): first the shortest, which the others start with */
  keys: string[]
}

/** A row's store name, and the category it shows under (overrides included) */
export interface StoreRow {
  name: string
  category: string
}

/** The category most of the rows have; the first one's, of those with as many */
function mainCategory(categories: string[]): string {
  const counts = new Map<string, number>()
  for (const category of categories) counts.set(category, (counts.get(category) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])[0][0]
}

/**
 * Each store name's store, by name. Names with the same key are one store, whatever their rows'
 * categories ("&" and "and" are one spelling). A name whose key starts with a shorter one's, as
 * startsStore has it, is that store only when most of the rows of each are in the same category:
 * "CITY OF X" for parking and "CITY OF X UTILITIES" stay apart. `rows` holds a name for each row,
 * so a store is named by its most used spelling.
 */
export function groupStores(rows: StoreRow[]): Map<string, StoreGroup> {
  const counts = new Map<string, number>()
  const categoriesOf = new Map<string, string[]>()
  for (const { name, category } of rows) {
    counts.set(name, (counts.get(name) ?? 0) + 1)
    const key = storeKey(name)
    const categories = categoriesOf.get(key)
    if (categories) categories.push(category)
    else categoriesOf.set(key, [category])
  }
  const keyOf = new Map([...counts.keys()].map((name) => [name, storeKey(name)]))
  const categoryOf = new Map([...categoriesOf].map(([key, categories]) => [key, mainCategory(categories)]))

  // The shortest keys first, so each key goes to the shortest one it starts with: the store's first
  const rootOf = new Map<string, string>()
  const roots: string[] = []
  for (const key of [...categoryOf.keys()].sort((a, b) => a.length - b.length || a.localeCompare(b))) {
    const root = roots.find((r) => startsStore(r, key) && categoryOf.get(r) === categoryOf.get(key))
    if (root === undefined) roots.push(key)
    rootOf.set(key, root ?? key)
  }

  const namesOf = new Map<string, string[]>()
  for (const [name, key] of keyOf) {
    const root = rootOf.get(key)!
    const spellings = namesOf.get(root)
    if (spellings) spellings.push(name)
    else namesOf.set(root, [name])
  }
  const groups = new Map<string, StoreGroup>()
  for (const [root, spellings] of namesOf) {
    const [name] = [...spellings].sort((a, b) =>
      counts.get(b)! - counts.get(a)! || a.length - b.length || a.localeCompare(b))
    const keys = [root, ...new Set(spellings.map((s) => keyOf.get(s)!).filter((key) => key !== root))]
    const group = { name, keys }
    for (const spelling of spellings) groups.set(spelling, group)
  }
  return groups
}
