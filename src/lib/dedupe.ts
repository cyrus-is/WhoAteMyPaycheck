import type { LoadedFile, Transaction } from './types'
import { localIso } from './spending'

/**
 * Two files are exports of the same account when they share a header row and, where their dates
 * overlap, at least this share of the smaller side's rows match the other's. Two cards from the
 * same bank share a header row but few identical rows.
 */
const SAME_ACCOUNT_SHARE = 0.8

/**
 * A row's identity across exports of one account: its date, direction, amount in cents, and
 * description (whitespace collapsed, case ignored). The raw description, not the canonical
 * merchant, so CHECK #1234 and CHECK #1235 stay apart.
 */
export function rowKey(tx: Transaction): string {
  const text = tx.description.trim().replace(/\s+/g, ' ').toUpperCase()
  return `${localIso(tx.date)}|${tx.type}|${Math.round(tx.amount * 100)}|${text}`
}

export interface Dedupe {
  /** Each file's account, by file id: the name of the earliest-loaded export of that account. */
  accountOf: Map<string, string>
  /** Ids of rows that an earlier-loaded export of the same account already holds. */
  duplicates: Set<string>
}

interface FileRows {
  file: LoadedFile
  headers: string
  first: string
  last: string
}

/** How many rows of each key, counting only rows dated from `from` to `to`. */
function keyCounts(transactions: Transaction[], from = '', to = '￿'): Map<string, number> {
  const counts = new Map<string, number>()
  for (const tx of transactions) {
    const day = localIso(tx.date)
    if (day < from || day > to) continue
    const key = rowKey(tx)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}

function sameAccount(a: FileRows, b: FileRows): boolean {
  if (a.headers !== b.headers) return false
  const from = a.first > b.first ? a.first : b.first
  const to = a.last < b.last ? a.last : b.last
  if (from > to) return false
  const ca = keyCounts(a.file.transactions, from, to)
  const cb = keyCounts(b.file.transactions, from, to)
  const total = (counts: Map<string, number>) => [...counts.values()].reduce((s, n) => s + n, 0)
  let matched = 0
  for (const [key, n] of ca) matched += Math.min(n, cb.get(key) ?? 0)
  return matched > 0 && matched >= SAME_ACCOUNT_SHARE * Math.min(total(ca), total(cb))
}

/**
 * Group loaded files into accounts, and find the rows an earlier export of the same account
 * already holds (overlapping exports, the same export dropped twice, or a joint account exported
 * by each holder).
 *
 * Within an account, files count in load order: a later file's rows of a key beyond what earlier
 * files already hold are new, the rest are duplicates. Identical rows within one file (two coffees
 * the same day) all count.
 */
export function findDuplicates(files: LoadedFile[]): Dedupe {
  const rows: FileRows[] = files.map((file) => {
    let first = '￿'
    let last = ''
    for (const tx of file.transactions) {
      const day = localIso(tx.date)
      if (day < first) first = day
      if (day > last) last = day
    }
    return { file, headers: file.rawHeaders.join('\u0000'), first, last }
  })

  // Union-find over files, each account rooted at its earliest-loaded file
  const root = files.map((_, i) => i)
  const find = (i: number): number => {
    while (root[i] !== i) i = root[i] = root[root[i]]
    return i
  }
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].file.transactions.length === 0) continue
    for (let j = i + 1; j < rows.length; j++) {
      if (rows[j].file.transactions.length === 0 || !sameAccount(rows[i], rows[j])) continue
      const [a, b] = [find(i), find(j)]
      if (a !== b) root[Math.max(a, b)] = Math.min(a, b)
    }
  }

  const accountOf = new Map<string, string>()
  const duplicates = new Set<string>()
  const held = new Map<number, Map<string, number>>()
  files.forEach((file, i) => {
    const account = find(i)
    accountOf.set(file.id, files[account].name)
    const earlier = held.get(account) ?? new Map<string, number>()
    const seen = new Map<string, number>()
    for (const tx of file.transactions) {
      const key = rowKey(tx)
      const n = (seen.get(key) ?? 0) + 1
      seen.set(key, n)
      if (n <= (earlier.get(key) ?? 0)) duplicates.add(tx.id)
    }
    for (const [key, n] of seen) earlier.set(key, Math.max(n, earlier.get(key) ?? 0))
    held.set(account, earlier)
  })
  return { accountOf, duplicates }
}

/** A name not in `taken`: "Activity.csv", then "Activity (2).csv", "Activity (3).csv", … */
export function uniqueName(name: string, taken: Set<string>): string {
  if (!taken.has(name)) return name
  const dot = name.lastIndexOf('.')
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, '']
  for (let n = 2; ; n++) {
    const candidate = `${stem} (${n})${ext}`
    if (!taken.has(candidate)) return candidate
  }
}
