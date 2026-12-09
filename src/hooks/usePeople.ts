import { useCallback, useMemo, useState } from 'react'
import type { LoadedFile, Transaction } from '../lib/types'
import type { Holder, Names } from '../lib/people'
import { fold, hasUnnamed, holderKey, holdersNamed, holdersOf, peopleIn, resolveNames, settleNames, withName } from '../lib/people'

const NO_NAMES: Names = {}

/**
 * Whose rows are shown: the names the user gives accounts and cards, and the person chosen. Names
 * are kept with the visit (lib/savedVisit.ts): `saved` is those the page loaded with. The choice
 * applies only while two or more people are named, which is when the app offers it; one that names
 * no one any more shows everyone.
 */
export function usePeople(transactions: Transaction[], files: LoadedFile[], saved: Names = NO_NAMES) {
  const [typed, setNames] = useState<Names>(saved)
  const [chosen, choose] = useState<string | null>(null)

  // Every loaded row, duplicates included, so each account lists all of its exports
  const holders = useMemo(() => holdersOf(files.flatMap((f) => f.transactions)), [files])
  // A name is kept under each export its account has now, so it outlives the one it was typed for,
  // and dropped with the last of them
  const settled = useMemo(() => settleNames(holders, typed), [holders, typed])
  if (settled !== typed) setNames(settled)
  const names = useMemo(() => resolveNames(holders, typed), [holders, typed])
  const people = useMemo(() => peopleIn(holders, names), [holders, names])
  const unnamed = useMemo(() => hasUnnamed(holders, names), [holders, names])

  let person: string | null = null
  if (people.length >= 2 && chosen !== null) {
    if (chosen === '') person = unnamed ? '' : null
    else person = people.find((p) => fold(p) === fold(chosen)) ?? null
  }
  // A choice that names no one any more is dropped, so a later edit doesn't bring it back unasked
  if (chosen !== null && person === null) choose(null)

  // The accounts and cards shown, as one string: a keystroke that leaves them as they were changes
  // nothing downstream (the Sankey, recurring, insights and the table aren't rebuilt)
  const members = useMemo(
    () => (person === null ? null : holdersNamed(holders, names, person).map((h) => h.key).join('\u0001')),
    [holders, names, person],
  )
  const shown = useMemo(() => {
    if (members === null) return transactions
    const keys = new Set(members.split('\u0001'))
    return transactions.filter((tx) => keys.has(holderKey(tx)))
  }, [transactions, members])

  const name = useCallback((holder: Holder, value: string) => {
    setNames((prev) => withName(prev, holder, value))
  }, [])

  return {
    /** The names as typed, by file and holder: what a saved visit keeps */
    typed,
    /** Every account and card loaded */
    holders,
    /** The names as they apply now, by holder key */
    names,
    /** The people named, each once */
    people,
    /** Whether some account or card has no name */
    unnamed,
    /** The person whose rows are shown: null for everyone, '' for accounts with no name */
    person,
    /** The rows shown: the person's, or everyone's */
    shown,
    choose,
    name,
  }
}
