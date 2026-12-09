import type { Holder, Names } from '../lib/people'
import { nameOf } from '../lib/people'
import { NameField } from './NameField'

export interface PeoplePanelProps {
  holders: Holder[]
  names: Names
  people: string[]
  unnamed: boolean
  /** null for everyone, '' for accounts with no name */
  person: string | null
  onChoose: (person: string | null) => void
  onName: (holder: Holder, name: string) => void
}

const EVERYONE = 'everyone'
const UNNAMED = 'unnamed'

export function PeoplePanel({ holders, names, people, unnamed, person, onChoose, onName }: PeoplePanelProps) {
  const choice = person === null ? EVERYONE : person === '' ? UNNAMED : `person:${person}`
  // An account with named cards may also have rows with none (a payment): say so, or the entry
  // reads as the whole account
  const carded = new Set(holders.filter((holder) => holder.holder).map((holder) => holder.account))
  const label = (holder: Holder) =>
    holder.holder ? ` · ${holder.holder}` : carded.has(holder.account) ? ' · no card named' : ''
  const handleChoose = (value: string) => {
    onChoose(value === EVERYONE ? null : value === UNNAMED ? '' : value.slice('person:'.length))
  }

  return (
    <div className="date-filter people-panel">
      {people.length >= 2 && (
        <label>
          <span className="date-filter__label">Whose spending</span>
          <select className="date-filter__input" value={choice} onChange={(e) => handleChoose(e.target.value)}>
            <option value={EVERYONE}>Everyone</option>
            {people.map((p) => <option key={p} value={`person:${p}`}>{p}</option>)}
            {unnamed && <option value={UNNAMED}>No one named</option>}
          </select>
        </label>
      )}
      <details className="people-panel__names">
        <summary>Whose accounts are these?</summary>
        <p className="date-filter__label">
          Name the person each account or card is for, or Shared for a joint account. A card
          member the export names counts as its person until you change it. Once two people have
          names, choose whose spending to show. Names are kept in this browser with your visit, and
          aren't sent anywhere.
        </p>
        <ul className="people-panel__list">
          {holders.map((holder) => (
            <li key={holder.key}>
              <label>
                <span className="date-filter__label">
                  {holder.account}{label(holder)} · {holder.rows} row{holder.rows !== 1 ? 's' : ''}
                </span>
                <NameField holder={holder} name={nameOf(holder, names)} onName={onName} />
              </label>
            </li>
          ))}
        </ul>
        <datalist id="people-panel-names">
          {people.map((p) => <option key={p} value={p} />)}
        </datalist>
      </details>
    </div>
  )
}
