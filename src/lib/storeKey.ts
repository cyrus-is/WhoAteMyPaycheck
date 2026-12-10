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

/**
 * Each store name's store, by name: names with the same key are one store, and so are names whose
 * keys start with a shorter one's, as startsStore has it. `names` holds a name for each row, so a
 * store is named by its most used spelling.
 */
export function groupStores(names: string[]): Map<string, StoreGroup> {
  const counts = new Map<string, number>()
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1)
  const keyOf = new Map([...counts.keys()].map((name) => [name, storeKey(name)]))

  // The shortest keys first, so each key goes to the shortest one it starts with: the store's first
  const rootOf = new Map<string, string>()
  const roots: string[] = []
  for (const key of [...new Set(keyOf.values())].sort((a, b) => a.length - b.length || a.localeCompare(b))) {
    const root = roots.find((r) => startsStore(r, key))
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
