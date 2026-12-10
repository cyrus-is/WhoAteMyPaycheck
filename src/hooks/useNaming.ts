import { createContext, useContext } from 'react'
import type { Holder, Names } from '../lib/people'

/** The names given accounts and cards, and naming one (hooks/usePeople.ts) */
export interface Naming {
  /** Every account and card loaded */
  holders: Holder[]
  /** The names as they apply now, by holder key */
  names: Names
  /** The people named, each once */
  people: string[]
  name: (holder: Holder, name: string) => void
}

/** Given by App around the files menu, so each file's Whose (FileWhose) has the names without every level passing them on */
export const NamingContext = createContext<Naming | null>(null)

/** The names, inside the files menu */
export function useNaming(): Naming {
  const naming = useContext(NamingContext)
  if (naming === null) throw new Error('useNaming is for inside a NamingContext: App gives one around the files menu')
  return naming
}
