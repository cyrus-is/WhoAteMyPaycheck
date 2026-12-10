export interface PersonSelectProps {
  /** The people named, each once */
  people: string[]
  /** Whether some account or card has no name */
  unnamed: boolean
  /** null for everyone, '' for accounts with no name */
  person: string | null
  onChoose: (person: string | null) => void
}

const EVERYONE = 'everyone'
const UNNAMED = 'unnamed'

/**
 * Whose spending is shown: everyone's, or one person's. A select, drawn as the row's other
 * controls are, so a phone shows its own list to pick from. Offered once two people are named.
 */
export function PersonSelect({ people, unnamed, person, onChoose }: PersonSelectProps) {
  const choice = person === null ? EVERYONE : person === '' ? UNNAMED : `person:${person}`
  const choose = (value: string) => onChoose(value === EVERYONE ? null : value === UNNAMED ? '' : value.slice('person:'.length))

  return (
    <label className="controls__btn controls__select">
      <svg className="controls__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" aria-hidden="true">
        <circle cx="9" cy="8" r="3.5" />
        <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
        <circle cx="17" cy="9" r="2.5" />
        <path d="M16 14.2c2.8.4 5 2.8 5 5.8" />
      </svg>
      <select aria-label="Whose spending" value={choice} onChange={(e) => choose(e.target.value)}>
        <option value={EVERYONE}>Everyone</option>
        {people.map((p) => <option key={p} value={`person:${p}`}>{p}</option>)}
        {unnamed && <option value={UNNAMED}>No one named</option>}
      </select>
      <svg className="controls__icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </label>
  )
}
