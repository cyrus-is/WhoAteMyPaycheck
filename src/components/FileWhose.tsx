import type { Holder, Names } from '../lib/people'
import { holdersOfFile, nameOf } from '../lib/people'
import { WhoseSelect } from './WhoseSelect'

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

interface FileWhoseProps {
  /** The file's name, as its rows carry it */
  file: string
  naming: Naming
}

/**
 * Whose a file's account is, in its row of the files menu: one Whose select for the account, or one
 * for each card on it when the export names several. An export of an account listed above it says
 * so instead, as the name given there is the account's.
 */
export function FileWhose({ file, naming }: FileWhoseProps) {
  const { holders, sameAccountAs } = holdersOfFile(naming.holders, file)
  if (sameAccountAs !== undefined) return <span className="file-whose__same">Same account as {sameAccountAs}</span>
  if (holders.length === 0) return null
  // On an account with named cards, rows with none (a payment) are its own entry
  const card = (holder: Holder) => holder.holder ?? 'No card named'
  return (
    <div className="file-whose">
      {holders.map((holder) => (
        <WhoseSelect
          key={holder.key}
          holder={holder}
          caption={holders.length === 1 ? 'Whose' : card(holder)}
          label={holders.length === 1 ? `Whose: ${file}` : `Whose: ${file}, ${card(holder)}`}
          name={nameOf(holder, naming.names)}
          people={naming.people}
          onName={naming.name}
        />
      ))}
    </div>
  )
}
