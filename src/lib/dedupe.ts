import type { LoadedFile, Transaction } from './types'
import { localIso } from './spending'

/**
 * Two files are exports of the same account when they share a header row and, where their dates
 * overlap, the rows match: at least MIN_MATCHED of them with equal identity values (or agreeing
 * through a pending row's blank, when the files' running balances meet), at least this share of the smaller side's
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
  return `${baseKey(tx)}|${(tx.identity ?? []).join('|')}`
}

/** A row's key without its identity columns: its date, direction, amount in cents and description. */
export function baseKey(tx: Transaction): string {
  const text = tx.description.trim().replace(/\s+/g, ' ').toUpperCase()
  return `${localIso(tx.date)}|${tx.type}|${Math.round(tx.amount * 100)}|${text}`
}

interface Row {
  id: string
  /** "YYYY-MM-DD" */
  day: string
  base: string
  identity: string[]
  /** Whose card the row is on (Transaction.holder), when the export says */
  holder?: string
  /** The running balance after the row, in cents, when shown */
  balance?: number
  /** The row's signed amount in cents: money in positive */
  change: number
}

const positions = (a: string[], b: string[]) => [...Array(Math.max(a.length, b.length)).keys()]

const sameValues = (a: string[], b: string[]) => positions(a, b).every((i) => (a[i] ?? '') === (b[i] ?? ''))

/** Identity values that agree wherever both rows have one: a blank is a value not known yet (a pending row's balance). */
const agreeingValues = (a: string[], b: string[]) => positions(a, b).every((i) => !a[i] || !b[i] || a[i] === b[i])

/**
 * Pair rows of `later` one-to-one with rows of `earlier` that share their base key: those with
 * equal identity values on the same card first, so two cardholders' identical rows each pair with
 * their own; then those with equal identity values; then those whose values agree wherever both have
 * one. Later row to earlier row by id, and the later rows paired by equal values. The card only
 * orders the pairing: a row whose card reads differently in another download (blank while pending,
 * or a replaced card's number) still pairs, as it did before the card was known.
 */
function pairRows(later: Row[], earlier: Row[]): { pairs: Map<string, string>; exact: Set<string> } {
  const byBase = new Map<string, Row[]>()
  for (const row of earlier) byBase.set(row.base, [...(byBase.get(row.base) ?? []), row])
  const pairs = new Map<string, string>()
  const used = new Set<string>()
  const exact = new Set<string>()
  const passes: { fits: (a: Row, b: Row) => boolean; exact: boolean }[] = [
    { fits: (a, b) => a.holder === b.holder && sameValues(a.identity, b.identity), exact: true },
    { fits: (a, b) => sameValues(a.identity, b.identity), exact: true },
    { fits: (a, b) => agreeingValues(a.identity, b.identity), exact: false },
  ]
  for (const { fits, exact: isExact } of passes) {
    for (const row of later) {
      if (pairs.has(row.id)) continue
      const twin = byBase.get(row.base)?.find((e) => !used.has(e.id) && fits(row, e))
      if (!twin) continue
      pairs.set(row.id, twin.id)
      used.add(twin.id)
      if (isExact) exact.add(row.id)
    }
  }
  return { pairs, exact }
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
  /** In file order */
  rows: Row[]
  first: string
  last: string
  /** The balances shown on the file's latest day that shows one, in cents */
  lastBalances: Set<number>
}

function fileRows(file: LoadedFile): FileRows {
  const rows: Row[] = file.transactions.map((tx) => ({
    id: tx.id,
    day: localIso(tx.date),
    base: baseKey(tx),
    identity: tx.identity ?? [],
    ...(tx.holder ? { holder: tx.holder } : {}),
    ...(tx.balanceCents !== undefined ? { balance: tx.balanceCents } : {}),
    change: Math.round(tx.amount * 100) * (tx.type === 'credit' ? 1 : -1),
  }))
  let first = '￿'
  let last = ''
  for (const { day } of rows) {
    if (day < first) first = day
    if (day > last) last = day
  }
  const shown = rows.filter((r) => r.balance !== undefined)
  const lastShown = shown.reduce((at, r) => (r.day > at ? r.day : at), '')
  const lastBalances = new Set(shown.filter((r) => r.day === lastShown).map((r) => r.balance as number))
  return { file, headers: file.rawHeaders.join('\u0000'), rows, first, last, lastBalances }
}

/**
 * Whether one file's last shown balance is where the other's overlapping rows start or pass: the
 * balance before or after one of them (either way, for a balance owed). Only that junction, not
 * every balance of both files: unrelated accounts pass through the same amounts over a year.
 */
function balancesMeet(earlier: FileRows, overlapping: Row[]): boolean {
  return overlapping.some(
    (r) => r.balance !== undefined && [r.balance, r.balance - r.change, r.balance + r.change].some((c) => earlier.lastBalances.has(c)),
  )
}

function sameAccount(a: FileRows, b: FileRows): boolean {
  if (a.headers !== b.headers) return false
  const from = a.first > b.first ? a.first : b.first
  const to = a.last < b.last ? a.last : b.last
  if (from > to) return false
  const within = (rows: Row[]) => rows.filter(({ day }) => day >= from && day <= to)
  const [wa, wb] = [within(a.rows), within(b.rows)]
  // Rows whose identity agrees only through a blank count toward the shares, but toward the evidence
  // of MIN_MATCHED rows only when the balances connect: two accounts' identical purchases, pending
  // on one side, don't join them, while a re-download whose overlap was all pending still does
  const { pairs, exact } = pairRows(wb, wa)
  const meet = () => balancesMeet(a, wb) || balancesMeet(b, wa)
  const evidence = exact.size + (exact.size < MIN_MATCHED && meet() ? pairs.size - exact.size : 0)
  const matched = pairs.size
  const [na, nb] = [wa.length, wb.length]
  return evidence >= MIN_MATCHED &&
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
  // Per account, the rows it already holds: one per real transaction seen so far
  const held = new Map<number, Row[]>()
  all.forEach(({ file, rows }, i) => {
    const account = find(i)
    accountOf.set(file.id, files[account].name)
    const earlier = held.get(account) ?? []
    const { pairs } = pairRows(rows, earlier)
    for (const [id, twin] of pairs) duplicates.set(id, twin)
    held.set(account, [...earlier, ...rows.filter((r) => !pairs.has(r.id))])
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
