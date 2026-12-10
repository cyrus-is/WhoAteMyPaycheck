import { useEffect, useRef, useState } from 'react'
import type { Holder } from '../lib/people'

export interface NameFieldProps {
  holder: Holder
  /** Its name for a screen reader: whose account or card it names */
  label: string
  onName: (holder: Holder, name: string) => void
  /** The field is done with: the name typed, or dropped. `byKey` when Enter or Escape ended it, so
   *  the focus goes back to where it was; a field left for elsewhere leaves the focus there */
  onDone: (byKey: boolean) => void
}

/**
 * A new name for one account or card, opened from its Whose select. What's typed is kept here until
 * the field is left or Enter is pressed, so typing doesn't rebuild every view on each keystroke;
 * Escape drops it, and leaves the files menu open. A click outside the menu closes it, and the
 * field with it, before the field hears it's left: what's typed is kept then too. Nothing typed
 * names no one new.
 */
export function NameField({ holder, label, onName, onDone }: NameFieldProps) {
  const [draft, setDraft] = useState('')
  // Once: the field goes when it's done, and leaving it as it goes isn't a second name
  const done = useRef(false)
  const finish = (keep: boolean, byKey: boolean) => {
    if (done.current) return
    done.current = true
    if (keep && draft.trim() !== '') onName(holder, draft)
    onDone(byKey)
  }
  // The name to keep if the field goes before it's done: refreshed as it's typed, and read as it goes
  const typed = useRef<(() => void) | null>(null)
  useEffect(() => {
    typed.current = draft.trim() === '' ? null : () => onName(holder, draft)
  }, [draft, holder, onName])
  useEffect(() => {
    const keepTyped = typed
    return () => {
      if (!done.current) keepTyped.current?.()
    }
  }, [])
  return (
    <input
      className="whose__field"
      aria-label={label}
      value={draft}
      placeholder="Their name"
      autoFocus
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => finish(true, false)}
      onKeyDown={(e) => {
        // Enter while an input method is composing picks a character, not the name
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) finish(true, true)
        if (e.key === 'Escape') {
          // The files menu closes on Escape: this one is the field's
          e.preventDefault()
          finish(false, true)
        }
      }}
    />
  )
}
