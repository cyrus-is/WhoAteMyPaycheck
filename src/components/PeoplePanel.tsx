export interface PeoplePanelProps {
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

/** Whose spending is shown, once two people are named (the files menu's Whose): everyone's, or one person's */
export function PeoplePanel({ people, unnamed, person, onChoose }: PeoplePanelProps) {
  if (people.length < 2) return null
  const choice = person === null ? EVERYONE : person === '' ? UNNAMED : `person:${person}`
  const handleChoose = (value: string) => {
    onChoose(value === EVERYONE ? null : value === UNNAMED ? '' : value.slice('person:'.length))
  }

  return (
    <div className="date-filter">
      <label>
        <span className="date-filter__label">Whose spending</span>
        <select className="date-filter__input" value={choice} onChange={(e) => handleChoose(e.target.value)}>
          <option value={EVERYONE}>Everyone</option>
          {people.map((p) => <option key={p} value={`person:${p}`}>{p}</option>)}
          {unnamed && <option value={UNNAMED}>No one named</option>}
        </select>
      </label>
    </div>
  )
}
