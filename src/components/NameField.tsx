import { useState } from 'react'
import type { Holder } from '../lib/people'

export interface NameFieldProps {
  holder: Holder
  /** The name the account or card goes by now */
  name: string
  onName: (holder: Holder, name: string) => void
}

/**
 * The name of one account or card. What's typed is kept here until the field is left or Enter is
 * pressed, so typing doesn't rebuild every view on each keystroke; Escape drops it.
 */
export function NameField({ holder, name, onName }: NameFieldProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft !== null && draft !== name) onName(holder, draft)
    setDraft(null)
  }
  return (
    <input
      className="date-filter__input"
      list="people-panel-names"
      value={draft ?? name}
      placeholder="No one named"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        // Enter while an input method is composing picks a character, not the name
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) commit()
        if (e.key === 'Escape') setDraft(null)
      }}
    />
  )
}
