import type { Transaction } from './types'
import { defaultCategory } from './classification'

/** Detected column mapping for a CSV file */
export interface ColumnMapping {
  date: string
  description: string
  /** Single signed amount column (positive = debit, negative = credit, or vice versa) */
  amount?: string
  /** Separate debit column (positive = money out) */
  debit?: string
  /** Separate credit column (positive = money in) */
  credit?: string
  /** A column whose exact words (Debit/Credit, DR/CR, Withdrawal/Deposit) give each row's direction,
   *  when the amount column has no sign */
  type?: string
  /** A column with each row's state: declined, reverted or failed rows are left out */
  status?: string
  /** Optional bank-provided category column (e.g. Chase's or Monzo's "Category") */
  category?: string
  /** If true, positive in `amount` means credit (income). Default: false (positive = debit) */
  positiveIsCredit?: boolean
  /** Detected slash-date order for this file. 'dmy' = DD/MM/YYYY, 'mdy' = MM/DD/YYYY (default) */
  dateOrder?: 'mdy' | 'dmy'
  /** Columns that tell two otherwise identical rows apart (IDENTITY_PATTERNS), if any */
  identity?: string[]
}

/**
 * Column name patterns for each field, ranked: the first pattern that any header matches wins, so
 * a file's best column is chosen wherever it sits in the header row (a checking export's leading
 * "Details" column holds DEBIT or CREDIT, not the description).
 */
const DATE_PATTERNS = [
  /^date$/i, /^(transaction|trans|txn)[\s._-]*date$/i,
  /^(activity|trade|purchase|started|value|booking|run)[\s._-]*date$/i,
  /^date[\s._-]*posted$/i, /^(posted|posting|post)[\s._-]*date$/i,
  /^(completed|process|processed|clearing|settlement|settle)[\s._-]*date$/i,
  /^date[\s._-]*\(.*\)$/i,
]
/** A merchant's name first, when an export has one beside its raw description */
const DESC_PATTERNS = [
  /^(name|merchant([\s._-]*name)?|payee([\s._-]*name)?|counter[\s._-]*party)$/i,
  /^(transaction[\s._-]*)?description$/i,
  /^(original[\s._-]*description|appears on your statement as)$/i,
  /^(details|transaction[\s._-]*details|narrative)$/i,
  /^memo$/i, /^reference$/i,
]
const AMOUNT_PATTERNS = [
  /^((transaction|trans)[\s._-]*)?amount([\s._-]*\(.*\))?$/i,
]
const DEBIT_PATTERNS = [
  /^(debit|withdrawal)s?([\s._-]*amount)?([\s._-]*\(.*\))?$/i, /^money[\s._-]*out([\s._-]*\(.*\))?$/i,
  /^paid[\s._-]*out\b/i, /^payment$/i,
]
const CREDIT_PATTERNS = [
  /^(credit|deposit)s?([\s._-]*amount)?([\s._-]*\(.*\))?$/i, /^money[\s._-]*in([\s._-]*\(.*\))?$/i,
  /^paid[\s._-]*in\b/i,
]
const CATEGORY_PATTERNS = [
  /^category$/i, /^transaction.?category$/i, /^spending.?category$/i,
]
/** A column naming each row's kind: Debit/Credit, ACH_DEBIT, Sale, Deposit, … */
const TYPE_HEADER = /^(((transaction|trans)[\s._-]*)?(type|code)|details|(debit|dr)[\s/]*(credit|cr)|(credit|cr)[\s/]*(debit|dr)|(debit|credit)[\s._-]*indicator)$/i
/** A column with each row's state, whose declined or reverted rows never moved money */
const STATUS_HEADER = /^((transaction|trans)[\s._-]*)?(status|state)$/i
const VOID_STATUS = /^(declined|reverted|failed|cancell?ed|rejected|void(ed)?)$/i
/**
 * Columns, beside the ones mapped, that tell two otherwise identical rows apart: another date (the
 * posting date beside the transaction date), a running balance, a reference or transaction number,
 * the card or the account. Two coffees the same day differ in balance; a ride posted the next day
 * differs in posting date. lib/dedupe.ts keys rows on them, so overlapping exports of one account
 * count a row once without merging two real ones.
 */
const IDENTITY_PATTERNS = [
  /(^|[^p])date$/i, /\b(balance|bal\.?)([\s._-]*\(.*\))?$/i,
  /^ref(erence)?\.?\s*(no\.?|number|#)?$/i, /^(transaction|trans|txn)\.?\s*(id|no\.?|number|#|ref(erence)?)$/i,
  /^confirmation\s*(no\.?|number|#)?$/i, /^check\s*(no\.?|number|#)$/i,
  /^card\s*(no\.?|number|member)$/i, /^account\s*(#|no\.?|number)?$/i, /^purchased\s*by$/i,
]

function matchesAny(col: string, patterns: RegExp[]): boolean {
  return patterns.some((p) => p.test(col))
}

/** The header the highest-ranked pattern matches, if any. */
function pick(headers: string[], patterns: RegExp[]): string | undefined {
  for (const pattern of patterns) {
    const hit = headers.find((h) => pattern.test(h.trim()))
    if (hit !== undefined) return hit
  }
  return undefined
}

/**
 * The index of a CSV's header row: the first of its leading rows that names a date column and a
 * description column, or -1. Some exports put an account summary or a title above it.
 */
export function findHeaderRow(rows: string[][], limit = 30): number {
  return rows.slice(0, limit).findIndex((cells) => Boolean(pick(cells, DATE_PATTERNS) && pick(cells, DESC_PATTERNS)))
}

/**
 * Column names for an export with no header row (some banks' checking exports), by what the
 * columns hold: "Date" for the first column of dates, "Amount" for the first column of amounts,
 * "Description" for the column with the longest text; null unless all three are found.
 */
export function headerlessColumns(rows: string[][]): string[] | null {
  const sample = rows.slice(0, 50)
  const width = Math.max(0, ...sample.map((r) => r.length))
  const filled = (i: number) => sample.map((r) => (r[i] ?? '').trim()).filter(Boolean)
  const all = (i: number, test: (v: string) => boolean) => {
    const values = filled(i)
    return values.length >= sample.length * 0.8 && values.every(test)
  }
  const isDate = (v: string) => {
    try {
      parseDate(v)
      return true
    } catch {
      return false
    }
  }
  const columns = [...Array(width).keys()]
  const date = columns.find((i) => all(i, isDate))
  const amount = columns.find((i) => i !== date && all(i, (v) => !Number.isNaN(parseAmountCell(v)?.value ?? NaN)))
  const textLength = (i: number) => filled(i).reduce((n, v) => n + v.length, 0)
  const description = columns
    .filter((i) => i !== date && i !== amount && filled(i).some((v) => /[A-Za-z]{2}/.test(v)))
    .sort((a, b) => textLength(b) - textLength(a))[0]
  if (date === undefined || amount === undefined || description === undefined) return null
  return columns.map((i) => (i === date ? 'Date' : i === amount ? 'Amount' : i === description ? 'Description' : `Column ${i + 1}`))
}

/**
 * Sniff the date order (MM/DD vs DD/MM) from a file's date strings.
 * If any first-token value is > 12, it must be a day → DD/MM order.
 * If ambiguous (all values ≤ 12), default to MM/DD (US).
 */
export function detectDateOrder(dateStrings: string[]): 'mdy' | 'dmy' {
  const SLASH_RE = /^(\d{1,2})[/.-](\d{1,2})[/.-]/

  for (const s of dateStrings) {
    const m = s.trim().match(SLASH_RE)
    if (!m) continue
    const first = parseInt(m[1])
    const second = parseInt(m[2])
    if (first > 12) return 'dmy'   // unambiguous: first token can only be a day
    if (second > 12) return 'mdy'  // unambiguous: second token can only be a day
  }

  return 'mdy' // ambiguous — default to US format
}

type Direction = 'debit' | 'credit'

/** A row's direction from a column of exact words (Debit/Credit, DR/CR, Withdrawal/Deposit). */
function directionOf(value: string): Direction | undefined {
  const v = value.trim()
  if (/^(debit|dr|withdrawal)$/i.test(v)) return 'debit'
  if (/^(credit|cr|deposit)$/i.test(v)) return 'credit'
  return undefined
}

/** A row's likely direction from its kind (ACH_DEBIT, Sale, Return, …), for guessing a file's sign convention. */
function kindOf(value: string): Direction | undefined {
  const words = value.trim().split(/[\s_/-]+/)
  const debit = words.some((w) => /^(debit|dr|withdrawal|sale|purchase|charge|fee|buy)$/i.test(w))
  const credit = words.some((w) => /^(credit|cr|deposit|refund|return|sell)$/i.test(w))
  return debit === credit ? undefined : debit ? 'debit' : 'credit'
}

/**
 * Descriptions that are money in whatever a file's sign convention: a card payment received. Not
 * pay or deposits: a card can be charged a "PAYROLL SERVICE FEE" or a "HOTEL DEPOSIT", and one
 * vote can decide a file.
 */
const MONEY_IN = /PAYMENT\s*-?\s*THANK\s*YOU|PAYMENT\s+RECEIVED/i

/**
 * Whether a positive amount is money in, for a single signed amount column. Rows whose kind or
 * description shows their direction vote, and a clear majority decides: a lightly used card (one
 * charge and one payment a month) has no majority of either sign, but its payments say "PAYMENT
 * THANK YOU". Without a clear vote, a file of mostly negative amounts is the card convention where
 * a charge is negative.
 */
function guessPositiveIsCredit(
  rows: Record<string, string>[], amountCol: string, descCol: string, kindCols: string[],
): boolean {
  let positiveIsCredit = 0
  let positiveIsDebit = 0
  let negatives = 0
  let positives = 0
  for (const row of rows) {
    const value = parseAmountCell(row[amountCol] ?? '')?.value ?? NaN
    if (Number.isNaN(value) || value === 0) continue
    if (value < 0) negatives++
    else positives++
    const kinds = kindCols.map((col) => kindOf(row[col] ?? '')).filter(Boolean)
    const direction = kinds.length > 0 ? kinds[0] : MONEY_IN.test(row[descCol] ?? '') ? 'credit' : undefined
    if (!direction) continue
    if ((direction === 'credit') === (value > 0)) positiveIsCredit++
    else positiveIsDebit++
  }
  if (positiveIsCredit >= 2 * positiveIsDebit && positiveIsCredit > 0) return true
  if (positiveIsDebit >= 2 * positiveIsCredit && positiveIsDebit > 0) return false
  return negatives + positives >= 5 && negatives > positives * 2
}

/** Detect the column mapping from CSV headers and rows */
export function detectFormat(
  headers: string[],
  rows: Record<string, string>[],
): ColumnMapping {
  const dateCol = pick(headers, DATE_PATTERNS)
  const descCol = pick(headers, DESC_PATTERNS)
  const amountCol = pick(headers, AMOUNT_PATTERNS)
  const debitCol = pick(headers, DEBIT_PATTERNS)
  const creditCol = pick(headers, CREDIT_PATTERNS)
  const categoryCol = pick(headers, CATEGORY_PATTERNS)

  if (!dateCol) throw new Error(`Could not detect date column. Headers: ${headers.join(', ')}`)
  if (!descCol) throw new Error(`Could not detect description column. Headers: ${headers.join(', ')}`)

  // Detect slash-date order from every date in the file: a DD/MM file's first weeks may all be ≤ 12
  const dateOrder = detectDateOrder(rows.map((r) => r[dateCol] ?? '').filter(Boolean))

  const mapping: ColumnMapping = { date: dateCol, description: descCol, dateOrder }
  if (categoryCol) mapping.category = categoryCol
  const mapped = new Set([dateCol, descCol, amountCol, debitCol, creditCol, categoryCol])
  const unmapped = headers.filter((h) => !mapped.has(h))
  const status = unmapped.find((h) => STATUS_HEADER.test(h.trim()))
  if (status) mapping.status = status
  const identity = unmapped.filter((h) => h !== status && matchesAny(h.trim(), IDENTITY_PATTERNS))
  if (identity.length > 0) mapping.identity = identity

  // Prefer explicit debit/credit split over a single signed amount column —
  // the split is unambiguous and avoids sign-convention guessing.
  if (debitCol || creditCol) {
    if (debitCol) mapping.debit = debitCol
    if (creditCol) mapping.credit = creditCol
  } else if (amountCol) {
    mapping.amount = amountCol
    // An amount column with no sign, beside a column of Debit/Credit words: each row's word decides
    const unsigned = rows.every((r) => !((parseAmountCell(r[amountCol] ?? '')?.value ?? 0) < 0))
    const direction = unsigned
      ? unmapped.find((h) => {
          const values = rows.map((r) => (r[h] ?? '').trim()).filter(Boolean)
          return values.length > 0 && values.filter((v) => directionOf(v)).length >= values.length * 0.8
        })
      : undefined
    if (direction) mapping.type = direction
    const kindCols = unmapped.filter((h) => TYPE_HEADER.test(h.trim()))
    mapping.positiveIsCredit = guessPositiveIsCredit(rows, amountCol, descCol, kindCols)
  }

  return mapping
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  january: 1, february: 2, march: 3, april: 4, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
}

/** A local date, or an error if the parts don't name a real day (month 13, February 30). */
function validDate(raw: string, year: number, month: number | undefined, day: number): Date {
  const d = new Date(year, (month ?? 0) - 1, day)
  if (!month || d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    throw new Error(`Cannot parse date: "${raw}"`)
  }
  return d
}

/** Parse a date string into a Date object. dateOrder controls MM/DD vs DD/MM for numeric dates. */
export function parseDate(raw: string, dateOrder: 'mdy' | 'dmy' = 'mdy'): Date {
  const s = raw.trim()
  const fullYear = (y: string) => (y.length === 2 ? parseInt(y) + 2000 : parseInt(y))
  let m: RegExpMatchArray | null

  // Year first: 2024-01-15 (a time may follow), 2024/1/15, 2024.01.15, 20240115 — as local time
  if ((m = s.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})(?!\d)/) ?? s.match(/^(\d{4})(\d{2})(\d{2})$/))) {
    return validDate(raw, parseInt(m[1]), parseInt(m[2]), parseInt(m[3]))
  }

  // Numeric day and month: MM/DD/YYYY, DD/MM/YYYY, DD.MM.YYYY, MM-DD-YY — order from dateOrder
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/))) {
    const [a, b] = [parseInt(m[1]), parseInt(m[2])]
    return dateOrder === 'dmy' ? validDate(raw, fullYear(m[3]), b, a) : validDate(raw, fullYear(m[3]), a, b)
  }

  // Month by name, then day: "Jan 15, 2024", "January 15 2024". Parsed here to avoid
  // locale-dependent new Date(s) behaviour
  if ((m = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})(?!\d)/))) {
    return validDate(raw, parseInt(m[3]), MONTHS[m[1].toLowerCase()], parseInt(m[2]))
  }

  // Day, then month by name: "15 Jan 2024", "15-Jan-2024", "15-Jan-24"
  if ((m = s.match(/^(\d{1,2})[\s-]([A-Za-z]{3,9})\.?[\s,-]+(\d{4}|\d{2})(?!\d)/))) {
    return validDate(raw, fullYear(m[3]), MONTHS[m[2].toLowerCase()], parseInt(m[1]))
  }

  throw new Error(`Cannot parse date: "${raw}"`)
}

interface AmountCell {
  /** Signed as written; NaN when the cell holds no number */
  value: number
  /** A CR or DR written after the number, which states the row's direction */
  marker?: Direction
}

/**
 * Read an amount cell, or null when it is blank. Negative when written so in any of the ways banks
 * write it: -12.34, $-12.34, -$12.34, (12.34), $(12.34), 12.34-, or with a Unicode minus. A
 * trailing CR or DR is read as the row's direction. A comma followed by one or two digits at the
 * end is a decimal comma (12,34 or 1.234,56).
 */
export function parseAmountCell(raw: string): AmountCell | null {
  let s = raw.trim().replace(/−/g, '-')
  if (!s) return null
  let marker: Direction | undefined
  const suffix = s.match(/\s*\b(CR|DR)\.?$/i)
  if (suffix?.index !== undefined) {
    marker = suffix[1].toUpperCase() === 'CR' ? 'credit' : 'debit'
    s = s.slice(0, suffix.index)
  }
  const negative = /\(.*\)/.test(s) || /^[^\d]*-/.test(s) || /-\s*$/.test(s)
  let digits = s.replace(/[$€£¥()+\-\s]|USD|GBP|EUR|CAD|AUD/gi, '')
  if (!/^[\d.,]*\d[\d.,]*$/.test(digits)) return { value: NaN }
  if (/^\d{1,3}(\.\d{3})*,\d{1,2}$/.test(digits) || /^\d+,\d{1,2}$/.test(digits)) {
    digits = digits.replace(/\./g, '').replace(',', '.')
  } else {
    digits = digits.replace(/,/g, '')
  }
  const n = parseFloat(digits)
  return { value: negative ? -n : n, ...(marker ? { marker } : {}) }
}

/**
 * An identity column's value in one spelling, whatever program last saved the file: a date as
 * YYYY-MM-DD (Excel re-saves 03/03/2024 as 3/3/2024), a balance in cents (1,234.50 and 1234.5
 * alike), anything else trimmed, spacing collapsed, in capitals.
 */
function identityValue(col: string, raw: string, dateOrder: 'mdy' | 'dmy'): string {
  const s = raw.trim()
  if (!s) return ''
  if (/date$/i.test(col.trim())) {
    try {
      const d = parseDate(s, dateOrder)
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    } catch {
      // Not a date this parser reads: kept as text
    }
  }
  const balance = /\b(balance|bal\.?)([\s._-]*\(.*\))?$/i.test(col.trim()) ? parseAmountCell(s)?.value ?? NaN : NaN
  if (!Number.isNaN(balance)) return String(Math.round(balance * 100))
  return s.replace(/\s+/g, ' ').toUpperCase()
}

let txCounter = 0

/** Normalize raw CSV rows into Transactions using the detected format */
export function parseTransactions(
  sourceFile: string,
  rows: Record<string, string>[],
  mapping: ColumnMapping,
): { transactions: Transaction[]; skippedRows: number } {
  const transactions: Transaction[] = []
  const dateOrder = mapping.dateOrder ?? 'mdy'
  let skippedRows = 0

  for (const row of rows) {
    const rawDate = row[mapping.date] ?? ''
    const description = (row[mapping.description] ?? '').trim()

    if (!rawDate || !description) continue
    if (mapping.status && VOID_STATUS.test((row[mapping.status] ?? '').trim())) continue

    let date: Date
    try {
      date = parseDate(rawDate, dateOrder)
    } catch {
      skippedRows++
      continue
    }

    let amount: number
    let type: 'debit' | 'credit'

    if (mapping.amount) {
      // A blank amount is a summary line (a starting balance); text that isn't a number is skipped
      const cell = parseAmountCell(row[mapping.amount] ?? '')
      if (!cell) continue
      if (Number.isNaN(cell.value)) {
        skippedRows++
        continue
      }
      const raw = cell.value
      const direction = cell.marker ?? (mapping.type ? directionOf(row[mapping.type] ?? '') : undefined)
      if (direction) {
        amount = Math.abs(raw)
        type = direction
      } else if (mapping.positiveIsCredit) {
        amount = Math.abs(raw)
        type = raw >= 0 ? 'credit' : 'debit'
      } else {
        amount = Math.abs(raw)
        type = raw < 0 ? 'credit' : 'debit'
      }
    } else if (mapping.debit !== undefined || mapping.credit !== undefined) {
      const debitRaw = mapping.debit ? (parseAmountCell(row[mapping.debit] ?? '')?.value || 0) : 0
      const creditRaw = mapping.credit ? (parseAmountCell(row[mapping.credit] ?? '')?.value || 0) : 0

      if (debitRaw !== 0) {
        amount = Math.abs(debitRaw)
        type = 'debit'
      } else if (creditRaw !== 0) {
        amount = Math.abs(creditRaw)
        type = 'credit'
      } else {
        continue
      }
    } else {
      continue
    }

    const bankCategory = mapping.category ? (row[mapping.category] ?? '').trim() : ''
    const identityValues = (mapping.identity ?? []).map((col) => identityValue(col, row[col] ?? '', dateOrder))
    const identity = identityValues.some(Boolean) ? identityValues.join('|') : ''

    transactions.push({
      id: `tx-${++txCounter}`,
      date,
      description,
      amount,
      type,
      category: defaultCategory(type),
      subcategory: '',
      sourceFile,
      ...(bankCategory ? { bankCategory } : {}),
      ...(identity ? { identity } : {}),
    })
  }

  return { transactions, skippedRows }
}
