import type { Transaction } from './types'
import { defaultCategory } from './classification'
import { newTransactionId } from './ids'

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
  /** Other description columns, in rank order, for a row whose description column is blank */
  descriptionFallbacks?: string[]
  /** A brokerage export's quantity column: a row with a quantity is a trade */
  quantity?: string
  /** A column saying whose card each row is on (HOLDER_NAME, else HOLDER_CARD) */
  holder?: string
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
/**
 * A description or a merchant's name, whichever comes first (Monzo's Name, a card's Description
 * beside its cleaned Merchant: the raw text keeps transfer wording), then a counterparty (an
 * account number in some exports).
 */
const DESC_PATTERNS = [
  /^(name|merchant([\s._-]*name)?|payee([\s._-]*name)?|(transaction[\s._-]*)?description)$/i,
  /^counter[\s._-]*party([\s._-]*name)?$/i,
  /^(original[\s._-]*description|appears on your statement as)$/i,
  /^(details|transaction[\s._-]*details|narrative)$/i,
  /^memo$/i, /^reference$/i, /^action$/i,
]
/** A description column's filler for "none", which a fallback description column replaces */
const NO_DESCRIPTION = /^(no description|n\/a|none|-+)$/i
const AMOUNT_PATTERNS = [
  /^((transaction|trans)[\s._-]*)?amount([\s._-]*\(.*\))?$/i, /^net[\s._-]*amount([\s._-]*\(.*\))?$/i,
  /^value([\s._-]*\(.*\))?$/i,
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
const TYPE_HEADER = /^(((transaction|trans)[\s._-]*)?(type|code)|details|direction|(credit|debit|cr|dr)([\s/._-]*(credit|debit|cr|dr))?([\s._-]*(indicator|flag|sign|type))?)$/i
/** A column with each row's state, whose declined or reverted rows never moved money */
const STATUS_HEADER = /^((transaction|trans)[\s._-]*)?(status|state)$/i
/** Not "Reversed": some banks keep the original row so marked and add the reversal as its own row */
const VOID_STATUS = /^(declined|reverted|failed|cancell?ed|rejected|void(ed)?)$/i
const QUANTITY_HEADER = /^(quantity|qty|shares|units)$/i
const BALANCE_HEADER = /\b(balance|bal\.?)([\s._-]*\(.*\))?$/i
/**
 * Columns, beside the ones mapped, that tell two otherwise identical rows apart: another date (the
 * posting date beside the transaction date), a running balance, a reference or transaction number,
 * the card or the account. Two coffees the same day differ in balance; a ride posted the next day
 * differs in posting date. lib/dedupe.ts keys rows on them, so overlapping exports of one account
 * count a row once without merging two real ones.
 */
const IDENTITY_PATTERNS = [
  /(^|[^p])date$/i, BALANCE_HEADER,
  /^ref(erence)?\.?\s*(no\.?|number|#)?$/i, /^(transaction|trans|txn)\.?\s*(id|no\.?|number|#|ref(erence)?)$/i,
  /^confirmation\s*(no\.?|number|#)?$/i, /^check\s*(no\.?|number|#)$/i,
  /^card\s*(no\.?|number|member)$/i, /^account\s*(#|no\.?|number)?$/i, /^purchased\s*by$/i,
]

/** A column naming whose card a row is on: an authorized user's charges on the primary's statement */
const HOLDER_NAME = /^(card\s*member|(card\s*)?member\s*name|card\s*holder(\s*name)?|name\s*on\s*card|purchased\s*by)$/i
/** A column with the card a row is on: one card per cardholder on a shared account */
const HOLDER_CARD = /^card\s*(no\.?|number|#|ending|last\s*(4|four))?$/i
/** The holder columns in the order taken: a name, then a card's number, then a bare Card column, which
 *  may hold only the card's type */
const HOLDER_COLUMNS = [HOLDER_NAME, /^card\s*(no\.?|number|#|ending|last\s*(4|four))$/i, /^card$/i]

/** Whose card a row is on, as shown: a name in capitals, or the card's last four digits; '' for none */
function holderLabel(col: string, raw: string): string {
  const value = raw.trim().replace(/\s+/g, ' ')
  if (!HOLDER_CARD.test(col.trim())) return value.toUpperCase()
  // The last run of four or more digits: "VISA 1234 EXP 08/27" is card 1234, and "1234.00" too. A
  // card column with no card number in it (a card type such as Visa) says nothing about whose
  const run = (value.match(/\d{4,}/g) ?? []).pop()
  return run ? `Card ending ${run.slice(-4)}` : ''
}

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
 * columns hold: "Date" for the first column with a date on every row, "Amount" for the one column
 * of amounts with cents or signs on every row, "Description" for the column with the longest
 * text. Null unless the layout is unambiguous: a second column of amounts (a balance, or debits
 * and credits apart) could be the amount, and the file is then reported, not guessed at.
 */
export function headerlessColumns(rows: string[][]): string[] | null {
  const sample = rows.slice(0, 50)
  const width = Math.max(0, ...sample.map((r) => r.length))
  const filled = (i: number) => sample.map((r) => (r[i] ?? '').trim()).filter(Boolean)
  const isDate = (v: string) => (['mdy', 'dmy'] as const).some((order) => {
    try {
      parseDate(v, order)
      return true
    } catch {
      return false
    }
  })
  const isAmount = (v: string) => !Number.isNaN(parseAmountCell(v)?.value ?? NaN)
  const columns = [...Array(width).keys()]
  const date = columns.find((i) => filled(i).length === sample.length && filled(i).every(isDate))
  // Columns of amounts with cents or a sign, filled or not: a reference number has neither
  const amounts = columns.filter((i) => {
    const values = filled(i)
    return i !== date && values.length > 0 && values.every(isAmount) && values.some((v) => /[.,]\d{1,2}\b|^\s*[-(]/.test(v))
  })
  const amount = amounts.length === 1 && filled(amounts[0]).length === sample.length ? amounts[0] : undefined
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

/** A row's direction from a column of exact words (Debit/Credit, DR/CR, D/C, Withdrawal/Deposit, Out/In). */
function directionOf(value: string): Direction | undefined {
  const v = value.trim()
  if (/^(debit|dr|d|withdrawal|out)$/i.test(v)) return 'debit'
  if (/^(credit|cr|c|deposit|in)$/i.test(v)) return 'credit'
  return undefined
}

/** A row's likely direction from its kind (ACH_DEBIT, Sale, Return, …), for guessing a file's sign convention. */
function kindOf(value: string): Direction | undefined {
  // "Credit Card Payment" pays a card from checking; "DEBIT_CARD" is a purchase either way
  const words = value.trim().replace(/\b(credit|debit)[\s_-]*card\b/gi, ' ').split(/[\s_/-]+/)
  const debit = words.some((w) => /^(debit|dr|withdrawal|sale|purchase|charge|fee|buy)$/i.test(w))
  const credit = words.some((w) => /^(credit|cr|deposit|refund|return|reversal|reversed|rebate|cashback|sell)$/i.test(w))
  return debit === credit ? undefined : debit ? 'debit' : 'credit'
}

/**
 * Descriptions that are money in whatever a file's sign convention: a card payment received
 * ("AUTOMATIC PAYMENT - THANK" when cut short). Not
 * pay or deposits: a card can be charged a "PAYROLL SERVICE FEE" or a "HOTEL DEPOSIT", and one
 * vote can decide a file.
 */
const MONEY_IN = /PAYMENT[\s,\-\u2013\u2014]*THANK|PAYMENT\s+RECEIVED|THANK\s*YOU\s+FOR\s+YOUR\s+PAYMENT/i

/**
 * Whether a running balance says a positive amount is money in: each row's amount is the change in
 * balance from the row before it (oldest first) or after it (newest first). The order is the
 * dates' when they show one, else the order more rows fit. Undefined when the balances don't
 * settle it.
 */
function balanceSays(values: (number | undefined)[], balances: number[], newestFirst: boolean | undefined): boolean | undefined {
  const cents = (n: number) => Math.round(n * 100)
  const votes = { oldestFirst: [0, 0], newestFirst: [0, 0] }
  for (let i = 0; i + 1 < values.length; i++) {
    const [before, after] = [balances[i], balances[i + 1]]
    if (Number.isNaN(before) || Number.isNaN(after)) continue
    const change = cents(after - before)
    const [here, next] = [values[i], values[i + 1]]
    if (next && Math.abs(change) === Math.abs(cents(next))) votes.oldestFirst[(change > 0) === (next > 0) ? 0 : 1]++
    if (here && Math.abs(change) === Math.abs(cents(here))) votes.newestFirst[(-change > 0) === (here > 0) ? 0 : 1]++
  }
  const decide = ([forCredit, forDebit]: number[]) =>
    forCredit >= 2 && forCredit >= 2 * forDebit ? true : forDebit >= 2 && forDebit >= 2 * forCredit ? false : undefined
  if (newestFirst !== undefined) return decide(newestFirst ? votes.newestFirst : votes.oldestFirst)
  const total = ([a, b]: number[]) => a + b
  const [oldest, newest] = [total(votes.oldestFirst), total(votes.newestFirst)]
  if (oldest !== newest) return decide(oldest > newest ? votes.oldestFirst : votes.newestFirst)
  const [a, b] = [decide(votes.oldestFirst), decide(votes.newestFirst)]
  return a === b ? a : undefined
}

/**
 * Whether a positive amount is money in, for a single signed amount column. In order:
 * - A file that marks only one direction (CR on credits, or DR on debits): its unmarked rows are
 *   the other direction.
 * - Rows whose kind or description shows their direction vote, and a 2:1 vote decides when it has
 *   two votes or a card payment line: a lightly used card (one charge and one payment a month) has
 *   no majority of either sign, but its payments say "PAYMENT THANK YOU".
 * - A running balance, which shows each row's direction. After those votes: a card's or loan's
 *   balance can be the amount owed, which runs the other way.
 * - The rules this parser always had, in their order: a positive row whose kind says "credit"
 *   means a positive amount is money in; a majority of more than 2:1 over five rows or more
 *   decides (negative amounts mean a charge is negative).
 * - Where those are silent: a lone kind vote, which can be misread; then a short file of mostly
 *   negative amounts (more than 2:1, at least two) is spending.
 */
function guessPositiveIsCredit(
  rows: Record<string, string>[], amountCol: string, descCol: string, kindCols: string[],
  balanceCol: string | undefined, newestFirst: boolean | undefined,
): boolean {
  const cells = rows.map((r) => parseAmountCell(r[amountCol] ?? ''))
  const markers = new Set(cells.map((c) => c?.marker).filter(Boolean))
  if (markers.size === 1) return markers.has('debit')
  const values = cells.map((c) => (c && !c.marker && !Number.isNaN(c.value) && c.value !== 0 ? c.value : undefined))
  // Votes for "a positive amount is money in" (true) and against (false); payment lines apart
  const votes = { true: 0, false: 0 }
  const paymentLines = { true: 0, false: 0 }
  let creditOnPositive = false
  let negatives = 0
  let positives = 0
  rows.forEach((row, i) => {
    const value = values[i]
    if (value === undefined) return
    if (value < 0) negatives++
    else positives++
    const kind = kindCols.map((col) => kindOf(row[col] ?? '')).find(Boolean)
    if (kind === 'credit' && value > 0 && kindCols.some((col) => /credit/i.test(row[col] ?? ''))) creditOnPositive = true
    if (kind) votes[String((kind === 'credit') === (value > 0)) as 'true' | 'false']++
    else if (MONEY_IN.test(row[descCol] ?? '')) paymentLines[String(value > 0) as 'true' | 'false']++
  })
  const forCredit = votes.true + paymentLines.true
  const forDebit = votes.false + paymentLines.false
  const voted = forCredit > 0 && forCredit >= 2 * forDebit ? true : forDebit > 0 && forDebit >= 2 * forCredit ? false : undefined
  if (voted !== undefined && ((voted ? forCredit : forDebit) >= 2 || paymentLines[String(voted) as 'true' | 'false'] > 0)) {
    return voted
  }
  if (balanceCol) {
    const balances = rows.map((r) => parseAmountCell(r[balanceCol] ?? '')?.value ?? NaN)
    const said = balanceSays(values, balances, newestFirst)
    if (said !== undefined) return said
  }
  if (creditOnPositive) return true
  if (negatives + positives >= 5 && (negatives > 2 * positives || positives > 2 * negatives)) return negatives > positives
  if (voted !== undefined) return voted
  // Two negative rows are enough: a short file of mostly negative amounts is spending far more
  // often than it is refunds and payments received
  return negatives >= 2 && negatives > positives * 2
}

/** Whether a file lists its newest rows first, by its first and last readable dates; undefined if they're the same day. */
function newestFirst(rows: Record<string, string>[], dateCol: string, dateOrder: 'mdy' | 'dmy'): boolean | undefined {
  const times = rows.flatMap((r) => {
    try {
      return [parseDate(r[dateCol] ?? '', dateOrder).getTime()]
    } catch {
      return []
    }
  })
  if (times.length < 2 || times[0] === times[times.length - 1]) return undefined
  return times[0] > times[times.length - 1]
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

  if (!dateCol) throw new Error(`no date column (columns: ${headers.join(', ')})`)
  if (!descCol) throw new Error(`no description column (columns: ${headers.join(', ')})`)
  if (!amountCol && !debitCol && !creditCol) throw new Error(`no amount column (columns: ${headers.join(', ')})`)

  const mapping: ColumnMapping = { date: dateCol, description: descCol }
  if (categoryCol) mapping.category = categoryCol
  const fallbacks = DESC_PATTERNS.flatMap((p) => headers.filter((h) => h !== descCol && p.test(h.trim())))
  if (fallbacks.length > 0) mapping.descriptionFallbacks = [...new Set(fallbacks)]
  const mapped = new Set([dateCol, descCol, amountCol, debitCol, creditCol, categoryCol])
  const unmapped = headers.filter((h) => !mapped.has(h))
  const status = unmapped.find((h) => STATUS_HEADER.test(h.trim()))
  if (status) mapping.status = status
  // The rows that count: not declined or reverted ones, which parseTransactions leaves out
  const live = status ? rows.filter((r) => !VOID_STATUS.test((r[status] ?? '').trim())) : rows
  // Detect slash-date order from every date in the file: a DD/MM file's first weeks may all be ≤ 12
  mapping.dateOrder = detectDateOrder(live.map((r) => r[dateCol] ?? '').filter(Boolean))
  const quantity = unmapped.find((h) => QUANTITY_HEADER.test(h.trim()))
  if (quantity) mapping.quantity = quantity
  const holder = HOLDER_COLUMNS.map((p) => unmapped.find((h) => p.test(h.trim()))).find((h) => h !== undefined)
  if (holder) mapping.holder = holder
  // The holder column orders dedupe's pairing (lib/dedupe.ts) without being an identity column: a
  // card that reads differently in another download mustn't stop two exports joining
  const identity = unmapped.filter((h) => h !== status && matchesAny(h.trim(), IDENTITY_PATTERNS))
  if (identity.length > 0) mapping.identity = identity

  // Prefer explicit debit/credit split over a single signed amount column —
  // the split is unambiguous and avoids sign-convention guessing.
  if (debitCol || creditCol) {
    if (debitCol) mapping.debit = debitCol
    if (creditCol) mapping.credit = creditCol
  } else if (amountCol) {
    mapping.amount = amountCol
    // An amount column with no sign, beside a type column of Debit/Credit words: each row's word
    // decides. A column of one card's "Credit" (a card type) isn't one: it needs a debit word too
    const kindCols = unmapped.filter((h) => TYPE_HEADER.test(h.trim()))
    const unsigned = live.every((r) => !((parseAmountCell(r[amountCol] ?? '')?.value ?? 0) < 0))
    const direction = unsigned
      ? kindCols.find((h) => {
          const words = live.map((r) => (r[h] ?? '').trim()).filter(Boolean).map(directionOf)
          return words.length > 0 && words.filter(Boolean).length >= words.length * 0.8 && words.includes('debit')
        })
      : undefined
    if (direction) mapping.type = direction
    const balanceCol = unmapped.find((h) => BALANCE_HEADER.test(h.trim()))
    mapping.positiveIsCredit = guessPositiveIsCredit(live, amountCol, descCol, kindCols, balanceCol, newestFirst(live, dateCol, mapping.dateOrder))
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
  let s = raw.trim().replace(/[\u2212\u2012\u2013]/g, '-')
  if (!s || /^[-\u2014]+$/.test(s)) return null
  // No amount is this long: a cap keeps every pattern below linear
  if (s.length > 40) return { value: NaN }
  let marker: Direction | undefined
  const suffix = s.match(/^(.*[\d)])\s*(CR|DR)\.?$/i)
  if (suffix) {
    marker = suffix[2].toUpperCase() === 'CR' ? 'credit' : 'debit'
    s = suffix[1]
  }
  // A currency code before or after the number (CHF 23.40, 12.34 NZD); any other letters, or a
  // date's slashes, aren't an amount
  s = s.replace(/^[A-Za-z]{3}\s*|\s*[A-Za-z]{3}$/g, '')
  if (!/^[\d.,\s()+\-$€£¥*']*$/.test(s)) return { value: NaN }
  const negative = /\(.*\)/.test(s) || /^[^\d]*-/.test(s) || /-\s*$/.test(s)
  let digits = s.replace(/[^\d.,]/g, '')
  if (/^\d{1,3}(\.\d{3})*,\d{1,2}$/.test(digits) || /^\d*,\d{1,2}$/.test(digits)) {
    digits = digits.replace(/\./g, '').replace(',', '.')
  } else {
    digits = digits.replace(/,/g, '')
  }
  // One decimal point at most: a dotted date (15.01.2024) isn't an amount
  if (!/^(\d+\.?\d*|\.\d+)$/.test(digits)) return { value: NaN }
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
  if (BALANCE_HEADER.test(col.trim())) {
    const cell = parseAmountCell(s)
    // A balance that isn't a number ("Pending") is one not known yet, like a blank
    if (!cell || Number.isNaN(cell.value)) return ''
    // A balance marked DR is overdrawn: 976.60 CR and 976.60 DR are different balances
    return String(Math.round((cell.marker === 'debit' ? -Math.abs(cell.value) : cell.value) * 100))
  }
  return s.replace(/\s+/g, ' ').toUpperCase()
}

/** Normalize raw CSV rows into Transactions using the detected format */
export function parseTransactions(
  sourceFile: string,
  rows: Record<string, string>[],
  mapping: ColumnMapping,
): { transactions: Transaction[]; skippedRows: number } {
  const transactions: Transaction[] = []
  const dateOrder = mapping.dateOrder ?? 'mdy'
  const balanceAt = (mapping.identity ?? []).findIndex((col) => BALANCE_HEADER.test(col.trim()))
  let skippedRows = 0

  for (const row of rows) {
    const rawDate = (row[mapping.date] ?? '').trim()
    if (!rawDate) continue
    if (mapping.status && VOID_STATUS.test((row[mapping.status] ?? '').trim())) continue
    const description = [mapping.description, ...(mapping.descriptionFallbacks ?? [])]
      .map((col) => (row[col] ?? '').trim())
      .find((text) => text && !NO_DESCRIPTION.test(text))
    if (!description) {
      // A row with money in it is reported; one without is a note or a blank line
      const amountCols = [mapping.amount, mapping.debit, mapping.credit].filter((c): c is string => Boolean(c))
      if (amountCols.some((c) => parseAmountCell(row[c] ?? ''))) skippedRows++
      continue
    }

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
      const debitCell = mapping.debit ? parseAmountCell(row[mapping.debit] ?? '') : null
      const creditCell = mapping.credit ? parseAmountCell(row[mapping.credit] ?? '') : null
      if (Number.isNaN(debitCell?.value) || Number.isNaN(creditCell?.value)) {
        skippedRows++
        continue
      }
      const debitRaw = debitCell?.value || 0
      const creditRaw = creditCell?.value || 0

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
    const identity = (mapping.identity ?? []).map((col) => identityValue(col, row[col] ?? '', dateOrder))
    const balance = balanceAt >= 0 && /^-?\d+$/.test(identity[balanceAt]) ? Number(identity[balanceAt]) : undefined
    const quantity = mapping.quantity ? parseAmountCell(row[mapping.quantity] ?? '')?.value : undefined
    const holder = mapping.holder ? holderLabel(mapping.holder, row[mapping.holder] ?? '') : ''

    transactions.push({
      id: newTransactionId(),
      date,
      description,
      amount,
      type,
      category: defaultCategory(type),
      subcategory: '',
      sourceFile,
      ...(bankCategory ? { bankCategory } : {}),
      ...(identity.some(Boolean) ? { identity } : {}),
      ...(balance !== undefined ? { balanceCents: balance } : {}),
      ...(quantity ? { trade: true as const } : {}),
      ...(holder ? { holder } : {}),
    })
  }

  return { transactions, skippedRows }
}
