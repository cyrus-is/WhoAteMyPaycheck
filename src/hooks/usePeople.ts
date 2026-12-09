import { useCallback, useMemo, useState } from 'react'
import type { Transaction } from '../lib/types'
import type { Holder, Names } from '../lib/people'
import { hasUnnamed, holdersOf, peopleIn, rowsOf, withName } from '../lib/people'

/**
 * Whose rows are shown: the names the user gives accounts and cards, and the person chosen. Names
 * last until the page closes. The choice applies only while two or more people are named, which is
 * when the app offers it; one that names no one any more shows everyone.
 */
export function usePeople(transactions: Transaction[]) {
  const [names, setNames] = useState<Names>({})
  const [chosen, choose] = useState<string | null>(null)

  const holders = useMemo(() => holdersOf(transactions), [transactions])
  const people = useMemo(() => peopleIn(holders, names), [holders, names])
  const unnamed = useMemo(() => hasUnnamed(holders, names), [holders, names])

  let person: string | null = null
  if (people.length >= 2 && chosen !== null) {
    if (chosen === '') person = unnamed ? '' : null
    else person = people.find((p) => p.toLowerCase() === chosen.toLowerCase()) ?? null
  }

  const shown = useMemo(
    () => (person === null ? transactions : rowsOf(transactions, names, person)),
    [transactions, names, person],
  )

  const name = useCallback((holder: Holder, value: string) => {
    setNames((prev) => withName(prev, holder, value))
  }, [])

  return {
    /** Every account and card loaded */
    holders,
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
