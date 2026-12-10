import type { Transaction } from './types'

/** An account, or one card on it: what the user names a person for */
export interface Holder {
  /** One per account and card while its files are loaded */
  key: string
  /** The account's name: its earliest-loaded export (lib/dedupe.ts) */
  account: string
  /** The cardholder or card, when the export names one (Transaction.holder) */
  holder?: string
  /** The loaded exports of its account, duplicates' included: a name is kept under each */
  files: string[]
  /** Its rows, not counting those another export of the account already holds */
  rows: number
}

/** The names the user gave accounts and cards, as typed, by file and holder */
export type Names = Record<string, string>

function nameKey(file: string, holder: string | undefined): string {
  return `${file}\u0000${holder ?? ''}`
}

/** A name as compared: in one Unicode form and in capitals, so Jane and JANE match, Weiß and WEISS,
 *  and an accent typed as one character or two */
export function fold(name: string): string {
  return name.normalize('NFC').toUpperCase()
}

/** One spelling of a name: trimmed, spacing collapsed */
function tidy(name: string): string {
  return name.trim().replace(/\s+/g, ' ')
}

/** The key a row's account or card is named under (Holder.key) */
export function holderKey(tx: Transaction): string {
  return nameKey(tx.account ?? tx.sourceFile, tx.holder)
}

/**
 * Every account and card in the rows, in the order first seen. Give it every loaded row, duplicates
 * included: each holder lists all of its account's exports, so a name typed for it is kept under
 * each of them, whichever one the account is named after. A holder's count leaves duplicates out,
 * and one whose rows are all duplicates isn't listed.
 */
export function holdersOf(transactions: Transaction[]): Holder[] {
  const byKey = new Map<string, Holder>()
  const accountFiles = new Map<string, string[]>()
  for (const tx of transactions) {
    const account = tx.account ?? tx.sourceFile
    const files = accountFiles.get(account) ?? []
    if (!files.includes(tx.sourceFile)) files.push(tx.sourceFile)
    accountFiles.set(account, files)
    const key = holderKey(tx)
    let holder = byKey.get(key)
    if (!holder) {
      holder = { key, account, ...(tx.holder ? { holder: tx.holder } : {}), files: [], rows: 0 }
      byKey.set(key, holder)
    }
    if (tx.duplicateOf === undefined) holder.rows++
  }
  return [...byKey.values()]
    .filter((holder) => holder.rows > 0)
    .map((holder) => ({ ...holder, files: [...accountFiles.get(holder.account)!] }))
}

/** Where a holder's name may have been typed: its account's key first, then each of its exports' */
function keysOf(holder: Holder): string[] {
  return [...new Set([holder.account, ...holder.files])].map((file) => nameKey(file, holder.holder))
}

/**
 * The names as they apply now, each under its holder's key: typed under its account or any of the
 * account's exports, so an export named before another joined it keeps its name.
 */
export function resolveNames(holders: Holder[], names: Names): Names {
  const resolved: Names = {}
  for (const holder of holders) {
    const name = keysOf(holder).map((key) => names[key]).find((typed) => typed !== undefined)
    if (name !== undefined) resolved[holder.key] = name
  }
  return resolved
}

/**
 * The names kept as the loaded exports change: each holder's name also under every export its
 * account has now, so it outlives the export it was typed for, and none for an export no longer
 * loaded, so a later file loaded under the same name doesn't take it. The same object if nothing changes.
 */
export function settleNames(holders: Holder[], names: Names): Names {
  const resolved = resolveNames(holders, names)
  const loaded = new Set(holders.flatMap(keysOf))
  let next: Names = Object.keys(names).every((key) => loaded.has(key))
    ? names
    : Object.fromEntries(Object.entries(names).filter(([key]) => loaded.has(key)))
  for (const holder of holders) {
    const name = resolved[holder.key]
    if (name === undefined) continue
    for (const key of keysOf(holder)) {
      if (next[key] !== undefined) continue
      if (next === names) next = { ...names }
      next[key] = name
    }
  }
  return next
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
  for (const key of keysOf(holder)) next[key] = name
  return next
}

/** The people the accounts and cards are named for, each once whatever its capitals, in order */
export function peopleIn(holders: Holder[], names: Names): string[] {
  const seen = new Map<string, string>()
  for (const holder of holders) {
    const person = tidy(nameOf(holder, names))
    if (person && !seen.has(fold(person))) seen.set(fold(person), person)
  }
  return [...seen.values()]
}

/** Whether some account or card has no name */
export function hasUnnamed(holders: Holder[], names: Names): boolean {
  return holders.some((holder) => tidy(nameOf(holder, names)) === '')
}

/**
 * The accounts and cards of one loaded export, for the files menu to name: its account's cards, or
 * the account alone. An export that joined an account loaded before it (lib/dedupe.ts) is named
 * with that account: `sameAccountAs` is its earliest export, which the account is named after.
 */
export function holdersOfFile(holders: Holder[], file: string): { holders: Holder[]; sameAccountAs?: string } {
  const mine = holders.filter((holder) => holder.files.includes(file))
  const account = mine[0]?.account
  return account !== undefined && account !== file ? { holders: mine, sameAccountAs: account } : { holders: mine }
}

const SHARED = 'Shared'

/** The names a Whose select offers, each once: those already used, then Shared (an ordinary name), as spelled */
export function whoseChoices(people: string[]): string[] {
  const shared = people.find((person) => fold(person) === fold(SHARED)) ?? SHARED
  return [...people.filter((person) => person !== shared), shared]
}

/** Which of the choices a name is, whatever its capitals and spacing; undefined for none ('') */
export function choiceFor(choices: string[], name: string): string | undefined {
  const wanted = fold(tidy(name))
  return wanted === '' ? undefined : choices.find((choice) => fold(choice) === wanted)
}

/** The accounts and cards named for one person, whatever the name's capitals; with '', those with no name */
export function holdersNamed(holders: Holder[], names: Names, person: string): Holder[] {
  const wanted = fold(person)
  return holders.filter((holder) => fold(tidy(nameOf(holder, names))) === wanted)
}
