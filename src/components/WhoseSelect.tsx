import { useEffect, useRef, useState } from 'react'
import type { Holder } from '../lib/people'
import { choiceFor, whoseChoices } from '../lib/people'
import { NameField } from './NameField'

export interface WhoseSelectProps {
  holder: Holder
  /** What it shows above the choice: Whose, or the card on an export with several */
  caption: string
  /** Its name for a screen reader: the file, and the card */
  label: string
  /** The name the account or card goes by now: the user's, else its card member's; '' for none */
  name: string
  /** The people named, each once (lib/people.ts peopleIn) */
  people: string[]
  onName: (holder: Holder, name: string) => void
}

const SOMEONE_ELSE = 'someone-else'
const NOT_SET = 'not-set'
const person = (name: string) => `person:${name}`

/**
 * Whose an account or card is, in the files menu: a name already used, Shared, someone else (a
 * field to type their name in), or not set. Names are kept as the old "Whose accounts are these?"
 * fields kept them, so either one's show in the other.
 */
export function WhoseSelect({ holder, caption, label, name, people, onName }: WhoseSelectProps) {
  const [typing, setTyping] = useState(false)
  const select = useRef<HTMLSelectElement>(null)
  // Back on the select once the field is done with from the keyboard
  const refocus = useRef(false)
  useEffect(() => {
    if (typing || !refocus.current) return
    refocus.current = false
    select.current?.focus()
  }, [typing])

  const choices = whoseChoices(people)
  const chosen = choiceFor(choices, name)

  const choose = (value: string) => {
    if (value === SOMEONE_ELSE) setTyping(true)
    else onName(holder, value === NOT_SET ? '' : value.slice(person('').length))
  }

  return (
    <label className="whose">
      <span className="whose__caption">{caption}</span>
      {typing ? (
        <NameField holder={holder} label={label} onName={onName} onDone={(byKey) => {
          refocus.current = byKey
          setTyping(false)
        }} />
      ) : (
        <select ref={select} className="whose__select" aria-label={label} value={chosen === undefined ? NOT_SET : person(chosen)}
          onChange={(e) => choose(e.target.value)}>
          {choices.map((choice) => <option key={choice} value={person(choice)}>{choice}</option>)}
          <option value={SOMEONE_ELSE}>Someone else…</option>
          <option value={NOT_SET}>Not set</option>
        </select>
      )}
    </label>
  )
}
