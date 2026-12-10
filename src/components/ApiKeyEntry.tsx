import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { isKeyRemembered } from '../lib/apiKey'

interface ApiKeyEntryProps {
  /** The key entered, and whether to keep it in this browser past this tab */
  onKey: (key: string, remember: boolean) => void
  /** What saving it does: "Save key", "Save and look for deductions" */
  submitLabel: string
}

/** The field for an Anthropic API key, inside the AI card that asks for one */
export function ApiKeyEntry({ onKey, submitLabel }: ApiKeyEntryProps) {
  const [input, setInput] = useState('')
  const [visible, setVisible] = useState(false)
  const [remember, setRemember] = useState(isKeyRemembered)
  // Both cards can have the field open, on the Sort screen and in the tax view
  const fieldId = useId()

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = input.trim()
    if (!trimmed) return
    onKey(trimmed, remember)
    setInput('')
  }

  return (
    <form className="api-key-form" onSubmit={handleSubmit}>
      <label htmlFor={fieldId} className="api-key-form__label">
        Your Anthropic API key{' '}
        <span className="api-key-form__hint">
          (never sent to our servers — your browser calls Claude directly)
        </span>
      </label>
      <div className="api-key-form__row">
        <input
          id={fieldId}
          type={visible ? 'text' : 'password'}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="sk-ant-api03-…"
          className="api-key-form__input"
          autoComplete="off"
          spellCheck={false}
          // Shown by "I have a key", which goes as it shows: the focus moves on to the field
          autoFocus
        />
        <button
          type="button"
          className="api-key-form__toggle"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide key' : 'Show key'}
        >
          {visible ? '🙈' : '👁'}
        </button>
        <button type="submit" className="api-key-form__submit">
          {submitLabel}
        </button>
      </div>
      <label className="api-key-form__remember">
        <input
          type="checkbox"
          checked={remember}
          onChange={(e) => setRemember(e.target.checked)}
        />
        Remember my key{' '}
        <span className="api-key-form__hint">
          (kept in this browser&apos;s localStorage until you clear it)
        </span>
      </label>
    </form>
  )
}
