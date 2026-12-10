import { useState } from 'react'

interface EditableNotesProps {
  value: string
  onChange: (value: string) => void
}

/** A budget line's notes: a button that turns into a field to change them */
export function EditableNotes({ value, onChange }: EditableNotesProps) {
  const [editing, setEditing] = useState(false)
  const [raw, setRaw] = useState('')

  if (editing) {
    return (
      <input
        className="budget-notes-input"
        type="text"
        value={raw}
        autoFocus
        onChange={(e) => setRaw(e.target.value)}
        onBlur={() => {
          onChange(raw.trim())
          setEditing(false)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          if (e.key === 'Escape') setEditing(false)
        }}
      />
    )
  }

  return (
    <button
      className="budget-notes"
      onClick={() => {
        setRaw(value)
        setEditing(true)
      }}
      title="Click to edit notes"
    >
      {value || <span className="budget-notes--empty">add note…</span>}
    </button>
  )
}
