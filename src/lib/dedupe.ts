import type { LoadedFile, Transaction } from './types'
import { localIso } from './spending'

/**
 * Two files are exports of the same account when they share a header row and, where their dates
 * overlap, the rows match: at least MIN_MATCHED of them, at least this share of the smaller side's
 * rows, and at least LARGER_SHARE of the larger side's. A join hides the later file's matching
 * rows, so one matching row is not proof: it may be the one real row that would be hidden. Two
 * cards from the same bank share a header row but few identical rows.
 */
const SMALLER_SHARE = 0.8
const LARGER_SHARE = 0.5
const MIN_MATCHED = 2

/**
 * A row's identity across exports of one account: its date, direction, amount in cents,
 * description (whitespace collapsed, case ignored), and the export's identity columns when it has
 * them (a posting date, a running balance, a reference number, the card: Transaction.identity).
 * The raw description, not the canonical merchant, so CHECK #1234 and CHECK #1235 stay apart.
 */
export function rowKey(tx: Transaction): string {
  const text = tx.description.trim().replace(/\s+/g, ' ').toUpperCase()
  return `${localIso(tx.date)}|${tx.type}|${Math.round(tx.amount * 100)}|${text}|${tx.identity ?? ''}`
}

export interface Dedupe {
  /** Each file's account, by file id: the name of the earliest-loaded export of that account. */
  accountOf: Map<string, string>
  /** Rows an earlier-loaded export of the same account already holds: row id to that row's id. */
  duplicates: Map<string, string>
}

interface FileRows {
  file: LoadedFile
  headers: string
  /** Each row's day ("YYYY-MM-DD") and rowKey, in file order */
  rows: { id: string; day: string; key: string }[]
  first: string
  last: string
}

function fileRows(file: LoadedFile): FileRows {
  const rows = file.transactions.map((tx) => ({ id: tx.id, day: localIso(tx.date), key: rowKey(tx) }))
  let first = '￿'
  let last = ''
  for (const { day } of rows) {
    if (day < first) first = day
    if (day > last) last = day
  }
  return { file, headers: file.rawHeaders.join('\u0000'), rows, first, last }
}

/** How many rows of each key are dated from `from` to `to`. */
function keyCounts(rows: FileRows['rows'], from: string, to: string): Map<string, number> {
  const counts = new Map<string, number>()
  for (const { day, key } of rows) {
    if (day >= from && day <= to) counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}

function sameAccount(a: FileRows, b: FileRows): boolean {
  if (a.headers !== b.headers) return false
  const from = a.first > b.first ? a.first : b.first
  const to = a.last < b.last ? a.last : b.last
  if (from > to) return false
  const ca = keyCounts(a.rows, from, to)
  const cb = keyCounts(b.rows, from, to)
  const total = (counts: Map<string, number>) => [...counts.values()].reduce((s, n) => s + n, 0)
  let matched = 0
  for (const [key, n] of ca) matched += Math.min(n, cb.get(key) ?? 0)
  const [na, nb] = [total(ca), total(cb)]
  return matched >= MIN_MATCHED &&
    matched >= SMALLER_SHARE * Math.min(na, nb) &&
    matched >= LARGER_SHARE * Math.max(na, nb)
}

/**
 * Group loaded files into accounts, and find the rows an earlier export of the same account
 * already holds (overlapping exports, the same export dropped twice, or a joint account exported
 * by each holder).
 *
 * Within an account, files count in load order: a later file's rows of a key beyond what earlier
 * files already hold are new, the rest are duplicates of the earlier rows. Identical rows within
 * one file (two coffees the same day, in an export without a balance column) all count.
 */
export function findDuplicates(files: LoadedFile[]): Dedupe {
  const all = files.map(fileRows)

  // Union-find over files, each account rooted at its earliest-loaded file
  const root = files.map((_, i) => i)
  const find = (i: number): number => {
    while (root[i] !== i) i = root[i] = root[root[i]]
    return i
  }
  for (let i = 0; i < all.length; i++) {
    if (all[i].rows.length === 0) continue
    for (let j = i + 1; j < all.length; j++) {
      if (all[j].rows.length === 0 || !sameAccount(all[i], all[j])) continue
      const [a, b] = [find(i), find(j)]
      if (a !== b) root[Math.max(a, b)] = Math.min(a, b)
    }
  }

  const accountOf = new Map<string, string>()
  const duplicates = new Map<string, string>()
  // Per account, the ids of the rows it already holds, by key
  const held = new Map<number, Map<string, string[]>>()
  all.forEach(({ file, rows }, i) => {
    const account = find(i)
    accountOf.set(file.id, files[account].name)
    const earlier = held.get(account) ?? new Map<string, string[]>()
    const mine = new Map<string, string[]>()
    for (const { id, key } of rows) {
      const ids = mine.get(key) ?? []
      ids.push(id)
      mine.set(key, ids)
      const twin = earlier.get(key)?.[ids.length - 1]
      if (twin) duplicates.set(id, twin)
    }
    for (const [key, ids] of mine) {
      const kept = earlier.get(key) ?? []
      earlier.set(key, kept.length >= ids.length ? kept : [...kept, ...ids.slice(kept.length)])
    }
    held.set(account, earlier)
  })
  return { accountOf, duplicates }
}

/**
 * Each duplicate row with its twin's classification (the twin's own, when it is held as a
 * transfer), so that if the twin's export is removed the row counts as its twin did. A duplicate
 * itself is never held as a transfer.
 */
export function mirrorDuplicates(files: LoadedFile[]): LoadedFile[] {
  const byId = new Map(files.flatMap((f) => f.transactions).map((tx) => [tx.id, tx]))
  return files.map((file) => ({
    ...file,
    transactions: file.transactions.map((tx) => {
      const twin = tx.duplicateOf ? byId.get(tx.duplicateOf) : undefined
      if (!twin) return tx
      const { category, subcategory, source } = twin.beforeTransfer ?? twin
      if (tx.category === category && tx.subcategory === subcategory && tx.source === source && !tx.beforeTransfer) return tx
      const next: Transaction = { ...tx, category, subcategory }
      if (source) next.source = source
      else delete next.source
      delete next.beforeTransfer
      return next
    }),
  }))
}

/** Whether two loaded files are the same export: the same header row and the same rows, in order. */
export function sameExport(a: LoadedFile, b: LoadedFile): boolean {
  if (a.rawHeaders.join('\u0000') !== b.rawHeaders.join('\u0000')) return false
  if (a.transactions.length !== b.transactions.length || (a.skippedRows ?? 0) !== (b.skippedRows ?? 0)) return false
  if (JSON.stringify(a.rawRows ?? []) !== JSON.stringify(b.rawRows ?? [])) return false
  return a.transactions.every((tx, i) => rowKey(tx) === rowKey(b.transactions[i]))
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
