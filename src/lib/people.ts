import type { Transaction } from './types'

/** An account, or one card on it: what the user names a person for */
export interface Holder {
  /** One per account and card while its files are loaded */
  key: string
  /** The account's name: its earliest-loaded export (lib/dedupe.ts) */
  account: string
  /** The cardholder or card, when the export names one (Transaction.holder) */
  holder?: string
  /** The loaded exports of the account with this holder's rows */
  files: string[]
  /** Its rows, not counting those another export of the account already holds */
  rows: number
}

/** The names the user gave accounts and cards, as typed, by file and holder */
export type Names = Record<string, string>

function nameKey(file: string, holder: string | undefined): string {
  return `${file}\u0000${holder ?? ''}`
}

/** One spelling of a name: trimmed, spacing collapsed */
function tidy(name: string): string {
  return name.trim().replace(/\s+/g, ' ')
}

/** Every account and card in the rows, in the order first seen */
export function holdersOf(transactions: Transaction[]): Holder[] {
  const byKey = new Map<string, Holder>()
  for (const tx of transactions) {
    const account = tx.account ?? tx.sourceFile
    const key = nameKey(account, tx.holder)
    let holder = byKey.get(key)
    if (!holder) {
      holder = { key, account, ...(tx.holder ? { holder: tx.holder } : {}), files: [], rows: 0 }
      byKey.set(key, holder)
    }
    if (!holder.files.includes(tx.sourceFile)) holder.files.push(tx.sourceFile)
    if (tx.duplicateOf === undefined) holder.rows++
  }
  return [...byKey.values()]
}

/** The name an account or card goes by, as typed: the user's, else its cardholder's; '' for none */
export function nameOf(holder: Holder, names: Names): string {
  return names[nameKey(holder.account, holder.holder)] ?? holder.holder ?? ''
}

/**
 * Names an account or card. The name is kept for each of the account's exports, so removing the
 * earliest one, which the account is named after, keeps it.
 */
export function withName(names: Names, holder: Holder, name: string): Names {
  const next = { ...names }
  for (const file of holder.files) next[nameKey(file, holder.holder)] = name
  return next
}

/** The person a row belongs to: its account's or card's name, tidied; '' when it has none */
export function personOf(tx: Transaction, names: Names): string {
  return tidy(names[nameKey(tx.account ?? tx.sourceFile, tx.holder)] ?? tx.holder ?? '')
}

/** The people the accounts and cards are named for, each once whatever its capitals, in order */
export function peopleIn(holders: Holder[], names: Names): string[] {
  const seen = new Map<string, string>()
  for (const holder of holders) {
    const person = tidy(nameOf(holder, names))
    if (person && !seen.has(person.toLowerCase())) seen.set(person.toLowerCase(), person)
  }
  return [...seen.values()]
}

/** Whether some account or card has no name */
export function hasUnnamed(holders: Holder[], names: Names): boolean {
  return holders.some((holder) => tidy(nameOf(holder, names)) === '')
}

/** One person's rows, whatever the name's capitals; with '', the rows of accounts with no name */
export function rowsOf(transactions: Transaction[], names: Names, person: string): Transaction[] {
  const wanted = person.toLowerCase()
  return transactions.filter((tx) => personOf(tx, names).toLowerCase() === wanted)
}
