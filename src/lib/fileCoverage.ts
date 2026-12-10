import type { LoadedFile, Transaction } from './types'
import { localIso, monthKey } from './spending'
import { dataBounds } from './dateRange'
import { formatMoney } from './money'
import { isCardStatementLine, issuerIn } from './transfers'

/**
 * What the files menu checks across the files loaded: the months an account's files have no rows
 * for, and the cards a loaded account pays whose own files aren't loaded. Each is one more thing to
 * check on the files button.
 */

/** Below this many rows a month, on average, an account's empty month isn't worth a note: a quiet card */
const MIN_ROWS_PER_MONTH = 4
/** The days of a month at either end of the loaded period that the period must cover for the month to be expected */
const MIN_DAYS_COVERED = 15

/** The month `n` months after a YYYY-MM month */
function addMonths(month: string, n: number): string {
  const [year, index] = month.split('-').map(Number)
  return monthKey(new Date(year, index - 1 + n, 1))
}

/** The months from first to last, both included, as YYYY-MM */
function monthsFrom(first: string, last: string): string[] {
  const months: string[] = []
  for (let month = first; month <= last; month = addMonths(month, 1)) months.push(month)
  return months
}

const daysIn = (month: string): number => {
  const [year, index] = month.split('-').map(Number)
  return new Date(year, index, 0).getDate()
}

/** The account a file is an export of (lib/dedupe.ts): the name of its earliest-loaded export */
const accountOf = (file: LoadedFile): string => file.transactions[0]?.account ?? file.name

/**
 * The months each account has no rows for, as YYYY-MM, by the id of the file the account is named
 * after (lib/dedupe.ts joins several exports of one account into one). An account is expected to
 * have rows every month from the loaded period's first month to its last, its own included; a month
 * at either end of the period counts only when the period covers 15 of its days. Only an account
 * averaging 4 rows a month over its own months is checked, so a quiet card doesn't nag.
 */
export function missingMonths(files: LoadedFile[]): Record<string, string[]> {
  const read = files.filter((file) => file.transactions.length > 0)
  const { minDate, maxDate } = dataBounds(read.flatMap((file) => file.transactions))
  if (!minDate) return {}
  const periodFirst = minDate.slice(0, 7)
  const periodLast = maxDate.slice(0, 7)
  const expectFrom = daysIn(periodFirst) - Number(minDate.slice(8)) + 1 >= MIN_DAYS_COVERED ? periodFirst : addMonths(periodFirst, 1)
  const expectTo = Number(maxDate.slice(8)) >= MIN_DAYS_COVERED ? periodLast : addMonths(periodLast, -1)

  const accounts = new Map<string, LoadedFile[]>()
  for (const file of read) accounts.set(accountOf(file), [...(accounts.get(accountOf(file)) ?? []), file])

  const missing: Record<string, string[]> = {}
  for (const [account, exports] of accounts) {
    const rows = exports.flatMap((file) => file.transactions)
    const months = new Set(rows.map((tx) => monthKey(tx.date)))
    const own = [...months].sort()
    const first = own[0]
    const last = own[own.length - 1]
    const counted = rows.filter((tx) => tx.duplicateOf === undefined).length
    if (counted / monthsFrom(first, last).length < MIN_ROWS_PER_MONTH) continue
    const gaps = monthsFrom(expectFrom < first ? expectFrom : first, expectTo > last ? expectTo : last).filter((m) => !months.has(m))
    if (gaps.length > 0) missing[(exports.find((file) => file.name === account) ?? exports[0]).id] = gaps
  }
  return missing
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** A YYYY-MM month as a reader says it, "January" or "Jan", with its year unless it's `knownYear` */
function monthName(month: string, short: boolean, knownYear?: string): string {
  const name = MONTH_NAMES[Number(month.slice(5)) - 1]
  const said = short ? name.slice(0, 3) : name
  return month.slice(0, 4) === knownYear ? said : `${said} ${month.slice(0, 4)}`
}

const listed = (parts: string[]): string =>
  parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`

/**
 * What the files menu says of a file's missing months (missingMonths), in order: "January is
 * missing from this file.", "January and February are missing from this file.", "3 months are
 * missing (Jan to Mar)." Given the year the menu's heading names (`knownYear`), months in it leave
 * the year out.
 */
export function monthsLabel(months: string[], knownYear?: string): string {
  if (months.length <= 2) {
    const names = listed(months.map((month) => monthName(month, false, knownYear)))
    return `${names} ${months.length === 1 ? 'is' : 'are'} missing from this file.`
  }
  // Each run of months in a row, as "Jan to Mar"
  const runs: string[][] = []
  for (const month of months) {
    const run = runs[runs.length - 1]
    if (run && addMonths(run[run.length - 1], 1) === month) run.push(month)
    else runs.push([month])
  }
  const short = (month: string) => monthName(month, true, knownYear)
  const parts = runs.map((run) => (run.length === 1 ? short(run[0]) : `${short(run[0])} to ${short(run[run.length - 1])}`))
  return `${months.length} months are missing (${listed(parts)}).`
}

/** A card a loaded account pays whose own file isn't loaded */
export interface CardGap {
  /** The paying account's file: the one it's named after */
  fileId: string
  /** The card's last four digits, when the payments' descriptions give them */
  lastFour?: string
  /** The card's issuer, when the descriptions name it and not the card's number */
  issuer?: string
  /** Its payments, and what they came to in dollars */
  count: number
  amount: number
}

/** A card's last four digits as a payment's description gives them: "…card ending in 1234", "payment to CRD 1234" */
const LAST_FOUR = /\bending\s+(?:in\s+)?#?\s*(\d{4})\b|\b(?:card|crd)\s*#?\s*(?:x+|\*+|\.+)?\s*(\d{4})\b/i
const lastFourIn = (description: string): string | undefined => {
  const match = LAST_FOUR.exec(description)
  return match ? (match[1] ?? match[2]) : undefined
}
/** A card's own rows, with a card column: "Card ending 1234" (parser.ts) */
const CARD_HOLDER = /^Card ending (\d{4})$/
/** A masked card or account number in an export's own column (Account #): "XXXXX1234", "****1234" */
const MASKED_NUMBER = /(?:x|\*|•){2,}\s*-?\s*(\d{4})$/i

/** The last fours of the cards or accounts rows show: their card column, or a masked number column */
const foursIn = (rows: Transaction[]): Set<string> =>
  new Set(rows.flatMap((tx) => [CARD_HOLDER.exec(tx.holder ?? '')?.[1], ...(tx.identity ?? []).map((value) => MASKED_NUMBER.exec(value)?.[1])])
    .filter((four): four is string => four !== undefined))
/** The issuer a file's name gives: "bofa-credit-card.csv", "Citi_2024.csv" (digits and _ apart, so \b holds) */
const issuerOfFile = (name: string): string | undefined => issuerIn(name.replace(/[_\d.]+/g, ' '))

/**
 * The cards loaded accounts pay whose own files aren't loaded: each account's card payments that
 * no card's file paired (merchantLookup.ts labels them Other, Card Payment; a paired one is a
 * Transfer), grouped by the card's last four when their descriptions give them, else by the issuer
 * they name, else together. Left out: rows counted once, rows the user recategorized
 * (`overrides`), a card whose last four a loaded file shows (its card column, or a masked account
 * number), and a payment on a day inside a loaded file with a card statement's payment lines that
 * could be that card's: the file's own line for it may fall outside its days. It could be unless
 * the two last fours, or the two issuers (the payment's description, the file's name), are both
 * known and differ.
 */
export function unloadedCards(files: LoadedFile[], overrides: Record<string, string>): CardGap[] {
  const rows = files.flatMap((file) => file.transactions)
  const loadedCards = foursIn(rows)
  const cardFiles = files
    .filter((file) => file.transactions.some(isCardStatementLine))
    .map((file) => ({ account: accountOf(file), ...dataBounds(file.transactions), fours: foursIn(file.transactions), issuer: issuerOfFile(file.name) }))
  const fileOf = new Map(files.map((file) => [file.name, file.id]))

  const gaps = new Map<string, CardGap>()
  for (const tx of rows) {
    if (tx.type !== 'debit' || tx.category !== 'Other' || tx.subcategory !== 'Card Payment') continue
    if (tx.duplicateOf !== undefined || overrides[tx.id] !== undefined) continue
    const account = tx.account ?? tx.sourceFile
    const lastFour = lastFourIn(tx.description)
    if (lastFour !== undefined && loadedCards.has(lastFour)) continue
    const named = issuerIn(tx.description)
    const day = localIso(tx.date)
    const couldBe = (card: (typeof cardFiles)[number]) =>
      (lastFour === undefined || card.fours.size === 0 || card.fours.has(lastFour)) &&
      (named === undefined || card.issuer === undefined || card.issuer === named)
    if (cardFiles.some((card) => card.account !== account && card.minDate <= day && day <= card.maxDate && couldBe(card))) continue
    const issuer = lastFour === undefined ? named : undefined
    const key = `${account}\u0000${lastFour ?? ''}\u0000${issuer ?? ''}`
    const gap = gaps.get(key) ?? {
      fileId: fileOf.get(account) ?? '',
      ...(lastFour !== undefined ? { lastFour } : {}),
      ...(issuer !== undefined ? { issuer } : {}),
      count: 0,
      amount: 0,
    }
    gap.count++
    gap.amount += tx.amount
    gaps.set(key, gap)
  }
  return [...gaps.values()]
}

/** What the files menu says of a card paid from `file` whose own file isn't loaded */
export function cardGapNote(gap: CardGap, file: string): string {
  const card = gap.lastFour !== undefined
    ? `a card ending in ${gap.lastFour}`
    : gap.issuer !== undefined
      ? `${/^[AEIO]/.test(gap.issuer) ? 'an' : 'a'} ${gap.issuer} card`
      : 'a credit card'
  const payments = gap.count === 1 ? '' : ` in ${gap.count} payments`
  return `${file} paid ${formatMoney(gap.amount, { cents: false })}${payments} to ${card} that isn't here. ` +
    'Add its file to see what was bought with it.'
}
